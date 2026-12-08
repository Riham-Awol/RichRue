import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');
dotenv.config({ path: path.join(SERVER_ROOT, '.env'), quiet: true });
// Serverless hosting (Vercel): read-only file system except /tmp, short-lived instances, no browser.
export const SERVERLESS = !!process.env.VERCEL;
export const DATA_DIR = path.resolve(process.env.DATA_DIR || (SERVERLESS ? '/tmp/applymate' : path.join(SERVER_ROOT, 'data')));
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// JWT secret: from env, otherwise generated once and persisted (never hardcoded).
// Serverless instances do not share a disk, so there it must come from JWT_SECRET (see deploymentProblems).
function loadSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
  if (SERVERLESS) return crypto.randomBytes(48).toString('hex'); // unusable across instances; requests are refused until JWT_SECRET is set
  const file = path.join(DATA_DIR, '.jwt-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

export const config = {
  port: Number(process.env.PORT || 4000),
  isProd: process.env.NODE_ENV === 'production' || SERVERLESS,
  serverless: SERVERLESS,
  jwtSecret: loadSecret(),
  mongoUri: process.env.MONGODB_URI || '',
  ai: {
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
    // The SDK reads ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / `ant auth login` profile itself.
    disabled: bool(process.env.AI_DISABLED, false),
  },
  automation: {
    // Headed by default when a display is available, so you can solve CAPTCHAs / log in yourself.
    headless: process.env.AUTOMATION_HEADLESS !== undefined
      ? bool(process.env.AUTOMATION_HEADLESS, true)
      : process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY,
    chromiumPath: process.env.CHROMIUM_PATH || '',
    // Form filling keeps a live browser between requests, which serverless hosting cannot do.
    available: !SERVERLESS && !bool(process.env.AUTOMATION_DISABLED, false),
  },
};

/** Settings a deployment cannot work without. Requests are answered with 503 and these messages until fixed. */
export function deploymentProblems() {
  const out = [];
  if (SERVERLESS) {
    if (!process.env.MONGODB_URI) out.push('MONGODB_URI is not set. Serverless hosting has no persistent disk, so a MongoDB database (for example MongoDB Atlas) is required.');
    if (!(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32)) out.push('JWT_SECRET is not set (use a random string of at least 32 characters).');
  }
  return out;
}
