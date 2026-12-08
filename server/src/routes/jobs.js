import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, newId } from '../db.js';
import { UPLOAD_DIR } from '../config.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, owned, imageUpload } from './helpers.js';
import { fetchJobPage, extractJob, heuristicExtract, mergeJob, withEligibility, ExtractError } from '../services/jobExtract.js';
import { readScreenshots } from '../services/ocr.js';
import { analyzeJob } from '../services/matcher.js';
import { generatePackage } from '../services/generator.js';
import { generateInterviewPrep } from '../services/interview.js';
import { consume, requireFeature } from '../services/platform.js';

const r = Router();

/** Stores a newly extracted job for this user. Eligibility is computed for the user's own country. Counts one analysis. */
export async function saveJob(user, { source, sourceUrl = '', rawText, extracted, method, aiError, screenshots = [] }) {
  const profile = await getProfile(user._id);
  const country = profile.personal?.country || user.country || '';
  const job = await db.jobs.insert({ userId: user._id, source, sourceUrl, rawText, extracted: withEligibility(extracted, country, rawText), extractionMethod: method, aiError: aiError || null, screenshots, analysis: null, packageId: null, applicationId: null });
  await consume(user, 'analyses');
  return job;
}
export const checkAnalyses = (req) => consume(req.user, 'analyses', 1, { dryRun: true });

// ---------------------------------------------------------------- input: URL
r.post('/extract/url', async (req, res) => {
  const url = String(req.body?.url || '').trim();
  if (!url) throw new HttpError(400, 'Paste a job posting URL.');
  await checkAnalyses(req);
  let page;
  try {
    page = await fetchJobPage(url);
  } catch (e) {
    if (e instanceof ExtractError) throw new HttpError(422, e.message, { code: e.code, suggestAlternatives: true });
    throw e;
  }
  const { job, method, aiError } = await extractJob({ text: page.text, hints: page.hints });
  const saved = await saveJob(req.user, { source: 'url', sourceUrl: page.sourceUrl || url, rawText: page.text, extracted: job, method, aiError });
  res.status(201).json({ job: saved });
});

// ---------------------------------------------------------------- input: pasted text
r.post('/extract/text', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (text.length < 80) throw new HttpError(400, 'Paste the full job description (title, requirements and how to apply).');
  if (text.length > 100000) throw new HttpError(400, 'That text is too long (max 100,000 characters).');
  await checkAnalyses(req);
  const hints = {};
  if (req.body?.url) hints.applicationUrl = String(req.body.url);
  const { job, method, aiError } = await extractJob({ text, hints });
  const saved = await saveJob(req.user, { source: 'text', sourceUrl: req.body?.url || '', rawText: text, extracted: job, method, aiError });
  res.status(201).json({ job: saved });
});

// ---------------------------------------------------------------- input: screenshots
r.post('/extract/screenshots', imageUpload.array('images', 8), async (req, res) => {
  const files = req.files || [];
  if (!files.length) throw new HttpError(400, 'Upload at least one screenshot of the job posting.');
  await checkAnalyses(req);
  const images = files.map((f) => ({ buffer: f.buffer, mime: f.mimetype === 'image/jpg' ? 'image/jpeg' : f.mimetype, name: f.originalname }));
  let read;
  try {
    read = await readScreenshots(images);
  } catch (e) {
    throw new HttpError(500, `Could not read the screenshot(s): ${e.message}`);
  }
  if (!read.text || read.text.trim().length < 40) throw new HttpError(422, 'Very little text could be read from the screenshot(s). Try a sharper, larger screenshot or paste the description instead.');
  const dir = path.join(UPLOAD_DIR, req.userId, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const shots = [];
  for (const f of files) {
    const id = newId();
    const fp = path.join(dir, `${id}${path.extname(f.originalname).toLowerCase() || '.png'}`);
    fs.writeFileSync(fp, f.buffer);
    await db.files.insert({ _id: id, userId: req.userId, path: fp, name: f.originalname, mime: f.mimetype, kind: 'screenshot' });
    shots.push({ fileId: id, name: f.originalname });
  }
  const heur = heuristicExtract(read.text, {});
  const job = mergeJob(heur, read.aiJob, {});
  const saved = await saveJob(req.user, { source: 'screenshot', rawText: read.text, extracted: job, method: read.method, aiError: read.aiError, screenshots: shots });
  res.status(201).json({ job: saved });
});

// ---------------------------------------------------------------- CRUD
r.get('/', async (req, res) => {
  const jobs = await db.jobs.find({ userId: req.userId }, { sort: { createdAt: -1 }, limit: 200 });
  res.json({ jobs: jobs.map(({ rawText, ...j }) => j) });
});

r.get('/:id', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  const pkg = job.packageId ? await db.packages.findOne({ _id: job.packageId, userId: req.userId }) : null;
  const application = job.applicationId ? await db.applications.findOne({ _id: job.applicationId, userId: req.userId }) : null;
  res.json({ job, package: pkg, application });
});

