import { Router } from 'express';
import { db } from '../db.js';
import { openFile } from '../services/storage.js';
import { HttpError } from '../middleware/auth.js';

const r = Router();
r.get('/:id', async (req, res) => {
  const f = await db.files.findOne({ _id: req.params.id, userId: req.userId });
  const stream = f && await openFile(f);
  if (!stream) throw new HttpError(404, 'File not found');
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.name)}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  stream.on('error', () => res.destroy());
  stream.pipe(res);
});
export default r;
