// Uploaded files (CVs, job screenshots, project images).
// With MongoDB they are stored in the database itself (GridFS), which serverless hosting needs because its disk
// is temporary. With the embedded database they are written under server/data/uploads/<userId>/.
// Every file record carries its owner's userId; routes only look files up by { _id, userId }.
import fs from 'node:fs';
import path from 'node:path';
import { GridFSBucket } from 'mongodb';
import { UPLOAD_DIR } from '../config.js';
import { db, newId, mongoDb } from '../db.js';

const BUCKET = 'uploads';
const bucket = () => new GridFSBucket(mongoDb(), { bucketName: BUCKET });
const inDb = (f) => f.storage === 'gridfs';

/** Stores a file for a user and returns its id. */
export async function saveFile(userId, kind, { name, mime, buffer }) {
  const id = newId();
  const ext = path.extname(String(name || '')).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const record = { _id: id, userId, name: String(name || 'file').slice(0, 200), mime: mime || 'application/octet-stream', kind, size: buffer.length };
  if (mongoDb()) {
    await new Promise((resolve, reject) => {
      const up = bucket().openUploadStreamWithId(id, `${id}${ext}`, { metadata: { userId, kind } });
      up.once('error', reject).once('finish', resolve);
      up.end(buffer);
    });
    await db.files.insert({ ...record, storage: 'gridfs' });
  } else {
    const dir = path.join(UPLOAD_DIR, userId, kind);
    fs.mkdirSync(dir, { recursive: true });
    const fp = path.join(dir, `${id}${ext}`);
    fs.writeFileSync(fp, buffer);
    await db.files.insert({ ...record, storage: 'disk', path: fp });
  }
  return id;
}

/** A readable stream of the file's bytes, or null when it no longer exists. */
export async function openFile(f) {
  if (inDb(f)) {
    if (!mongoDb()) return null;
    const found = await mongoDb().collection(`${BUCKET}.files`).findOne({ _id: f._id }, { projection: { _id: 1 } });
    return found ? bucket().openDownloadStream(f._id) : null;
  }
  return f.path && fs.existsSync(f.path) ? fs.createReadStream(f.path) : null;
}

/** The whole file as a Buffer (or null). */
export async function readFile(f) {
  const stream = await openFile(f);
  if (!stream) return null;
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

/** Deletes one file and its record. */
export async function deleteFile(f) {
  if (inDb(f)) {
    if (mongoDb()) await bucket().delete(f._id).catch(() => {});
  } else if (f.path) {
    fs.rmSync(f.path, { force: true });
  }
  await db.files.remove({ _id: f._id, userId: f.userId });
}

/** Deletes every stored file of a user (records are removed with the user's other collections). */
export async function deleteUserFiles(userId) {
  if (mongoDb()) {
    const ids = await mongoDb().collection(`${BUCKET}.files`).find({ 'metadata.userId': userId }, { projection: { _id: 1 } }).toArray();
    for (const { _id } of ids) await bucket().delete(_id).catch(() => {});
  }
  fs.rmSync(path.join(UPLOAD_DIR, userId), { recursive: true, force: true });
}
