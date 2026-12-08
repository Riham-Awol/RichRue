import { Router } from 'express';
import { db, dbMode } from '../db.js';
import { config } from '../config.js';
import { aiStatus } from '../services/ai.js';
import { SOURCE_LIST } from '../services/discovery.js';
import { HttpError } from '../middleware/auth.js';

const r = Router();

async function getSettings(userId) {
  let s = await db.settings.findOne({ userId });
  if (!s) s = await db.settings.insert({ userId, discovery: { sources: [], watchlist: { greenhouse: [], lever: [] }, maxAgeDays: 45 } });
  return s;
}

r.get('/', async (req, res) => {
  const s = await getSettings(req.userId);
  const privileged = ['owner', 'admin'].includes(req.user.role);
  res.json({
    settings: { discovery: s.discovery },
    sources: SOURCE_LIST,
    // infrastructure details are only shown to the platform owner/admins
    system: privileged ? { ai: aiStatus(), automation: { headless: config.automation.headless }, database: dbMode() } : { ai: { enabled: aiStatus().enabled } },
  });
});

r.put('/', async (req, res) => {
  const s = await getSettings(req.userId);
  const d = req.body?.discovery;
  if (!d) throw new HttpError(400, 'Nothing to update');
  const clean = (a) => [...new Set((a || []).map((x) => String(x).trim().toLowerCase()).filter((x) => /^[a-z0-9][a-z0-9-]{0,60}$/.test(x)))];
  const discovery = {
    sources: (d.sources || []).filter((x) => SOURCE_LIST.some((sl) => sl.id === x)),
    watchlist: { greenhouse: clean(d.watchlist?.greenhouse), lever: clean(d.watchlist?.lever) },
    maxAgeDays: Math.min(90, Math.max(7, Number(d.maxAgeDays) || 45)),
  };
  const updated = await db.settings.update({ _id: s._id }, { discovery });
  res.json({ settings: { discovery: updated.discovery } });
});

export default r;
