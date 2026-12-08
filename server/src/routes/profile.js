import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, newId } from '../db.js';
import { UPLOAD_DIR } from '../config.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, docUpload, imageUpload, profileCompleteness } from './helpers.js';
import { fileToText, extractCv, diffProfile, applyChange } from '../services/cvParser.js';
import { findCountry } from '../services/geo.js';

const r = Router();
export const EDITABLE = ['personal', 'summary', 'languages', 'education', 'experience', 'skills', 'skillLevels', 'learning', 'projects', 'certifications', 'references', 'links', 'preferences'];

r.get('/', async (req, res) => {
  const p = await getProfile(req.userId);
  res.json({ profile: p, completeness: profileCompleteness(p) });
});

r.put('/', async (req, res) => {
  const p = await getProfile(req.userId);
  const patch = {};
  for (const k of EDITABLE) if (k in (req.body || {})) patch[k] = req.body[k];
  if (patch.personal && !patch.personal.fullName) throw new HttpError(400, 'Full name is required.');
  if (patch.personal?.country) {
    const c = findCountry(patch.personal.country);
    if (!c) throw new HttpError(400, 'Choose your country from the list.');
    patch.personal = { ...patch.personal, country: c.name };
  }
  if (patch.skills && (typeof patch.skills !== 'object' || Array.isArray(patch.skills))) throw new HttpError(400, 'Invalid skills format.');
  if (patch.skillLevels && (typeof patch.skillLevels !== 'object' || Array.isArray(patch.skillLevels))) throw new HttpError(400, 'Invalid skill levels.');
  if (patch.learning) patch.learning = [...new Set((Array.isArray(patch.learning) ? patch.learning : []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 50);
  for (const k of ['languages', 'education', 'experience', 'projects', 'certifications', 'references', 'links']) {
    if (patch[k]) {
      if (!Array.isArray(patch[k])) throw new HttpError(400, `Invalid ${k}`);
      patch[k] = patch[k].map((x) => ({ ...x, id: x.id || newId() }));
    }
  }
  if (patch.projects) patch.projects = patch.projects.map((x) => ({ ...x, needsDetails: x.needsDetails && !(x.technologies || []).length }));
  const updated = await db.profiles.update({ _id: p._id }, patch);
  res.json({ profile: updated, completeness: profileCompleteness(updated) });
});

// ---- CV upload → proposed changes
r.post('/cv', docUpload.single('file'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a CV file to upload.');
  const p = await getProfile(req.userId);
  let text;
  try {
    text = await fileToText(req.file.buffer, req.file.originalname, req.file.mimetype);
  } catch (e) {
    throw new HttpError(400, `Could not read this file: ${e.message}`);
  }
  if (text.length < 80) throw new HttpError(400, 'The file contained almost no readable text (it may be a scanned image). Upload a text-based PDF or DOCX.');
  const dir = path.join(UPLOAD_DIR, req.userId, 'cv');
  fs.mkdirSync(dir, { recursive: true });
  const fileId = newId();
  const ext = path.extname(req.file.originalname).toLowerCase();
  const filePath = path.join(dir, `${fileId}${ext}`);
  fs.writeFileSync(filePath, req.file.buffer);
  await db.files.insert({ _id: fileId, userId: req.userId, path: filePath, name: req.file.originalname, mime: req.file.mimetype, kind: 'cv' });

  const { data, method, aiError } = await extractCv(text);
  const changes = diffProfile(p, data, req.file.originalname);
  const upload = { id: fileId, filename: req.file.originalname, uploadedAt: new Date().toISOString(), method, extracted: data, textPreview: text.slice(0, 3000) };
  // replace pending changes from this same upload; keep older unresolved ones
  const pending = [...(p.pendingChanges || []), ...changes];
  const updated = await db.profiles.update({ _id: p._id }, { cvUploads: [upload, ...(p.cvUploads || [])].slice(0, 10), pendingChanges: pending });
  res.json({ upload: { ...upload, extracted: undefined }, changes, pendingChanges: updated.pendingChanges, method, aiError });
});

r.post('/changes/resolve', async (req, res) => {
  const { decisions = [] } = req.body || {};
  let p = await getProfile(req.userId);
  const byId = new Map((p.pendingChanges || []).map((c) => [c.id, c]));
  const applied = [];
  for (const d of decisions) {
    const ch = byId.get(d.id);
    if (!ch) continue;
    if (d.accept) { p = applyChange(p, { ...ch, ...(d.category ? { category: d.category } : {}) }); applied.push(ch.id); }
    byId.delete(d.id);
  }
  const { _id, ...rest } = p;
  const updated = await db.profiles.update({ _id }, { ...Object.fromEntries(EDITABLE.map((k) => [k, rest[k]])), pendingChanges: [...byId.values()] });
  res.json({ profile: updated, applied: applied.length, completeness: profileCompleteness(updated) });
});

// ---- project screenshots
r.post('/projects/:pid/screenshots', imageUpload.array('files', 8), async (req, res) => {
  const p = await getProfile(req.userId);
  const proj = (p.projects || []).find((x) => x.id === req.params.pid);
  if (!proj) throw new HttpError(404, 'Project not found');
  const dir = path.join(UPLOAD_DIR, req.userId, 'projects');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of req.files || []) {
    const id = newId();
    const fp = path.join(dir, `${id}${path.extname(f.originalname).toLowerCase() || '.png'}`);
    fs.writeFileSync(fp, f.buffer);
    await db.files.insert({ _id: id, userId: req.userId, path: fp, name: f.originalname, mime: f.mimetype, kind: 'project' });
    proj.screenshots = [...(proj.screenshots || []), { fileId: id, name: f.originalname }];
  }
  const updated = await db.profiles.update({ _id: p._id }, { projects: p.projects });
  res.json({ profile: updated });
});

r.delete('/projects/:pid/screenshots/:fid', async (req, res) => {
  const p = await getProfile(req.userId);
  const proj = (p.projects || []).find((x) => x.id === req.params.pid);
  if (!proj) throw new HttpError(404, 'Project not found');
  proj.screenshots = (proj.screenshots || []).filter((s) => s.fileId !== req.params.fid);
  const f = await db.files.findOne({ _id: req.params.fid, userId: req.userId });
  if (f) { fs.rmSync(f.path, { force: true }); await db.files.remove({ _id: f._id }); }
  const updated = await db.profiles.update({ _id: p._id }, { projects: p.projects });
  res.json({ profile: updated });
});

export default r;
