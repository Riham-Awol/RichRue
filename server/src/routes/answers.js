import { Router } from 'express';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { owned } from './helpers.js';

const r = Router();
r.get('/', async (req, res) => res.json({ answers: await db.answers.find({ userId: req.userId }, { sort: { updatedAt: -1 } }) }));
r.post('/', async (req, res) => {
  const { question, answer } = req.body || {};
  if (!question || !answer) throw new HttpError(400, 'Question and answer are required.');
  res.status(201).json({ answer: await db.answers.insert({ userId: req.userId, question, answer, kind: 'custom', jobId: null }) });
});
r.put('/:id', async (req, res) => {
  const a = await owned('answers', req.params.id, req.userId, 'Answer');
  res.json({ answer: await db.answers.update({ _id: a._id }, { question: req.body?.question ?? a.question, answer: req.body?.answer ?? a.answer }) });
});
r.delete('/:id', async (req, res) => {
  const a = await owned('answers', req.params.id, req.userId, 'Answer');
  await db.answers.remove({ _id: a._id });
  res.json({ ok: true });
});
export default r;
