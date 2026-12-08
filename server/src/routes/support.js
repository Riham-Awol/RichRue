// Support requests. Users can optionally grant the support team temporary, read-only access to their
// career data for this request; every access is logged and visible to the user.
import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { owned } from './helpers.js';

const r = Router();
const CATEGORIES = ['account', 'billing', 'bug', 'ai-output', 'data-privacy', 'other'];

export function accessActive(t) {
  return !!(t.access?.expiresAt && new Date(t.access.expiresAt) > new Date() && !t.access.revokedAt);
}

r.get('/', async (req, res) => {
  const tickets = await db.support.find({ userId: req.userId }, { sort: { createdAt: -1 } });
  const logs = await db.audit.find({ targetUserId: req.userId }, { sort: { createdAt: -1 } });
  res.json({ tickets: tickets.map((t) => ({ ...t, accessActive: accessActive(t), accessLog: logs.filter((l) => l.ticketId === t._id).map(({ reason, createdAt, action }) => ({ reason, createdAt, action })) })), categories: CATEGORIES });
});

r.post('/', async (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 160);
  const message = String(req.body?.message || '').trim().slice(0, 5000);
  if (subject.length < 3 || message.length < 10) throw new HttpError(400, 'Add a subject and describe the problem.');
  const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'other';
  const hours = Math.min(168, Math.max(0, Number(req.body?.grantAccessHours) || 0));
  const t = await db.support.insert({
    userId: req.userId, subject, category, status: 'open',
    messages: [{ from: 'user', text: message, at: new Date().toISOString() }],
    access: hours ? { grantedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + hours * 3600 * 1000).toISOString(), revokedAt: null } : null,
  });
  res.status(201).json({ ticket: t });
});

r.post('/:id/reply', async (req, res) => {
  const t = await owned('support', req.params.id, req.userId, 'Request');
  const text = String(req.body?.text || '').trim().slice(0, 5000);
  if (!text) throw new HttpError(400, 'Write a message.');
  const u = await db.support.update({ _id: t._id }, { messages: [...t.messages, { from: 'user', text, at: new Date().toISOString() }], status: t.status === 'closed' ? 'open' : t.status });
  res.json({ ticket: u });
});

/** Grant (hours > 0) or revoke (hours = 0) support access for this request. */
r.post('/:id/access', async (req, res) => {
  const t = await owned('support', req.params.id, req.userId, 'Request');
  const hours = Math.min(168, Math.max(0, Number(req.body?.hours) || 0));
  const access = hours ? { grantedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + hours * 3600 * 1000).toISOString(), revokedAt: null } : { ...(t.access || {}), revokedAt: new Date().toISOString() };
  const u = await db.support.update({ _id: t._id }, { access });
  res.json({ ticket: { ...u, accessActive: accessActive(u) } });
});

export default r;
