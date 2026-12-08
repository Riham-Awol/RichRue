import { Router } from 'express';
import { db, newId } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, owned } from './helpers.js';
import { completeAnswer, templateAnswers, aiAnswers, templateMessages, aiLetterAndMessages, aiCv, templateCv, templateCoverLetter } from '../services/generator.js';
import { aiEnabled } from '../services/ai.js';
import { nextVersion } from './jobs.js';
import { consume } from '../services/platform.js';

const r = Router();

async function load(req) {
  const pkg = await owned('packages', req.params.id, req.userId, 'Application package');
  const job = await owned('jobs', pkg.jobId, req.userId, 'Job');
  return { pkg, job };
}

r.get('/:id', async (req, res) => {
  const { pkg, job } = await load(req);
  const [cvDoc, clDoc] = await Promise.all([db.documents.findOne({ _id: pkg.cvDocId }), db.documents.findOne({ _id: pkg.clDocId })]);
  res.json({ package: pkg, job, cvDoc, clDoc });
});

// edit answers/messages directly
r.put('/:id', async (req, res) => {
  const { pkg } = await load(req);
  const patch = {};
  if (Array.isArray(req.body?.answers)) patch.answers = req.body.answers;
  if (req.body?.messages && typeof req.body.messages === 'object') patch.messages = req.body.messages;
  res.json({ package: await db.packages.update({ _id: pkg._id }, patch) });
});

// add a custom question (e.g. found in the application form)
r.post('/:id/answers', async (req, res) => {
  const { pkg, job } = await load(req);
  const question = String(req.body?.question || '').trim();
  if (!question) throw new HttpError(400, 'Enter the question.');
  const profile = await getProfile(req.userId);
  const library = await db.answers.find({ userId: req.userId });
  const fakeJob = { ...job.extracted, applicationQuestions: [{ label: question, required: false }] };
  let generated = templateAnswers(profile, fakeJob, job.analysis, library).find((a) => a.question === question);
  if (aiEnabled() && generated?.kind && !['salary', 'availability', 'authorization', 'relocation'].includes(generated.kind)) {
    try {
      const ai = await aiAnswers(profile, fakeJob, job.analysis, library);
      generated = ai.find((a) => a.question === question) || generated;
    } catch { /* template answer is fine */ }
  }
  const answer = { ...(generated || { question, answer: '', status: 'needs_input', inputPrompt: 'Tell me what to include.', source: 'template', kind: 'custom' }), id: newId(), custom: true, approved: false };
  const updated = await db.packages.update({ _id: pkg._id }, { answers: [...pkg.answers, answer] });
  res.status(201).json({ package: updated, answer });
});

r.post('/:id/answers/:aid/complete', async (req, res) => {
  const { pkg, job } = await load(req);
  const a = pkg.answers.find((x) => x.id === req.params.aid);
  if (!a) throw new HttpError(404, 'Answer not found');
  const input = String(req.body?.input || '').trim();
  if (!input) throw new HttpError(400, 'Provide the missing information.');
  const profile = await getProfile(req.userId);
  const done = await completeAnswer(profile, job.extracted, a, input);
  // Optional: save structural facts to preferences – only when the user explicitly asks.
  const save = req.body?.saveToProfile;
  if (save && ['salaryExpectation', 'availability', 'workAuthorization', 'howDidYouHear', 'noticePeriod'].includes(save)) {
    await db.profiles.update({ _id: profile._id }, { preferences: { ...profile.preferences, [save]: input } });
  }
  const answers = pkg.answers.map((x) => (x.id === a.id ? { ...x, answer: done.answer, status: 'needs_review', inputPrompt: '', userInput: input, source: done.source } : x));
  res.json({ package: await db.packages.update({ _id: pkg._id }, { answers }) });
});

