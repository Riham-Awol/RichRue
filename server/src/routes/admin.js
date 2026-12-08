// Platform administration (owner / admin role). Shows platform metrics and account metadata only –
// never CVs, profiles, answers or documents. Private content is reachable solely through a support
// request whose owner granted time-limited access, with a stated reason, and every view is audited.
import { Router } from 'express';
import { db } from '../db.js';
import { HttpError, publicUser } from '../middleware/auth.js';
import { getPlatform, updatePlatform, METRICS, monthKey, DEFAULT_PLANS } from '../services/platform.js';
import { aiStatus } from '../services/ai.js';
import { mailConfigured } from '../services/mailer.js';
import { accessActive } from './support.js';
import { googleConfigured } from './auth.js';
import { dbMode } from '../db.js';
import { config } from '../config.js';

const r = Router();
const DAY = 24 * 3600 * 1000;
const since = (days) => new Date(Date.now() - days * DAY);
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
function series(rows, field, days = 30) {
  const out = Object.fromEntries(Array.from({ length: days }, (_, i) => [dayKey(Date.now() - (days - 1 - i) * DAY), 0]));
  for (const row of rows) { const k = row[field] && dayKey(row[field]); if (k in out) out[k] += 1; }
  return Object.entries(out).map(([day, count]) => ({ day, count }));
}
const requireOwner = (req) => { if (req.user.role !== 'owner') throw new HttpError(403, 'Only the platform owner can do this.'); };

r.get('/overview', async (req, res) => {
  const month = monthKey();
  const [users, jobs30, docs30, ai, events7] = await Promise.all([
    db.users.find({}),
    db.jobs.find({ createdAt: { $gte: since(30) } }),
    db.documents.find({ createdAt: { $gte: since(30) } }),
    db.aiUsage.find({ month }),
    db.events.find({ createdAt: { $gte: since(7) } }),
  ]);
  const prevMonth = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15));
  const aiPrev = await db.aiUsage.find({ month: prevMonth });
  const sum = (rows, k) => rows.reduce((s, x) => s + (x[k] || 0), 0);
  const byOp = {};
  for (const x of ai) { const o = byOp[x.op] ||= { op: x.op, calls: 0, costUsd: 0, failed: 0 }; o.calls += 1; o.costUsd += x.costUsd || 0; if (!x.ok) o.failed += 1; }
  res.json({
    users: {
      total: users.length,
      new7: users.filter((u) => new Date(u.createdAt) >= since(7)).length,
      new30: users.filter((u) => new Date(u.createdAt) >= since(30)).length,
      active7: users.filter((u) => u.lastActiveAt && new Date(u.lastActiveAt) >= since(7)).length,
      active30: users.filter((u) => u.lastActiveAt && new Date(u.lastActiveAt) >= since(30)).length,
      verified: users.filter((u) => u.emailVerified).length,
      suspended: users.filter((u) => u.status === 'suspended').length,
      byPlan: users.reduce((m, u) => ({ ...m, [u.plan || 'free']: (m[u.plan || 'free'] || 0) + 1 }), {}),
    },
    totals: {
      jobAnalyses: await db.jobs.count({ analysis: { $ne: null } }),
      cvs: await db.documents.count({ type: 'cv' }),
      coverLetters: await db.documents.count({ type: 'cover_letter' }),
      packages: await db.packages.count({}),
      applications: await db.applications.count({}),
      submitted: await db.applications.count({ status: { $in: ['Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'] } }),
      interviewPreps: await db.interviewPreps.count({}),
      openSupport: await db.support.count({ status: { $in: ['open', 'in_progress'] } }),
    },
    daily: {
      registrations: series(users.filter((u) => new Date(u.createdAt) >= since(30)), 'createdAt'),
      analyses: series(jobs30, 'createdAt'),
      documents: series(docs30, 'createdAt'),
    },
    ai: {
      month, calls: ai.length, failed: ai.filter((x) => !x.ok).length,
      inputTokens: sum(ai, 'inputTokens'), outputTokens: sum(ai, 'outputTokens'),
      costUsd: sum(ai, 'costUsd'), prevMonthCostUsd: sum(aiPrev, 'costUsd'),
      unpriced: ai.filter((x) => !x.priced).length,
      byOp: Object.values(byOp).sort((a, b) => b.costUsd - a.costUsd),
    },
    errors7: events7.length,
    system: { ai: aiStatus(), email: mailConfigured(), google: googleConfigured(), database: dbMode(), automationHeadless: config.automation.headless, automationAvailable: config.automation.available, serverless: config.serverless },
  });
});

