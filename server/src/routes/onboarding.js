import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { getProfile, profileCompleteness } from './helpers.js';
import { describe, answer, back, skipToReview, missingInfo, generateSummary } from '../services/onboarding.js';
import { findCountry } from '../services/geo.js';

const r = Router();

async function save(p, patch) {
  const updated = await db.profiles.update({ _id: p._id }, patch);
  return updated;
}

const view = (p) => ({ onboarding: describe(p), profileStatus: p.profileStatus, completeness: profileCompleteness(p) });

r.get('/', async (req, res) => {
  const p = await getProfile(req.userId);
  res.json(view(p));
});

r.post('/start', async (req, res) => {
  const p = await getProfile(req.userId);
  if (p.onboarding?.status === 'complete') return res.json(view(p));
  const onboarding = { status: 'in_progress', qid: p.onboarding?.qid || 'name', ctx: p.onboarding?.ctx || {}, history: p.onboarding?.history || [], transcript: p.onboarding?.transcript || [] };
  res.json(view(await save(p, { onboarding })));
});

r.post('/answer', async (req, res) => {
  const p = await getProfile(req.userId);
  const out = await answer(p, { qid: req.body?.qid, value: req.body?.value, skip: req.body?.skip === true });
  if (out.error) throw new HttpError(out.stale ? 409 : 400, out.error, { onboarding: describe(p) });
  const { _id, userId, createdAt, updatedAt, ...rest } = out.profile;
  res.json(view(await save(p, rest)));
});

r.post('/back', async (req, res) => {
  const p = await getProfile(req.userId);
  if (p.onboarding?.status === 'complete') throw new HttpError(400, 'Your profile is already confirmed.');
  const b = back(p);
  res.json(view(await save(p, { onboarding: b.onboarding })));
});

r.post('/review', async (req, res) => {
  const p = await getProfile(req.userId);
  if (p.onboarding?.status === 'complete') return res.json(view(p));
  res.json(view(await save(p, { onboarding: skipToReview(p).onboarding })));
});

/** Return from the review screen to the questions (continues where the user left off). */
r.post('/resume', async (req, res) => {
  const p = await getProfile(req.userId);
  if (p.onboarding?.status === 'complete') throw new HttpError(400, 'Your profile is already confirmed.');
  const o = p.onboarding || {};
  const last = (o.history || []).at(-1);
  const onboarding = { ...o, status: 'in_progress', qid: last?.qid || 'name', ctx: last?.ctx || {}, history: (o.history || []).slice(0, -1) };
  res.json(view(await save(p, { onboarding })));
});

r.post('/summary', async (req, res) => {
  const p = await getProfile(req.userId);
  const out = await generateSummary(p);
  res.json(out);
});

r.post('/confirm', async (req, res) => {
  const p = await getProfile(req.userId);
  if (p.profileStatus === 'active' && p.onboarding?.status === 'complete') return res.json(view(p));
  const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim().slice(0, 2000) : p.summary;
  const candidate = { ...p, summary };
  const required = missingInfo(candidate).filter((m) => m.required);
  if (required.length) throw new HttpError(400, `Please complete: ${required.map((m) => m.label).join(', ')}.`, { missing: required });
  if (req.body?.confirmed !== true) throw new HttpError(400, 'Please confirm that the information is correct.');
  const country = findCountry(p.personal.country)?.name || p.personal.country;
  const updated = await save(p, {
    summary,
    personal: { ...p.personal, country },
    profileStatus: 'active',
    confirmedAt: new Date(),
    onboarding: { ...(p.onboarding || {}), status: 'complete', qid: null },
  });
  // keep the account's country in step with the confirmed profile
  await db.users.update({ _id: req.userId }, { country, name: req.user.name || p.personal.fullName });
  res.json(view(updated));
});

export default r;
