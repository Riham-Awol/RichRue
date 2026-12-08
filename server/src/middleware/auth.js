import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db.js';
import { als } from '../context.js';
import { HttpError } from './errors.js';

export { HttpError };
export const COOKIE = 'applymate_session';

export function signSession(user) {
  return jwt.sign({ sub: user._id, sv: user.sessionVersion || 0 }, config.jwtSecret, { expiresIn: '7d' });
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd && process.env.INSECURE_COOKIES !== 'true',
    maxAge: 7 * 24 * 3600 * 1000,
    path: '/',
  });
}
export const clearSessionCookie = (res) => res.clearCookie(COOKIE, { path: '/' });

/** Public, non-sensitive view of a user account. */
export function publicUser(u, extra = {}) {
  return {
    id: u._id, email: u.email, name: u.name || '', role: u.role || 'user', plan: u.plan || 'free', status: u.status || 'active',
    emailVerified: !!u.emailVerified, country: u.country || '', location: u.location || '', hasPassword: !!u.passwordHash,
    google: !!u.googleId, createdAt: u.createdAt, ...extra,
  };
}

/** Loads the signed-in user on every request: a suspended account or a revoked session stops working immediately. */
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  let p;
  try {
    p = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Session expired, please sign in again' });
  }
  const user = await db.users.findOne({ _id: p.sub });
  if (!user || (user.sessionVersion || 0) !== (p.sv || 0)) { clearSessionCookie(res); return res.status(401).json({ error: 'Session expired, please sign in again' }); }
  if (user.status === 'suspended') { clearSessionCookie(res); return res.status(403).json({ error: 'This account is suspended. Contact support if you think this is a mistake.', code: 'suspended' }); }
  req.user = user;
  req.userId = user._id;
  if (!user.lastActiveAt || Date.now() - new Date(user.lastActiveAt).getTime() > 5 * 60 * 1000) {
    db.users.update({ _id: user._id }, { lastActiveAt: new Date() }).catch(() => {});
  }
  const { aiAllowedFor } = await import('../services/platform.js');
  const ai = await aiAllowedFor(user);
  const op = `${req.method} ${req.baseUrl}${req.path}`.replace(/[0-9a-f]{24}/g, ':id');
  als.run({ userId: user._id, role: user.role, aiAllowed: ai.allowed, aiReason: ai.reason, op }, () => next());
}

export function requireRole(...roles) {
  return (req, res, next) => (roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'You do not have access to this area.' }));
}

/** AI/job features need a verified email (when verification is enforced) and a confirmed career profile. */
export async function requireReady(req, res, next) {
  const { getPlatform, verificationRequired } = await import('../services/platform.js');
  const platform = await getPlatform();
  if (verificationRequired(platform) && !req.user.emailVerified && !['owner', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Please verify your email address first – check your inbox for the link.', code: 'email_unverified' });
  }
  const profile = await db.profiles.findOne({ userId: req.userId });
  if (!profile || profile.profileStatus !== 'active') {
    return res.status(409).json({ error: 'Finish and confirm your career profile first.', code: 'profile_incomplete' });
  }
  next();
}