// ---------------------------------------------------------------- users (account metadata only)
r.get('/users', async (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  const all = await db.users.find({}, { sort: { createdAt: -1 } });
  const month = monthKey();
  const [usage, ai] = await Promise.all([db.usage.find({ month }), db.aiUsage.find({ month })]);
  const rows = all.filter((u) => !q || u.email.includes(q) || (u.name || '').toLowerCase().includes(q)).slice(0, 500).map((u) => ({
    ...publicUser(u),
    lastActiveAt: u.lastActiveAt || null,
    usage: usage.find((x) => x.userId === u._id)?.counts || {},
    aiCostUsd: ai.filter((x) => x.userId === u._id).reduce((s, x) => s + (x.costUsd || 0), 0),
  }));
  res.json({ users: rows, metrics: METRICS });
});

r.patch('/users/:id', async (req, res) => {
  const u = await db.users.findOne({ _id: req.params.id });
  if (!u) throw new HttpError(404, 'User not found');
  const platform = await getPlatform();
  const patch = {};
  if (req.body?.status !== undefined) {
    if (u.role === 'owner') throw new HttpError(400, 'The owner account cannot be suspended.');
    if (!['active', 'suspended'].includes(req.body.status)) throw new HttpError(400, 'Invalid status');
    patch.status = req.body.status;
    if (req.body.status === 'suspended') patch.sessionVersion = (u.sessionVersion || 0) + 1; // sign out everywhere
  }
  if (req.body?.plan !== undefined) {
    if (!platform.plans[req.body.plan]) throw new HttpError(400, 'Unknown plan');
    patch.plan = req.body.plan;
  }
  if (req.body?.role !== undefined) {
    requireOwner(req);
    if (u.role === 'owner' || !['user', 'admin'].includes(req.body.role)) throw new HttpError(400, 'Invalid role change');
    patch.role = req.body.role;
  }
  if (req.body?.emailVerified === true) patch.emailVerified = true;
  const updated = await db.users.update({ _id: u._id }, patch);
  await db.audit.insert({ actorId: req.userId, action: 'user.update', targetUserId: u._id, details: patch.sessionVersion ? { ...patch, sessionVersion: undefined } : patch });
  res.json({ user: publicUser(updated) });
});

