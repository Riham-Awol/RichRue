// Platform-wide settings (owner-editable), subscription plans, monthly usage counters.
import { db } from '../db.js';
import { HttpError } from '../middleware/errors.js';
import { mailConfigured } from './mailer.js';

export const METRICS = {
  analyses: 'Job analyses',
  packages: 'Tailored CV + cover letter packages',
  regenerations: 'Document regenerations',
  interviewPreps: 'Interview preparations',
  discoverySearches: 'Job discovery searches',
  automationRuns: 'Automatic form-filling sessions',
  aiCalls: 'AI requests (all features)',
};

// Every plan gets every core feature; plans differ by monthly limits. The owner can change all of this.
// `null` = unlimited.
export const DEFAULT_PLANS = {
  free: {
    name: 'Free', priceMonthly: 0, currency: 'USD', available: true,
    description: 'Career profile, job analysis, tailored documents and copy-and-paste applications.',
    limits: { analyses: 20, packages: 8, regenerations: 15, interviewPreps: 5, discoverySearches: 100, automationRuns: 5, aiCalls: 250 },
    features: { interviewPrep: true, discovery: true, automation: true },
  },
  pro: {
    name: 'Pro', priceMonthly: null, currency: 'USD', available: false,
    description: 'Higher monthly limits for analyses, tailored documents and interview preparation.',
    limits: { analyses: 120, packages: 60, regenerations: 150, interviewPreps: 40, discoverySearches: 600, automationRuns: 40, aiCalls: 2000 },
    features: { interviewPrep: true, discovery: true, automation: true },
  },
  premium: {
    name: 'Premium', priceMonthly: null, currency: 'USD', available: false,
    description: 'Highest monthly limits for heavy job searches.',
    limits: { analyses: 400, packages: 200, regenerations: 500, interviewPreps: 120, discoverySearches: 2000, automationRuns: 150, aiCalls: 8000 },
    features: { interviewPrep: true, discovery: true, automation: true },
  },
};

// USD per million tokens. Estimates from published list prices; editable in Admin → Settings.
export const DEFAULT_PRICING = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
};

const DEFAULTS = {
  registrationOpen: true,
  requireEmailVerification: null, // null = automatic: required when email delivery (SMTP) is configured
  aiForUsers: true,
  monthlyAiBudgetUsd: null, // platform-wide soft cap; when reached, non-owner AI falls back to rules/templates
  plans: DEFAULT_PLANS,
  aiPricing: DEFAULT_PRICING,
  payments: { provider: '', configured: false },
  announcement: '',
};

// Short-lived cache: on serverless hosting several instances run at once, so admin changes must reach them soon.
let cache = null;
let cachedAt = 0;
const CACHE_MS = 15 * 1000;
export async function getPlatform() {
  if (cache && Date.now() - cachedAt < CACHE_MS) return cache;
  let doc = await db.platform.findOne({ _id: 'platform' });
  if (!doc) doc = await db.platform.insert({ _id: 'platform', ...DEFAULTS });
  cache = { ...DEFAULTS, ...doc, plans: { ...DEFAULT_PLANS, ...(doc.plans || {}) }, aiPricing: { ...DEFAULT_PRICING, ...(doc.aiPricing || {}) } };
  cachedAt = Date.now();
  return cache;
}
export async function updatePlatform(patch) {
  await getPlatform();
  await db.platform.update({ _id: 'platform' }, patch);
  cache = null;
  return getPlatform();
}
export const resetPlatformCache = () => { cache = null; };

export function verificationRequired(p) {
  return p.requireEmailVerification === null || p.requireEmailVerification === undefined ? mailConfigured() : !!p.requireEmailVerification;
}

export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);
const privileged = (user) => ['owner', 'admin'].includes(user?.role);

export async function planFor(user) {
  const p = await getPlatform();
  if (privileged(user)) return { id: user.role, name: user.role === 'owner' ? 'Owner' : 'Admin', limits: Object.fromEntries(Object.keys(METRICS).map((k) => [k, null])), features: { interviewPrep: true, discovery: true, automation: true } };
  const id = p.plans[user?.plan] ? user.plan : 'free';
  return { id, ...p.plans[id] };
}

export async function usageFor(userId, month = monthKey()) {
  const u = await db.usage.findOne({ userId, month });
  return u?.counts || {};
}

/** Throws 429 when the limit would be exceeded. `dryRun` only checks (call again after the work succeeded to count it). Throws 429 when the user's plan limit for `metric` is used up; otherwise counts one use. */
export async function consume(user, metric, n = 1, { dryRun = false } = {}) {
  const plan = await planFor(user);
  const limit = plan.limits?.[metric];
  const month = monthKey();
  const doc = await db.usage.findOne({ userId: user._id, month });
  const used = doc?.counts?.[metric] || 0;
  if (limit !== null && limit !== undefined && used + n > limit) {
    throw new HttpError(429, `You have used all ${limit} ${METRICS[metric].toLowerCase()} included in the ${plan.name} plan this month. The limit resets on the 1st.`, { code: 'plan_limit', metric, limit });
  }
  if (dryRun) return;
  const counts = { ...(doc?.counts || {}), [metric]: used + n };
  if (doc) await db.usage.update({ _id: doc._id }, { counts });
  else await db.usage.insert({ userId: user._id, month, counts });
}

export async function requireFeature(user, feature) {
  const plan = await planFor(user);
  if (plan.features && plan.features[feature] === false) throw new HttpError(403, `This feature is not included in the ${plan.name} plan.`, { code: 'plan_feature', feature });
}

/** Whether AI may be used for this user right now (global switch, budget, plan AI allowance). */
export async function aiAllowedFor(user) {
  if (privileged(user)) return { allowed: true };
  const p = await getPlatform();
  if (!p.aiForUsers) return { allowed: false, reason: 'AI features are paused by the platform owner; rule-based mode is used.' };
  if (p.monthlyAiBudgetUsd) {
    const spent = await aiSpend(monthKey());
    if (spent >= p.monthlyAiBudgetUsd) return { allowed: false, reason: 'The platform AI budget for this month has been reached; rule-based mode is used.' };
  }
  const plan = await planFor(user);
  const used = (await usageFor(user._id)).aiCalls || 0;
  if (plan.limits.aiCalls !== null && used >= plan.limits.aiCalls) return { allowed: false, reason: `Monthly AI allowance of the ${plan.name} plan used up; rule-based mode is used until the 1st.` };
  return { allowed: true };
}

export async function aiSpend(month) {
  const rows = await db.aiUsage.find({ month });
  return rows.reduce((s, r) => s + (r.costUsd || 0), 0);
}
