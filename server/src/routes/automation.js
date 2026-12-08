import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, owned } from './helpers.js';
import { renderDocument } from './documents.js';
import { startSession, getSession, fillSession, submitSession, nextPage, rescan, closeSession, tempDir } from '../services/automation.js';
import { safeFileName } from '../services/documents.js';
import { consume, requireFeature } from '../services/platform.js';
import { config } from '../config.js';

const r = Router();

function session(req) {
  const s = getSession(req.params.sid, req.userId);
  if (!s) throw new HttpError(404, 'This automation session has ended. Start it again.');
  return s;
}

r.post('/start', async (req, res) => {
  if (!config.automation.available) throw new HttpError(501, 'Automatic form filling is not available on this server (it needs a browser that stays open between steps). Use the copy-and-paste kit instead.', { suggestCopyPaste: true });
  await requireFeature(req.user, 'automation');
  await consume(req.user, 'automationRuns', 1, { dryRun: true });
  const app = await owned('applications', req.body?.applicationId, req.userId, 'Application');
  if (!app.packageId) throw new HttpError(400, 'Generate the application package first.');
  const pkg = await owned('packages', app.packageId, req.userId, 'Application package');
  const job = await owned('jobs', pkg.jobId, req.userId, 'Job');
  const profile = await getProfile(req.userId);
  const url = String(req.body?.url || app.applicationUrl || job.extracted.applicationUrl || job.sourceUrl || '').trim();
  if (!url) throw new HttpError(400, 'No application form URL is known for this job. Paste the application page URL.');
  const [cvDoc, clDoc] = await Promise.all([db.documents.findOne({ _id: pkg.cvDocId }), db.documents.findOne({ _id: pkg.clDocId })]);
  const dir = tempDir(req.userId);
  const name = safeFileName(profile.personal.fullName);
  const files = { cv: path.join(dir, `${name}_CV.pdf`), coverLetter: path.join(dir, `${name}_Cover_Letter.pdf`) };
  fs.writeFileSync(files.cv, await renderDocument(cvDoc, 'pdf', profile));
  fs.writeFileSync(files.coverLetter, await renderDocument(clDoc, 'pdf', profile));
  try {
    const state = await startSession({ userId: req.userId, url, ctx: { profile, pkg: { ...pkg, coverLetter: clDoc.content }, job: job.extracted }, files, applicationId: app._id });
    await consume(req.user, 'automationRuns');
    res.json(state);
  } catch (e) {
    throw new HttpError(e.status || 502, e.message, { suggestCopyPaste: true });
  }
});

r.post('/:sid/fill', async (req, res) => res.json(await fillSession(session(req), req.body?.values || {})));
r.post('/:sid/next', async (req, res) => res.json(await nextPage(session(req))));
r.post('/:sid/rescan', async (req, res) => res.json(await rescan(session(req))));

r.post('/:sid/submit', async (req, res) => {
  const s = session(req);
  const result = await submitSession(s, { confirm: req.body?.confirm === true });
  const app = await db.applications.findOne({ _id: s.applicationId, userId: req.userId });
  if (app) {
    const submission = { mode: 'automatic', status: result.status, at: new Date().toISOString(), url: result.url, confirmationText: result.confirmationText || '', errors: result.errors || [] };
    const patch = { submission };
    if (result.status === 'submitted') {
      patch.status = 'Applied';
      patch.dateApplied = new Date().toISOString();
      patch.statusHistory = [...(app.statusHistory || []), { status: 'Applied', at: patch.dateApplied, note: 'Submitted by ApplyMate browser agent after your confirmation' }];
      patch.checklist = { cv: true, coverLetter: true, personal: true, questions: true, reviewed: true, submitted: true };
    }
    await db.applications.update({ _id: app._id }, patch);
  }
  if (result.status === 'submitted') await closeSession(s.id);
  res.json(result);
});

r.delete('/:sid', async (req, res) => {
  const s = getSession(req.params.sid, req.userId);
  if (s) await closeSession(s.id);
  res.json({ ok: true });
});

export default r;
