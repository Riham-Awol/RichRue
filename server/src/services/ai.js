// Thin wrapper around the Claude API (official SDK). The key never leaves the server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { reqCtx } from '../context.js';
import { db } from '../db.js';

let client = null;

export function aiStatus() {
  if (config.ai.disabled) return { enabled: false, reason: 'AI is disabled by AI_DISABLED=true' };
  const hasEnv = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const hasProfile = fs.existsSync(path.join(os.homedir(), '.config', 'anthropic'));
  if (!hasEnv && !hasProfile) {
    return { enabled: false, reason: 'No Claude credentials found. Run `ant auth login` or set ANTHROPIC_API_KEY in server/.env.' };
  }
  return { enabled: true, model: config.ai.model };
}

/** AI is used only when credentials exist AND the current user is allowed (plan, budget, owner switch). */
export const aiEnabled = () => aiStatus().enabled && reqCtx().aiAllowed !== false;

async function recordUsage({ res, error, started }) {
  const c = reqCtx();
  try {
    const { getPlatform, monthKey } = await import('./platform.js');
    const usage = res?.usage || {};
    const model = res?.model || config.ai.model;
    const pricing = (await getPlatform()).aiPricing;
    const pr = pricing[model] || pricing[Object.keys(pricing).find((k) => model.startsWith(k))] || null;
    const inTok = usage.input_tokens || 0;
    const outTok = usage.output_tokens || 0;
    const cr = usage.cache_read_input_tokens || 0;
    const cw = usage.cache_creation_input_tokens || 0;
    const costUsd = pr ? (inTok * pr.input + outTok * pr.output + cr * pr.cacheRead + cw * pr.cacheWrite) / 1e6 : 0;
    await db.aiUsage.insert({ userId: c.userId || null, op: c.op || 'other', model, month: monthKey(), inputTokens: inTok, outputTokens: outTok, cacheReadTokens: cr, cacheWriteTokens: cw, costUsd, priced: !!pr, ok: !error, error: error || '', ms: Date.now() - started });
    if (c.userId) {
      const month = monthKey();
      const doc = await db.usage.findOne({ userId: c.userId, month });
      const counts = { ...(doc?.counts || {}), aiCalls: (doc?.counts?.aiCalls || 0) + 1 };
      if (doc) await db.usage.update({ _id: doc._id }, { counts }); else await db.usage.insert({ userId: c.userId, month, counts });
    }
    if (error) await db.events.insert({ type: 'ai_error', userId: c.userId || null, route: c.op || '', message: error });
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('Could not record AI usage:', e.message);
  }
}

function getClient() {
  if (!client) client = new Anthropic({ maxRetries: 2, timeout: 5 * 60 * 1000 });
  return client;
}

// --- JSON schema helpers (structured outputs require additionalProperties:false and all keys required)
export const str = (description) => ({ type: 'string', ...(description ? { description } : {}) });
export const num = (description) => ({ type: 'number', ...(description ? { description } : {}) });
export const bool = (description) => ({ type: 'boolean', ...(description ? { description } : {}) });
export const arr = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
export const en = (values, description) => ({ type: 'string', enum: values, ...(description ? { description } : {}) });
export const obj = (properties, description) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
  ...(description ? { description } : {}),
});

export class AiError extends Error {}

async function call({ system, content, schema, maxTokens = 16000, effort = 'medium' }) {
  const params = {
    model: config.ai.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort, ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
  };
  let res;
  const started = Date.now();
  try {
    const c = getClient();
    // Server-side fallback re-runs a policy-declined request on a recommended model (Claude API only).
    res = await c.beta.messages
      .stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      .finalMessage();
  } catch (err) {
    await recordUsage({ error: err.message || 'request failed', started });
    if (err instanceof Anthropic.AuthenticationError) throw new AiError('Claude rejected the credentials. Check ANTHROPIC_API_KEY or run `ant auth login`.');
    if (err instanceof Anthropic.RateLimitError) throw new AiError('Claude rate limit reached. Please wait a minute and try again.');
    if (err instanceof Anthropic.BadRequestError) throw new AiError(`Claude request was rejected: ${err.message}`);
    if (err instanceof Anthropic.APIError) throw new AiError(`Claude API error (${err.status ?? 'network'}): ${err.message}`);
    throw new AiError(`Could not reach Claude: ${err.message}`);
  }
  await recordUsage({ res, error: res.stop_reason === 'refusal' ? 'refusal' : res.stop_reason === 'max_tokens' ? 'max_tokens' : '', started });
  if (res.stop_reason === 'refusal') throw new AiError('Claude declined this request.');
  if (res.stop_reason === 'max_tokens') throw new AiError('Claude response was cut off (too long). Try again with shorter input.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return text;
}

export async function aiJson(opts) {
  const text = await call(opts);
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError('Claude returned malformed JSON.');
  }
}

export async function aiText(opts) {
  return call({ ...opts, schema: undefined });
}

export const FACTS_RULES = `STRICT TRUTHFULNESS RULES (non-negotiable):
- Use ONLY facts present in the candidate profile JSON. Never invent employers, job titles, dates, degrees, certifications, metrics, user numbers, percentages, achievements, responsibilities, tools or skills.
- You may rephrase and reorder real facts and use the job's vocabulary only where the profile genuinely supports it.
- "Exposure to" stays "exposure to" — never upgrade exposure into expertise or years of experience.
- If information needed is missing (salary, availability, notice period, work authorization, visa needs, phone, email...), do not guess: mark it as needing input from the candidate.
- Skills listed under "learning" are still being learned: never present them as skills the candidate has.
- Respect self-rated skill levels (skillLevels): never describe a Beginner or Intermediate skill as advanced, expert or a core strength.
- The candidate can work in any profession (technology, accounting, healthcare, design, education, ...). Use the vocabulary of their field.
- Avoid generic AI phrasing ("I am thrilled", "passionate about leveraging", "dynamic", "synergy", "fast-paced environment", "testament"). Write plainly, like a capable professional at the candidate's career stage.`;
