import { Router } from 'express';
import { db, newId } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { owned, STATUSES } from './helpers.js';

const r = Router();
const SUBMITTED = ['Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];

r.get('/', async (req, res) => {
  const apps = await db.applications.find({ userId: req.userId }, { sort: { updatedAt: -1 } });
  res.json({ applications: apps, statuses: STATUSES });
});

r.get('/stats', async (req, res) => {
  const apps = await db.applications.find({ userId: req.userId });
  const by = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const a of apps) by[a.status] = (by[a.status] || 0) + 1;
  const everStatus = (a, s) => a.status === s || (a.statusHistory || []).some((h) => h.status === s);
  const submitted = apps.filter((a) => SUBMITTED.includes(a.status) || everStatus(a, 'Applied')).length;
  const interviews = apps.filter((a) => everStatus(a, 'Interview')).length;
  const offers = apps.filter((a) => everStatus(a, 'Offer')).length;
  const assessments = apps.filter((a) => everStatus(a, 'Assessment')).length;
  const rejections = by.Rejected;
  const positive = apps.filter((a) => everStatus(a, 'Interview') || everStatus(a, 'Offer') || everStatus(a, 'Assessment')).length;
  // weekly activity (last 12 weeks) by date applied
  const weeks = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay() - i * 7);
    const end = new Date(start); end.setDate(end.getDate() + 7);
    weeks.push({ week: start.toISOString().slice(0, 10), applied: apps.filter((a) => a.dateApplied && new Date(a.dateApplied) >= start && new Date(a.dateApplied) < end).length });
  }
  const scored = apps.filter((a) => typeof a.matchScore === 'number');
  res.json({
    total: apps.length, submitted, interviews, offers, rejections, assessments,
    successRate: submitted ? Math.round((positive / submitted) * 100) : 0,
    offerRate: submitted ? Math.round((offers / submitted) * 100) : 0,
    avgMatch: scored.length ? Math.round(scored.reduce((s, a) => s + a.matchScore, 0) / scored.length) : null,
    byStatus: by, weekly: weeks,
  });
});

r.get('/reminders', async (req, res) => {
  const apps = await db.applications.find({ userId: req.userId });
  const items = apps.flatMap((a) => (a.reminders || []).filter((x) => !x.done).map((x) => ({ ...x, applicationId: a._id, company: a.company, position: a.position })));
  items.sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json({ reminders: items });
});

r.post('/', async (req, res) => {
  const b = req.body || {};
  if (!b.company || !b.position) throw new HttpError(400, 'Company and position are required.');
  const status = STATUSES.includes(b.status) ? b.status : 'Saved';
  const app = await db.applications.insert({
    userId: req.userId, company: b.company, position: b.position, jobUrl: b.jobUrl || '', applicationUrl: b.applicationUrl || b.jobUrl || '', location: b.location || '', salary: b.salary || '',
    matchScore: b.matchScore ?? null, status, statusHistory: [{ status, at: new Date().toISOString() }], dateApplied: status === 'Applied' ? (b.dateApplied || new Date().toISOString()) : b.dateApplied || null,
    notes: b.notes || '', reminders: [], cvVersion: '', coverLetterVersion: '', jobId: b.jobId || null, source: b.source || 'manual',
    checklist: { cv: false, coverLetter: false, personal: false, questions: false, reviewed: false, submitted: false },
  });
  res.status(201).json({ application: app });
});

r.put('/:id', async (req, res) => {
  const app = await owned('applications', req.params.id, req.userId, 'Application');
  const b = req.body || {};
  const patch = {};
  for (const k of ['company', 'position', 'jobUrl', 'applicationUrl', 'location', 'salary', 'notes', 'dateApplied', 'cvVersion', 'coverLetterVersion', 'checklist', 'submission', 'interviewAt', 'interviewNotes']) if (k in b) patch[k] = b[k];
  if (b.status && b.status !== app.status) {
    if (!STATUSES.includes(b.status)) throw new HttpError(400, 'Invalid status');
    patch.status = b.status;
    patch.statusHistory = [...(app.statusHistory || []), { status: b.status, at: new Date().toISOString(), note: b.statusNote || '' }];
    if (b.status === 'Applied' && !app.dateApplied && !b.dateApplied) patch.dateApplied = new Date().toISOString();
    if (b.status === 'Applied') patch.checklist = { ...(app.checklist || {}), ...(b.checklist || {}), submitted: true };
  }
  res.json({ application: await db.applications.update({ _id: app._id }, patch) });
});

r.delete('/:id', async (req, res) => {
  const app = await owned('applications', req.params.id, req.userId, 'Application');
  await db.applications.remove({ _id: app._id });
  if (app.jobId) await db.jobs.update({ _id: app.jobId, userId: req.userId }, { applicationId: null });
  res.json({ ok: true });
});

r.post('/:id/reminders', async (req, res) => {
  const app = await owned('applications', req.params.id, req.userId, 'Application');
  const { date, text } = req.body || {};
  if (!date || Number.isNaN(new Date(date).getTime())) throw new HttpError(400, 'Choose a valid date.');
  const reminders = [...(app.reminders || []), { id: newId(), date, text: text || 'Follow up on application', done: false }];
  res.status(201).json({ application: await db.applications.update({ _id: app._id }, { reminders }) });
});

r.put('/:id/reminders/:rid', async (req, res) => {
  const app = await owned('applications', req.params.id, req.userId, 'Application');
  const reminders = (app.reminders || []).map((x) => (x.id === req.params.rid ? { ...x, ...('done' in req.body ? { done: !!req.body.done } : {}), ...(req.body.date ? { date: req.body.date } : {}), ...(req.body.text ? { text: req.body.text } : {}) } : x));
  res.json({ application: await db.applications.update({ _id: app._id }, { reminders }) });
});

r.delete('/:id/reminders/:rid', async (req, res) => {
  const app = await owned('applications', req.params.id, req.userId, 'Application');
  res.json({ application: await db.applications.update({ _id: app._id }, { reminders: (app.reminders || []).filter((x) => x.id !== req.params.rid) }) });
});

export default r;
