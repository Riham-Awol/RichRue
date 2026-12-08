import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import { config } from '../config.js';
import { UPLOAD_LIMIT_MB } from './helpers.js';
import { signSession, setSessionCookie, clearSessionCookie, requireAuth, publicUser, HttpError } from '../middleware/auth.js';
import { emptyProfile, ownerProfile } from '../seed/profile.js';
import { getPlatform, updatePlatform, verificationRequired, planFor } from '../services/platform.js';
import { sendMail, appUrl, mailConfigured } from '../services/mailer.js';
import { findCountry } from '../services/geo.js';

const r = Router();
// Rate limits apply everywhere except inside the automated test runner (many sign-ups from one address).
const skip = () => !!process.env.NODE_TEST_CONTEXT;
const limiter = rateLimit({ skip, windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const strictLimiter = rateLimit({ skip, windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Try again later.' } });
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '') && String(e).length <= 254;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const normEmail = (e) => String(e || '').toLowerCase().trim();
const PASSWORD_MIN = 10;
function checkPassword(pw) {
  if (!pw || String(pw).length < PASSWORD_MIN) throw new HttpError(400, `Use a password of at least ${PASSWORD_MIN} characters.`);
  if (String(pw).length > 200) throw new HttpError(400, 'That password is too long.');
}

// ---------------------------------------------------------------- one-time tokens (verify / reset)
async function issueToken(userId, type, ttlMs) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.tokens.remove({ userId, type }, true);
  await db.tokens.insert({ userId, type, hash: sha(token), expiresAt: new Date(Date.now() + ttlMs), usedAt: null });
  return token;
}
async function useToken(token, type) {
  const t = await db.tokens.findOne({ hash: sha(token || ''), type });
  if (!t || t.usedAt || new Date(t.expiresAt) < new Date()) throw new HttpError(400, 'This link is invalid or has expired. Request a new one.');
  await db.tokens.update({ _id: t._id }, { usedAt: new Date() });
  return t;
}

export async function sendVerification(req, user) {
  const token = await issueToken(user._id, 'verify', 48 * 3600 * 1000);
  const link = `${appUrl(req)}/verify-email?token=${token}`;
  await sendMail({ to: user.email, subject: 'Confirm your ApplyMate AI email address', text: `Hi ${user.name || ''},\n\nPlease confirm your email address by opening this link (valid for 48 hours):\n\n${link}\n\nIf you did not create an ApplyMate AI account, you can ignore this message.` });
}

// ---------------------------------------------------------------- public config
r.get('/config', async (req, res) => {
  const p = await getPlatform();
  const ownerExists = !!(await db.users.findOne({ role: 'owner' }));
  res.json({
    registrationOpen: !!p.registrationOpen,
    google: googleConfigured(),
    emailDelivery: mailConfigured(),
    verificationRequired: verificationRequired(p),
    ownerSetupRequired: !ownerExists,
    announcement: p.announcement || '',
    // public plan information for the landing page (paid plans are listed only once they can actually be bought)
    plans: Object.entries(p.plans).map(([id, x]) => ({ id, name: x.name, description: x.description, priceMonthly: x.priceMonthly, available: !!x.available, limits: x.limits, features: x.features })),
    paymentsConfigured: !!p.payments?.configured,
    automation: config.automation.available,
    uploadLimitMb: UPLOAD_LIMIT_MB,
  });
});

// ---------------------------------------------------------------- registration
r.post('/register', strictLimiter, async (req, res) => {
  const p = await getPlatform();
  if (!p.registrationOpen) throw new HttpError(403, 'New registrations are currently closed.');
  const { fullName, email, password, country, location } = req.body || {};
  const name = String(fullName || '').trim().slice(0, 120);
  if (name.length < 2) throw new HttpError(400, 'Enter your full name.');
  const lower = normEmail(email);
  if (!emailOk(lower)) throw new HttpError(400, 'Enter a valid email address.');
  checkPassword(password);
  const c = findCountry(country);
  if (!c) throw new HttpError(400, 'Choose your country from the list.');
  const loc = String(location || '').trim().slice(0, 120);
  if (!loc) throw new HttpError(400, 'Enter your current city or location.');
  if (await db.users.findOne({ email: lower })) throw new HttpError(409, 'An account with this email already exists. Sign in or reset your password.');
  const user = await db.users.insert({
    email: lower, passwordHash: await bcrypt.hash(String(password), 12), name, country: c.name, location: loc,
    role: 'user', plan: 'free', status: 'active', emailVerified: false, sessionVersion: 0, lastActiveAt: new Date(),
  });
  await db.profiles.insert({ userId: user._id, ...emptyProfile({ name, email: lower, country: c.name, location: loc.includes(c.name) ? loc : `${loc}, ${c.name}` }) });
  await sendVerification(req, user).catch((e) => console.error('verification email failed:', e.message));
  setSessionCookie(res, signSession(user));
  res.status(201).json({ user: publicUser(user) });
});

// ---------------------------------------------------------------- sign in / out
r.post('/login', limiter, async (req, res) => {
  const { email, password } = req.body || {};
  const user = await db.users.findOne({ email: normEmail(email) });
  const ok = user?.passwordHash && (await bcrypt.compare(String(password || ''), user.passwordHash));
  if (!ok) throw new HttpError(401, user && !user.passwordHash ? 'This account uses Google sign-in. Continue with Google, or reset your password to add one.' : 'Incorrect email or password.');
  if (user.status === 'suspended') throw new HttpError(403, 'This account is suspended. Contact support if you think this is a mistake.');
  await db.users.update({ _id: user._id }, { lastLoginAt: new Date(), lastActiveAt: new Date() });
  setSessionCookie(res, signSession(user));
  res.json({ user: publicUser(user) });
});

r.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

r.post('/logout-all', requireAuth, async (req, res) => {
  await db.users.update({ _id: req.userId }, { sessionVersion: (req.user.sessionVersion || 0) + 1 });
  clearSessionCookie(res);
  res.json({ ok: true });
});

r.get('/me', requireAuth, async (req, res) => {
  const profile = await db.profiles.findOne({ userId: req.userId });
  const platform = await getPlatform();
  const plan = await planFor(req.user);
  res.json({
    user: publicUser(req.user),
    profileStatus: profile?.profileStatus || 'draft',
    onboardingStatus: profile?.onboarding?.status || 'not_started',
    verificationRequired: verificationRequired(platform) && !['owner', 'admin'].includes(req.user.role),
    plan: { id: plan.id, name: plan.name },
    announcement: platform.announcement || '',
  });
});

// ---------------------------------------------------------------- email verification
r.post('/verify-email', limiter, async (req, res) => {
  const t = await useToken(req.body?.token, 'verify');
  const user = await db.users.update({ _id: t.userId }, { emailVerified: true, emailVerifiedAt: new Date() });
  res.json({ ok: true, email: user?.email });
});

r.post('/resend-verification', requireAuth, async (req, res) => {
  if (req.user.emailVerified) return res.json({ ok: true, alreadyVerified: true });
  const last = await db.tokens.findOne({ userId: req.userId, type: 'verify' });
  if (last && Date.now() - new Date(last.createdAt).getTime() < 60 * 1000) throw new HttpError(429, 'Please wait a minute before requesting another email.');
  await sendVerification(req, req.user);
  res.json({ ok: true, delivered: mailConfigured() });
});

// ---------------------------------------------------------------- password reset
r.post('/forgot-password', strictLimiter, async (req, res) => {
  const user = await db.users.findOne({ email: normEmail(req.body?.email) });
  if (user && user.status !== 'suspended') {
    const token = await issueToken(user._id, 'reset', 60 * 60 * 1000);
    const link = `${appUrl(req)}/reset-password?token=${token}`;
    await sendMail({ to: user.email, subject: 'Reset your ApplyMate AI password', text: `Hi ${user.name || ''},\n\nSomeone (hopefully you) asked to reset your ApplyMate AI password. Open this link within 1 hour to choose a new one:\n\n${link}\n\nIf you did not ask for this, ignore this message – your password stays the same.` }).catch((e) => console.error('reset email failed:', e.message));
  }
  // Same answer whether or not the account exists (no account enumeration).
  res.json({ ok: true });
});

r.post('/reset-password', limiter, async (req, res) => {
  checkPassword(req.body?.password);
  const t = await useToken(req.body?.token, 'reset');
  const user = await db.users.findOne({ _id: t.userId });
  if (!user) throw new HttpError(400, 'This link is invalid or has expired.');
  // New password, all existing sessions signed out, inbox ownership proven.
  await db.users.update({ _id: user._id }, { passwordHash: await bcrypt.hash(String(req.body.password), 12), sessionVersion: (user.sessionVersion || 0) + 1, emailVerified: true });
  res.json({ ok: true });
});

r.post('/password', requireAuth, limiter, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (req.user.passwordHash && !(await bcrypt.compare(String(currentPassword || ''), req.user.passwordHash))) throw new HttpError(400, 'Current password is incorrect.');
  checkPassword(newPassword);
  const updated = await db.users.update({ _id: req.userId }, { passwordHash: await bcrypt.hash(String(newPassword), 12), sessionVersion: (req.user.sessionVersion || 0) + 1 });
  setSessionCookie(res, signSession(updated)); // keep this device signed in, sign out all others
  res.json({ ok: true });
});

// ---------------------------------------------------------------- owner setup (one-time token printed in the server log)
export async function ensureOwnerSetup() {
  if (await db.users.findOne({ role: 'owner' })) return null;
  // Upgrade path from the single-user version only: accounts created before roles existed have no `role`.
  // Accounts registered through the public sign-up always have role 'user' and are never promoted here.
  const all = await db.users.find({}, { sort: { createdAt: 1 } });
  const legacy = all.length && all.every((u) => !u.role) ? all[0] : null;
  if (legacy) {
    await db.users.update({ _id: legacy._id }, { role: 'owner', plan: 'owner', status: 'active', emailVerified: true, name: legacy.name || 'Owner', sessionVersion: legacy.sessionVersion || 0 });
    const prof = await db.profiles.findOne({ userId: legacy._id });
    if (prof && !prof.profileStatus) await db.profiles.update({ _id: prof._id }, { profileStatus: 'active', onboarding: { status: 'complete', qid: null, ctx: {}, history: [] }, skillLevels: prof.skillLevels || {}, learning: prof.learning || [] });
    for (const u of all) {
      if (u._id !== legacy._id) await db.users.update({ _id: u._id }, { role: 'user', plan: 'free', status: 'active', emailVerified: true, sessionVersion: 0 });
    }
    return null;
  }
  const fixed = process.env.OWNER_SETUP_TOKEN && process.env.OWNER_SETUP_TOKEN.length >= 24 ? process.env.OWNER_SETUP_TOKEN : '';
  // Serverless instances start often and cannot show a log link reliably: there the code must be configured.
  if (!fixed && config.serverless) return null;
  const token = fixed || crypto.randomBytes(24).toString('base64url');
  await updatePlatform({ ownerSetup: { hash: sha(token), createdAt: new Date() } });
  return token;
}

/** Throws unless `token` is the current one-time owner setup code. */
function checkSetupCode(p, token) {
  const expected = p.ownerSetup?.hash;
  const given = sha(token || '');
  if (!expected && config.serverless) throw new HttpError(503, 'Owner setup is not configured. Set OWNER_SETUP_TOKEN in the hosting environment, redeploy, then open /setup-owner?token=<that value>.');
  if (!expected || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) throw new HttpError(403, 'The setup code is not valid. Use the link printed in the server log, or the exact OWNER_SETUP_TOKEN value set on your host.');
}

r.post('/owner-setup', strictLimiter, async (req, res) => {
  const p = await getPlatform();
  if (await db.users.findOne({ role: 'owner' })) throw new HttpError(409, 'The owner account already exists.');
  const { token, fullName, email, password, preload, useEmailInProfile } = req.body || {};
  checkSetupCode(p, token);
  const lower = normEmail(email);
  if (!emailOk(lower)) throw new HttpError(400, 'Enter a valid email address.');
  checkPassword(password);
  if (await db.users.findOne({ email: lower })) throw new HttpError(409, 'An account with this email already exists.');
  const usePreload = preload !== false;
  const name = String(fullName || '').trim() || (usePreload ? 'Riham Hassen' : '');
  if (!name) throw new HttpError(400, 'Enter your full name.');
  const seed = usePreload ? ownerProfile() : emptyProfile({ name, email: lower });
  if (usePreload && useEmailInProfile) seed.personal.email = lower;
  const user = await db.users.insert({
    email: lower, passwordHash: await bcrypt.hash(String(password), 12), name, country: seed.personal.country || '', location: seed.personal.location || '',
    role: 'owner', plan: 'owner', status: 'active', emailVerified: true, sessionVersion: 0, lastActiveAt: new Date(),
  });
  await db.profiles.insert({ userId: user._id, ...seed });
  await updatePlatform({ ownerSetup: null });
  setSessionCookie(res, signSession(user));
  res.status(201).json({ user: publicUser(user) });
});

// Someone who signed up before creating the owner account can make that account the owner account instead.
// It needs the same one-time setup code, a signed-in session and the account's current password.
r.post('/owner-setup/claim', strictLimiter, requireAuth, async (req, res) => {
  const p = await getPlatform();
  if (await db.users.findOne({ role: 'owner' })) throw new HttpError(409, 'The owner account already exists.');
  const { token, fullName, password, preload, useEmailInProfile } = req.body || {};
  checkSetupCode(p, token);
  const user = req.user;
  if (!user.passwordHash) throw new HttpError(400, 'This account signs in with Google and has no password. Create a separate owner account instead.');
  if (!(await bcrypt.compare(String(password || ''), user.passwordHash))) throw new HttpError(403, 'Your current password is not correct.');
  const usePreload = preload !== false;
  const name = String(fullName || '').trim().slice(0, 120) || user.name;
  const changes = { name, role: 'owner', plan: 'owner', status: 'active', emailVerified: true };
  if (usePreload) {
    // The preloaded profile replaces the answers given so far (the person chose this on the setup page).
    const seed = ownerProfile();
    if (useEmailInProfile) seed.personal.email = user.email;
    await db.profiles.remove({ userId: user._id }, true);
    await db.profiles.insert({ userId: user._id, ...seed });
    Object.assign(changes, { country: seed.personal.country || user.country || '', location: seed.personal.location || user.location || '' });
  }
  await db.users.update({ _id: user._id }, changes);
  await updatePlatform({ ownerSetup: null });
  res.json({ user: publicUser({ ...user, ...changes }) });
});

// ---------------------------------------------------------------- Google sign-in (OpenID Connect, enabled only when configured)
export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
const GOOGLE_AUTH = () => process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = () => process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const stateCookie = { httpOnly: true, sameSite: 'lax', secure: config.isProd && process.env.INSECURE_COOKIES !== 'true', maxAge: 10 * 60 * 1000, path: '/api/auth/google' };

r.get('/google/start', (req, res) => {
  if (!googleConfigured()) return res.status(404).json({ error: 'Google sign-in is not configured on this server.' });
  const state = crypto.randomBytes(16).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  res.cookie('g_oauth', JSON.stringify({ state, verifier }), stateCookie);
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${appUrl(req)}/api/auth/google/callback`, response_type: 'code',
    scope: 'openid email profile', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  res.redirect(`${GOOGLE_AUTH()}?${q}`);
});

r.get('/google/callback', async (req, res) => {
  // Only short error codes go in the URL (the login page maps them to fixed messages).
  const fail = (code) => res.redirect(`/login?error=${code}`);
  if (!googleConfigured()) return fail('google_unavailable');
  let saved = {};
  try { saved = JSON.parse(req.cookies?.g_oauth || '{}'); } catch { /* ignore */ }
  res.clearCookie('g_oauth', { path: '/api/auth/google' });
  if (!req.query.code || !saved.state || req.query.state !== saved.state) return fail('google_failed');
  let claims;
  try {
    const tr = await fetch(GOOGLE_TOKEN(), {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: `${appUrl(req)}/api/auth/google/callback`, grant_type: 'authorization_code', code_verifier: saved.verifier }),
    });
    const tok = await tr.json();
    if (!tr.ok || !tok.id_token) throw new Error(tok.error_description || tok.error || 'no id_token');
    // The ID token comes straight from Google's token endpoint over TLS, so its claims can be read directly (OIDC Core 3.1.3.7).
    claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString('utf8'));
  } catch (e) {
    console.error('Google token exchange failed:', e.message);
    return fail('google_failed');
  }
  const issuers = process.env.GOOGLE_ISSUER ? [process.env.GOOGLE_ISSUER] : ['accounts.google.com', 'https://accounts.google.com'];
  const issOk = issuers.includes(claims.iss);
  if (!issOk || claims.aud !== process.env.GOOGLE_CLIENT_ID || !claims.sub || (claims.exp && claims.exp * 1000 < Date.now())) return fail('google_failed');
  if (!claims.email || claims.email_verified !== true) return fail('google_unverified');
  const email = normEmail(claims.email);
  let user = await db.users.findOne({ googleId: claims.sub }) || await db.users.findOne({ email });
  if (user) {
    if (user.status === 'suspended') return fail('suspended');
    // Linking by email is safe here: Google has verified that this person controls the address.
    user = await db.users.update({ _id: user._id }, { googleId: claims.sub, emailVerified: true, lastLoginAt: new Date(), lastActiveAt: new Date() });
  } else {
    const p = await getPlatform();
    if (!p.registrationOpen) return fail('registration_closed');
    user = await db.users.insert({ email, passwordHash: null, googleId: claims.sub, name: String(claims.name || '').slice(0, 120), country: '', location: '', role: 'user', plan: 'free', status: 'active', emailVerified: true, sessionVersion: 0, lastActiveAt: new Date() });
    await db.profiles.insert({ userId: user._id, ...emptyProfile({ name: user.name, email }) });
  }
  setSessionCookie(res, signSession(user));
  res.redirect('/');
});

export default r;