r.post('/:id/answers/:aid/approve', async (req, res) => {
  const { pkg, job } = await load(req);
  const a = pkg.answers.find((x) => x.id === req.params.aid);
  if (!a) throw new HttpError(404, 'Answer not found');
  const text = String(req.body?.answer ?? a.answer).trim();
  if (!text) throw new HttpError(400, 'An empty answer cannot be approved.');
  const answers = pkg.answers.map((x) => (x.id === a.id ? { ...x, answer: text, status: 'ready', approved: true, inputPrompt: '' } : x));
  // Learn: store approved answer in the library (never changes profile facts)
  const ex = await db.answers.findOne({ userId: req.userId, question: a.question, jobId: job._id });
  if (ex) await db.answers.update({ _id: ex._id }, { answer: text });
  else await db.answers.insert({ userId: req.userId, question: a.question, kind: a.kind || 'custom', answer: text, jobId: job._id, company: job.extracted.company, role: job.extracted.title });
  res.json({ package: await db.packages.update({ _id: pkg._id }, { answers }) });
});

r.delete('/:id/answers/:aid', async (req, res) => {
  const { pkg } = await load(req);
  res.json({ package: await db.packages.update({ _id: pkg._id }, { answers: pkg.answers.filter((x) => x.id !== req.params.aid) }) });
});

// regenerate one part (CV / cover letter create a NEW version; old versions stay in history)
r.post('/:id/regenerate', async (req, res) => {
  const { pkg, job } = await load(req);
  await consume(req.user, 'regenerations', 1, { dryRun: true });
  const part = req.body?.part;
  if (!['cv', 'coverLetter', 'messages', 'answers'].includes(part)) throw new HttpError(400, 'Unknown part');
  const profile = await getProfile(req.userId);
  const library = await db.answers.find({ userId: req.userId });
  const label = `${job.extracted.company || 'Company'} – ${job.extracted.title || 'Role'}`;
  let warning = null;
  if (part === 'cv') {
    let cv = templateCv(profile, job.extracted, job.analysis);
    if (aiEnabled()) { try { cv = await aiCv(profile, job.extracted, job.analysis); } catch (e) { warning = e.message; } }
    const v = await nextVersion(req.userId, job._id, 'cv');
    const doc = await db.documents.insert({ userId: req.userId, type: 'cv', jobId: job._id, name: `CV – ${label}`, version: v, content: cv, source: aiEnabled() && !warning ? 'ai' : 'template' });
    await db.packages.update({ _id: pkg._id }, { cvDocId: doc._id });
    if (job.applicationId) await db.applications.update({ _id: job.applicationId }, { cvDocId: doc._id, cvVersion: `v${v}` });
  } else if (part === 'coverLetter' || part === 'messages') {
    let letter = templateCoverLetter(profile, job.extracted, job.analysis);
    let messages = templateMessages(profile, job.extracted, job.analysis);
    if (aiEnabled()) { try { const r2 = await aiLetterAndMessages(profile, job.extracted, job.analysis); letter = r2.coverLetter || letter; messages = r2.messages; } catch (e) { warning = e.message; } }
    if (part === 'coverLetter') {
      const v = await nextVersion(req.userId, job._id, 'cover_letter');
      const doc = await db.documents.insert({ userId: req.userId, type: 'cover_letter', jobId: job._id, name: `Cover letter – ${label}`, version: v, content: letter, source: aiEnabled() && !warning ? 'ai' : 'template' });
      await db.packages.update({ _id: pkg._id }, { clDocId: doc._id });
      if (job.applicationId) await db.applications.update({ _id: job.applicationId }, { clDocId: doc._id, coverLetterVersion: `v${v}` });
    } else await db.packages.update({ _id: pkg._id }, { messages });
  } else if (part === 'answers') {
    let answers = templateAnswers(profile, job.extracted, job.analysis, library);
    if (aiEnabled()) { try { answers = await aiAnswers(profile, job.extracted, job.analysis, library); } catch (e) { warning = e.message; } }
    const keep = pkg.answers.filter((a) => a.approved || a.custom);
    answers = answers.map((a) => keep.find((k) => k.question === a.question) || a);
    for (const k of keep) if (!answers.some((a) => a.question === k.question)) answers.push(k);
    await db.packages.update({ _id: pkg._id }, { answers });
  } else throw new HttpError(400, 'Unknown part');
  await consume(req.user, 'regenerations');
  const fresh = await db.packages.findOne({ _id: pkg._id });
  const [cvDoc, clDoc] = await Promise.all([db.documents.findOne({ _id: fresh.cvDocId }), db.documents.findOne({ _id: fresh.clDocId })]);
  res.json({ package: fresh, cvDoc, clDoc, warning });
});

export default r;
