// The signed-in user's own account: data export and permanent deletion.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, USER_COLLECTIONS } from '../db.js';
import { config } from '../config.js';
import { HttpError, clearSessionCookie, publicUser } from '../middleware/auth.js';
import { planFor, usageFor, METRICS, getPlatform } from '../services/platform.js';
import { closeUserSessions } from '../services/automation.js';
import { readFile, deleteUserFiles } from '../services/storage.js';

const r = Router();
const strip = ({ passwordHash, sessionVersion, googleId, ...u }) => u;

r.get('/', async (req, res) => {
  const plan = await planFor(req.user);
  const usage = await usageFor(req.userId);
  const platform = await getPlatform();
  res.json({
    user: publicUser(req.user),
    plan, usage, metrics: METRICS,
    plans: Object.entries(platform.plans).map(([id, p]) => ({ id, ...p })),
    paymentsConfigured: !!platform.payments?.configured,
  });
});

r.put('/', async (req, res) => {
  const patch = {};
  if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) patch.name = req.body.name.trim().slice(0, 120);
  const u = await db.users.update({ _id: req.userId }, patch);
  res.json({ user: publicUser(u) });
});

/** Everything stored about the user, including uploaded files (base64). */
r.get('/export', async (req, res) => {
  const out = { exportedAt: new Date().toISOString(), account: strip(req.user) };
  for (const c of USER_COLLECTIONS) {
    if (c === 'tokens' || c === 'discoveryCache') continue;
    out[c] = await db[c].find({ userId: req.userId });
  }
  // File contents are embedded up to a total size the host can return in one response (Vercel: 4.5 MB);
  // larger files are listed with their download address instead.
  const budget = config.serverless ? 3 * 1024 * 1024 : 200 * 1024 * 1024;
  let used = 0;
  const files = [];
  for (const f of out.files) {
    const { path: p, ...rest } = f;
    let data = null;
    if (!f.size || used + f.size <= budget) {
      try { const buf = await readFile(f); if (buf && used + buf.length <= budget) { data = buf.toString('base64'); used += buf.length; } } catch { /* skip */ }
    }
    files.push({ ...rest, base64: data, ...(data ? {} : { download: `/api/files/${f._id}` }) });
  }
  out.files = files;
  out.supportAccessLog = await db.audit.find({ targetUserId: req.userId });
  res.setHeader('Content-Disposition', `attachment; filename="applymate-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(out);
});

export async function deleteUserData(userId) {
  await closeUserSessions(userId).catch(() => {});
  for (const c of USER_COLLECTIONS) await db[c].remove({ userId }, true);
  await db.aiUsage.remove({ userId }, true); // usage rows are personal data too
  await deleteUserFiles(userId);
  await db.users.remove({ _id: userId });
}

/** Permanent deletion. Password accounts must re-enter the password; Google accounts type DELETE. */
r.delete('/', async (req, res) => {
  const { password, confirm } = req.body || {};
  if (req.user.role === 'owner') throw new HttpError(400, 'The owner account cannot be deleted from here.');
  if (req.user.passwordHash) {
    if (!(await bcrypt.compare(String(password || ''), req.user.passwordHash))) throw new HttpError(400, 'Password is incorrect.');
  } else if (confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.');
  await deleteUserData(req.userId);
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default r;