r.post('/users/:id/signout', async (req, res) => {
  const u = await db.users.findOne({ _id: req.params.id });
  if (!u) throw new HttpError(404, 'User not found');
  await db.users.update({ _id: u._id }, { sessionVersion: (u.sessionVersion || 0) + 1 });
  await db.audit.insert({ actorId: req.userId, action: 'user.signout', targetUserId: u._id });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- platform settings & plans
const SETTINGS_KEYS = ['registrationOpen', 'requireEmailVerification', 'aiForUsers', 'monthlyAiBudgetUsd', 'announcement'];
r.get('/settings', async (req, res) => {
  const p = await getPlatform();
  res.json({ settings: Object.fromEntries(SETTINGS_KEYS.map((k) => [k, p[k]])), aiPricing: p.aiPricing, payments: p.payments, plans: p.plans, metrics: METRICS, defaultPlans: DEFAULT_PLANS });
});

r.put('/settings', async (req, res) => {
  requireOwner(req);
  const b = req.body || {};
  const patch = {};
  if ('registrationOpen' in b) patch.registrationOpen = !!b.registrationOpen;
  if ('requireEmailVerification' in b) patch.requireEmailVerification = b.requireEmailVerification === null ? null : !!b.requireEmailVerification;
  if ('aiForUsers' in b) patch.aiForUsers = !!b.aiForUsers;
  if ('monthlyAiBudgetUsd' in b) patch.monthlyAiBudgetUsd = b.monthlyAiBudgetUsd === null || b.monthlyAiBudgetUsd === '' ? null : Math.max(0, Number(b.monthlyAiBudgetUsd) || 0);
  if ('announcement' in b) patch.announcement = String(b.announcement || '').slice(0, 300);
  if (b.aiPricing && typeof b.aiPricing === 'object') {
    patch.aiPricing = Object.fromEntries(Object.entries(b.aiPricing).filter(([k]) => /^[a-z0-9.-]{3,60}$/.test(k)).map(([k, v]) => [k, Object.fromEntries(['input', 'output', 'cacheRead', 'cacheWrite'].map((f) => [f, Math.max(0, Number(v?.[f]) || 0)]))]));
  }
  const p = await updatePlatform(patch);
  await db.audit.insert({ actorId: req.userId, action: 'platform.settings', details: patch });
  res.json({ settings: Object.fromEntries(SETTINGS_KEYS.map((k) => [k, p[k]])), aiPricing: p.aiPricing });
});

r.put('/plans', async (req, res) => {
  requireOwner(req);
  const plans = {};
  const platform = await getPlatform();
  const current = platform.plans;
  for (const id of Object.keys(DEFAULT_PLANS)) {
    const incoming = req.body?.plans?.[id] || current[id];
    const lim = (v) => (v === null || v === '' || v === undefined ? null : Math.max(0, Math.floor(Number(v) || 0)));
    plans[id] = {
      ...current[id],
      name: String(incoming.name || current[id].name).slice(0, 40),
      description: String(incoming.description ?? current[id].description).slice(0, 300),
      priceMonthly: incoming.priceMonthly === null || incoming.priceMonthly === '' ? null : Math.max(0, Number(incoming.priceMonthly) || 0),
      // A paid plan can only be offered after a payment provider is configured.
      available: id === 'free' ? true : !!incoming.available && !!platform.payments?.configured,
      limits: Object.fromEntries(Object.keys(METRICS).map((m) => [m, lim(incoming.limits?.[m])])),
      features: Object.fromEntries(Object.keys(DEFAULT_PLANS[id].features).map((f) => [f, !!(incoming.features?.[f] ?? current[id].features[f])])),
    };
  }
  const p = await updatePlatform({ plans });
  await db.audit.insert({ actorId: req.userId, action: 'platform.plans' });
  res.json({ plans: p.plans });
});

// ---------------------------------------------------------------- errors & failed requests
r.get('/events', async (req, res) => {
  const events = await db.events.find({}, { sort: { createdAt: -1 }, limit: 200 });
  res.json({ events: events.map(({ userId, ...e }) => ({ ...e, user: userId ? userId.slice(-6) : '' })) });
});

r.get('/audit', async (req, res) => {
  res.json({ audit: await db.audit.find({}, { sort: { createdAt: -1 }, limit: 200 }) });
});

// ---------------------------------------------------------------- support
r.get('/support', async (req, res) => {
  const tickets = await db.support.find({}, { sort: { updatedAt: -1 }, limit: 300 });
  const users = await db.users.find({ _id: { $in: [...new Set(tickets.map((t) => t.userId))] } });
  res.json({ tickets: tickets.map((t) => { const u = users.find((x) => x._id === t.userId); return { ...t, accessActive: accessActive(t), user: u ? { id: u._id, name: u.name, email: u.email, plan: u.plan } : null }; }) });
});

r.post('/support/:id/reply', async (req, res) => {
  const t = await db.support.findOne({ _id: req.params.id });
  if (!t) throw new HttpError(404, 'Request not found');
  const text = String(req.body?.text || '').trim().slice(0, 5000);
  if (!text) throw new HttpError(400, 'Write a message.');
  const status = ['open', 'in_progress', 'closed'].includes(req.body?.status) ? req.body.status : 'in_progress';
  const u = await db.support.update({ _id: t._id }, { messages: [...t.messages, { from: 'support', text, at: new Date().toISOString(), by: req.user.name || 'Support' }], status });
  res.json({ ticket: u });
});

r.patch('/support/:id', async (req, res) => {
  const t = await db.support.findOne({ _id: req.params.id });
  if (!t) throw new HttpError(404, 'Request not found');
  if (!['open', 'in_progress', 'closed'].includes(req.body?.status)) throw new HttpError(400, 'Invalid status');
  res.json({ ticket: await db.support.update({ _id: t._id }, { status: req.body.status }) });
});

/** Read-only view of a user's career data – only with the user's active grant on this request, and a reason. */
r.post('/support/:id/user-data', async (req, res) => {
  const t = await db.support.findOne({ _id: req.params.id });
  if (!t) throw new HttpError(404, 'Request not found');
  if (!accessActive(t)) throw new HttpError(403, 'The user has not granted (or has revoked / let expire) support access for this request.');
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 10) throw new HttpError(400, 'State why you need to see this data (at least 10 characters). The user will see it.');
  await db.audit.insert({ actorId: req.userId, action: 'support.view_user_data', targetUserId: t.userId, ticketId: t._id, reason });
  const q = { userId: t.userId };
  const [profile, applications, documents, jobs] = await Promise.all([db.profiles.findOne(q), db.applications.find(q), db.documents.find(q), db.jobs.find(q)]);
  res.json({
    profile,
    applications: applications.map(({ company, position, status, dateApplied, matchScore }) => ({ company, position, status, dateApplied, matchScore })),
    documents: documents.map(({ _id, type, name, version, createdAt }) => ({ _id, type, name, version, createdAt })),
    jobs: jobs.map(({ _id, extracted, extractionMethod, aiError, createdAt }) => ({ _id, title: extracted?.title, company: extracted?.company, extractionMethod, aiError, createdAt })),
    expiresAt: t.access.expiresAt,
  });
});

export default r;