r.put('/:id', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  let extracted = { ...job.extracted, ...(req.body?.extracted || {}) };
  const profile = await getProfile(req.userId);
  extracted = withEligibility(extracted, profile.personal?.country || req.user.country || '', job.rawText || '');
  const updated = await db.jobs.update({ _id: job._id }, { extracted, reviewed: true });
  res.json({ job: updated });
});

r.delete('/:id', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  await db.jobs.remove({ _id: job._id });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- analysis
r.post('/:id/analyze', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  const profile = await getProfile(req.userId);
  const extracted = withEligibility(job.extracted, profile.personal?.country || req.user.country || '', job.rawText || '');
  const analysis = await analyzeJob(extracted, profile);
  const updated = await db.jobs.update({ _id: job._id }, { extracted, analysis, analyzedAt: new Date() });
  if (job.applicationId) await db.applications.update({ _id: job.applicationId }, { matchScore: analysis.score });
  res.json({ job: updated });
});

// ---------------------------------------------------------------- application package
export async function nextVersion(userId, jobId, type) {
  const docs = await db.documents.find({ userId, jobId, type });
  return docs.reduce((m, d) => Math.max(m, d.version || 0), 0) + 1;
}

export async function ensureApplication(userId, job, patch = {}) {
  const ex = job.extracted || {};
  const base = {
    company: ex.company || 'Unknown company', position: ex.title || 'Untitled role', jobUrl: job.sourceUrl || ex.applicationUrl || '',
    applicationUrl: ex.applicationUrl || job.sourceUrl || '', location: ex.location || '', salary: ex.salary?.text || '',
    matchScore: job.analysis?.score ?? null, recommendation: job.analysis?.recommendation || '', jobId: job._id,
  };
  if (job.applicationId) {
    const app = await db.applications.findOne({ _id: job.applicationId, userId });
    if (app) return db.applications.update({ _id: app._id }, { ...base, ...patch });
  }
  const app = await db.applications.insert({
    userId, ...base, status: 'Preparing', statusHistory: [{ status: 'Preparing', at: new Date().toISOString() }], dateApplied: null,
    notes: '', reminders: [], checklist: { cv: false, coverLetter: false, personal: false, questions: false, reviewed: false, submitted: false }, submission: null, ...patch,
  });
  await db.jobs.update({ _id: job._id }, { applicationId: app._id });
  return app;
}

