import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, owned } from './helpers.js';
import { cvPdf, cvDocx, letterPdf, letterDocx, safeFileName } from '../services/documents.js';
import { baseCv } from '../services/generator.js';

const r = Router();

r.get('/', async (req, res) => {
  const q = { userId: req.userId };
  if (req.query.type) q.type = String(req.query.type);
  const docs = await db.documents.find(q, { sort: { updatedAt: -1 }, limit: 500 });
  res.json({ documents: docs.map(({ content, ...d }) => ({ ...d, preview: typeof content === 'string' ? content.slice(0, 200) : content?.summary?.slice(0, 200) })) });
});

r.get('/:id', async (req, res) => res.json({ document: await owned('documents', req.params.id, req.userId, 'Document') }));

r.post('/', async (req, res) => {
  const { type, name, content, jobId = null } = req.body || {};
  if (!['cv', 'cover_letter'].includes(type)) throw new HttpError(400, 'Invalid document type');
  let c = content;
  if (type === 'cv' && !c) c = baseCv(await getProfile(req.userId));
  if (type === 'cover_letter' && typeof c !== 'string') {
    // blank letter signed with the user's own name
    const p = await getProfile(req.userId);
    c = `Dear Hiring Team,\n\n\n\nKind regards,\n${p.personal?.fullName || ''}`.trim();
  }
  const same = await db.documents.find({ userId: req.userId, type, jobId });
  const version = same.reduce((m, d) => Math.max(m, d.version || 0), 0) + 1;
  const doc = await db.documents.insert({ userId: req.userId, type, jobId, name: name || (type === 'cv' ? 'General CV' : 'General cover letter'), version, content: c, source: 'manual' });
  res.status(201).json({ document: doc });
});

r.post('/:id/duplicate', async (req, res) => {
  const d = await owned('documents', req.params.id, req.userId, 'Document');
  const same = await db.documents.find({ userId: req.userId, type: d.type, jobId: d.jobId ?? null });
  const version = same.reduce((m, x) => Math.max(m, x.version || 0), 0) + 1;
  const { _id, createdAt, updatedAt, ...rest } = d;
  res.status(201).json({ document: await db.documents.insert({ ...rest, version, source: 'copy' }) });
});

r.put('/:id', async (req, res) => {
  const d = await owned('documents', req.params.id, req.userId, 'Document');
  const patch = { edited: true };
  if (typeof req.body?.name === 'string') patch.name = req.body.name;
  if (req.body?.content !== undefined) {
    if (d.type === 'cover_letter' && typeof req.body.content !== 'string') throw new HttpError(400, 'Cover letter content must be text');
    if (d.type === 'cv' && (typeof req.body.content !== 'object' || !req.body.content.header)) throw new HttpError(400, 'Invalid CV content');
    patch.content = req.body.content;
  }
  res.json({ document: await db.documents.update({ _id: d._id }, patch) });
});

r.delete('/:id', async (req, res) => {
  const d = await owned('documents', req.params.id, req.userId, 'Document');
  const inUse = await db.packages.findOne({ userId: req.userId, $or: [{ cvDocId: d._id }, { clDocId: d._id }] });
  if (inUse) throw new HttpError(409, 'This version is the current document of an application package. Generate or select another version first.');
  await db.documents.remove({ _id: d._id });
  res.json({ ok: true });
});

export async function renderDocument(d, format, profile) {
  const header = d.type === 'cv' ? d.content.header : { name: profile.personal.fullName, location: profile.personal.location, email: profile.personal.email, phone: profile.personal.phone, github: profile.personal.github, linkedin: profile.personal.linkedin };
  if (format === 'docx') return d.type === 'cv' ? cvDocx(d.content) : letterDocx(d.content, header);
  return d.type === 'cv' ? cvPdf(d.content) : letterPdf(d.content, header);
}

r.get('/:id/download', async (req, res) => {
  const d = await owned('documents', req.params.id, req.userId, 'Document');
  const format = req.query.format === 'docx' ? 'docx' : 'pdf';
  const profile = await getProfile(req.userId);
  const buf = await renderDocument(d, format, profile);
  const base = `${safeFileName(profile.personal.fullName)}_${d.type === 'cv' ? 'CV' : 'Cover_Letter'}${d.jobId ? `_${safeFileName(d.name.split('–').slice(1).join('-').trim().split(' - ')[0])}` : ''}`;
  res.setHeader('Content-Type', format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf');
  res.setHeader('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename="${base}.${format}"`);
  res.send(buf);
});

export default r;
