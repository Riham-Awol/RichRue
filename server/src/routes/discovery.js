import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { discoverJobs, SOURCE_LIST, CATEGORY_LIST, REGION_LIST } from '../services/discovery.js';
import { extractJob } from '../services/jobExtract.js';
import { consume, requireFeature } from '../services/platform.js';
import { getProfile } from './helpers.js';
import { saveJob, checkAnalyses } from './jobs.js';

const r = Router();
const lastResults = new Map(); // userId -> Map(jobId -> job)

const list = (v) => (v ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : []);

r.get('/sources', (req, res) => res.json({
  sources: SOURCE_LIST,
  categories: CATEGORY_LIST.map(([id, label]) => ({ id, label })),
  regions: REGION_LIST.map(([id, label]) => ({ id, label })),
}));

r.get('/', async (req, res) => {
  await requireFeature(req.user, 'discovery');
  await consume(req.user, 'discoverySearches', 1, { dryRun: true });
  const profile = await getProfile(req.userId);
  const settings = await db.settings.findOne({ userId: req.userId });
  const d = settings?.discovery || {};
  const result = await discoverJobs({
    q: String(req.query.q || '').trim(),
    sources: list(req.query.sources).length ? list(req.query.sources) : d.sources,
    remoteOnly: req.query.remote === 'true',
    regions: list(req.query.regions),
    levels: list(req.query.levels),
    categories: list(req.query.categories),
    salaryMin: req.query.salaryMin ? Number(req.query.salaryMin) : null,
    maxAgeDays: d.maxAgeDays || 45,
    watchlist: d.watchlist || {},
    profile,
    relevantOnly: req.query.all !== 'true',
  });
  await consume(req.user, 'discoverySearches');
  lastResults.set(req.userId, new Map(result.jobs.map((j) => [j.id, j])));
  res.json({ ...result, jobs: result.jobs.map(({ description, ...j }) => j) });
});

/** Dashboard recommendations: the user's own profile decides relevance and ranking. Not counted as a search. */
r.get('/recommended', async (req, res) => {
  await requireFeature(req.user, 'discovery');
  const profile = await getProfile(req.userId);
  const settings = await db.settings.findOne({ userId: req.userId });
  const d = settings?.discovery || {};
  const result = await discoverJobs({ sources: d.sources, maxAgeDays: d.maxAgeDays || 45, watchlist: d.watchlist || {}, profile, levels: profile.preferences?.levels || [] });
  const jobs = result.jobs.filter((j) => j.eligibility !== 'no').slice(0, 8);
  const prev = lastResults.get(req.userId) || new Map();
  for (const j of jobs) prev.set(j.id, j);
  lastResults.set(req.userId, prev);
  res.json({ jobs: jobs.map(({ description, ...j }) => j), errors: result.errors, country: result.country, fetchedAt: result.fetchedAt });
});

function cached(req) {
  const j = lastResults.get(req.userId)?.get(req.body?.id);
  if (!j) throw new HttpError(404, 'This listing is no longer in your recent search results. Search again.');
  return j;
}

r.post('/analyze', async (req, res) => {
  const j = cached(req);
  await checkAnalyses(req);
  const text = `${j.title}\n${j.company}\nLocation: ${j.location}\n${j.salary ? `Salary: ${j.salary}\n` : ''}\n${j.description}`;
  const hints = { title: j.title, company: j.company, location: j.location, applicationUrl: j.url, postedDate: j.postedAt, deadline: j.deadline, ...(j.remote ? { workplaceType: 'remote' } : {}) };
  const { job, method, aiError } = await extractJob({ text, hints });
  const saved = await saveJob(req.user, { source: `discovery:${j.source}`, sourceUrl: j.url, rawText: text, extracted: job, method, aiError });
  res.status(201).json({ job: saved });
});

r.post('/save', async (req, res) => {
  const j = cached(req);
  const exists = await db.applications.findOne({ userId: req.userId, jobUrl: j.url });
  if (exists) return res.json({ application: exists, existed: true });
  const app = await db.applications.insert({
    userId: req.userId, company: j.company, position: j.title, jobUrl: j.url, applicationUrl: j.url, location: j.location, salary: j.salary,
    matchScore: null, status: 'Saved', statusHistory: [{ status: 'Saved', at: new Date().toISOString() }], dateApplied: null, notes: `Found via ${j.source}. Posted ${j.postedAt ? j.postedAt.slice(0, 10) : 'n/a'}.`,
    reminders: [], cvVersion: '', coverLetterVersion: '', jobId: null, source: j.source,
    checklist: { cv: false, coverLetter: false, personal: false, questions: false, reviewed: false, submitted: false },
  });
  res.status(201).json({ application: app });
});

export default r;