r.post('/:id/package', async (req, res) => {
  let job = await owned('jobs', req.params.id, req.userId, 'Job');
  const metric = job.packageId ? 'regenerations' : 'packages';
  await consume(req.user, metric, 1, { dryRun: true });
  const profile = await getProfile(req.userId);
  if (!job.analysis) {
    const analysis = await analyzeJob(job.extracted, profile);
    job = await db.jobs.update({ _id: job._id }, { analysis, analyzedAt: new Date() });
  }
  const library = await db.answers.find({ userId: req.userId }, { sort: { updatedAt: -1 }, limit: 50 });
  const gen = await generatePackage(profile, job.extracted, job.analysis, library);
  const label = `${job.extracted.company || 'Company'} – ${job.extracted.title || 'Role'}`;
  const cvV = await nextVersion(req.userId, job._id, 'cv');
  const clV = await nextVersion(req.userId, job._id, 'cover_letter');
  const cvDoc = await db.documents.insert({ userId: req.userId, type: 'cv', jobId: job._id, name: `CV – ${label}`, version: cvV, content: gen.cv, source: gen.method });
  const clDoc = await db.documents.insert({ userId: req.userId, type: 'cover_letter', jobId: job._id, name: `Cover letter – ${label}`, version: clV, content: gen.coverLetter, source: gen.method });
  const pkgData = { cvDocId: cvDoc._id, clDocId: clDoc._id, answers: gen.answers, messages: gen.messages, method: gen.method, warnings: gen.warnings };
  let pkg;
  if (job.packageId && (await db.packages.findOne({ _id: job.packageId, userId: req.userId }))) {
    // keep answers the user already approved
    const old = await db.packages.findOne({ _id: job.packageId });
    const approved = (old.answers || []).filter((a) => a.approved);
    pkgData.answers = gen.answers.map((a) => approved.find((x) => x.question === a.question) || a);
    for (const a of approved) if (!pkgData.answers.some((x) => x.question === a.question)) pkgData.answers.push(a);
    pkg = await db.packages.update({ _id: job.packageId }, pkgData);
  } else {
    pkg = await db.packages.insert({ userId: req.userId, jobId: job._id, ...pkgData });
    await db.jobs.update({ _id: job._id }, { packageId: pkg._id });
    job.packageId = pkg._id;
  }
  const app = await ensureApplication(req.userId, job, { cvDocId: cvDoc._id, clDocId: clDoc._id, cvVersion: `v${cvV}`, coverLetterVersion: `v${clV}`, packageId: pkg._id });
  if (app.status === 'Preparing' || app.status === 'Saved') await db.applications.update({ _id: app._id }, { status: 'Ready to Apply', statusHistory: [...(app.statusHistory || []), { status: 'Ready to Apply', at: new Date().toISOString() }] });
  await consume(req.user, metric);
  res.status(201).json({ package: pkg, cvDoc, clDoc, applicationId: app._id, warnings: gen.warnings, method: gen.method });
});

// ---------------------------------------------------------------- interview preparation
r.get('/:id/interview-prep', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  const prep = await db.interviewPreps.find({ userId: req.userId, jobId: job._id }, { sort: { createdAt: -1 }, limit: 1 });
  res.json({ prep: prep[0] || null });
});

r.post('/:id/interview-prep', async (req, res) => {
  await requireFeature(req.user, 'interviewPrep');
  await consume(req.user, 'interviewPreps', 1, { dryRun: true });
  let job = await owned('jobs', req.params.id, req.userId, 'Job');
  const profile = await getProfile(req.userId);
  if (!job.analysis) job = await db.jobs.update({ _id: job._id }, { analysis: await analyzeJob(job.extracted, profile), analyzedAt: new Date() });
  const prep = await generateInterviewPrep(profile, job.extracted, job.analysis);
  await db.interviewPreps.remove({ userId: req.userId, jobId: job._id }, true);
  const saved = await db.interviewPreps.insert({ userId: req.userId, jobId: job._id, applicationId: job.applicationId || null, company: job.extracted.company || '', position: job.extracted.title || '', ...prep });
  await consume(req.user, 'interviewPreps');
  res.status(201).json({ prep: saved });
});

r.patch('/:id/interview-prep/:qid', async (req, res) => {
  const job = await owned('jobs', req.params.id, req.userId, 'Job');
  const prep = await db.interviewPreps.findOne({ userId: req.userId, jobId: job._id });
  if (!prep) throw new HttpError(404, 'Interview preparation not found');
  const questions = prep.questions.map((q) => (q.id === req.params.qid ? { ...q, myAnswer: String(req.body?.myAnswer ?? q.myAnswer ?? '').slice(0, 5000), practiced: req.body?.practiced ?? q.practiced ?? false } : q));
  res.json({ prep: await db.interviewPreps.update({ _id: prep._id }, { questions }) });
});

export default r;
