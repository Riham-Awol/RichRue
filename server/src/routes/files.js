import { Router } from 'express';
import fs from 'node:fs';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';

const r = Router();
r.get('/:id', async (req, res) => {
  const f = await db.files.findOne({ _id: req.params.id, userId: req.userId });
  if (!f || !fs.existsSync(f.path)) throw new HttpError(404, 'File not found');
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.name)}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(f.path).pipe(res);
});
export default r;
