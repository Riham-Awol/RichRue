// Storage layer: MongoDB when MONGODB_URI is set, otherwise an embedded
// MongoDB-compatible file database (NeDB) stored in server/data/.
import path from 'node:path';
import crypto from 'node:crypto';
import Datastore from '@seald-io/nedb';
import { MongoClient } from 'mongodb';
import { config, DATA_DIR } from './config.js';

// Every user-owned collection stores `userId`; routes always filter by it.
export const USER_COLLECTIONS = ['profiles', 'jobs', 'packages', 'documents', 'applications', 'answers', 'settings', 'files', 'interviewPreps', 'usage', 'support', 'tokens', 'discoveryCache'];
const COLLECTIONS = ['users', ...USER_COLLECTIONS, 'platform', 'aiUsage', 'events', 'audit'];
const stores = {};
const closers = [];
let mode = 'embedded';
let mongo = null; // the MongoDB database handle (GridFS file storage), when MONGODB_URI is used

export const newId = () => crypto.randomBytes(12).toString('hex');

function wrapNedb(ds) {
  return {
    async find(q = {}, { sort, limit } = {}) {
      let cur = ds.findAsync(q);
      if (sort) cur = cur.sort(sort);
      if (limit) cur = cur.limit(limit);
      return cur;
    },
    findOne: (q) => ds.findOneAsync(q),
    count: (q = {}) => ds.countAsync(q),
    async insert(doc) {
      const d = { _id: newId(), createdAt: new Date(), updatedAt: new Date(), ...doc };
      return ds.insertAsync(d);
    },
    async update(q, patch) {
      await ds.updateAsync(q, { $set: { ...patch, updatedAt: new Date() } }, { multi: false });
      return ds.findOneAsync(q);
    },
    async replace(q, doc) {
      await ds.updateAsync(q, { ...doc, updatedAt: new Date() }, {});
      return ds.findOneAsync(q);
    },
    remove: (q, multi = false) => ds.removeAsync(q, { multi }),
  };
}

function wrapMongo(col) {
  return {
    async find(q = {}, { sort, limit } = {}) {
      let cur = col.find(q);
      if (sort) cur = cur.sort(sort);
      if (limit) cur = cur.limit(limit);
      return cur.toArray();
    },
    findOne: (q) => col.findOne(q),
    count: (q = {}) => col.countDocuments(q),
    async insert(doc) {
      const d = { _id: newId(), createdAt: new Date(), updatedAt: new Date(), ...doc };
      await col.insertOne(d);
      return d;
    },
    async update(q, patch) {
      await col.updateOne(q, { $set: { ...patch, updatedAt: new Date() } });
      return col.findOne(q);
    },
    async replace(q, doc) {
      const { _id, ...rest } = doc;
      await col.replaceOne(q, { ...rest, updatedAt: new Date() });
      return col.findOne(q);
    },
    async remove(q, multi = false) {
      const r = multi ? await col.deleteMany(q) : await col.deleteOne(q);
      return r.deletedCount;
    },
  };
}

export async function initDb() {
  if (config.mongoUri) {
    const client = new MongoClient(config.mongoUri);
    await client.connect();
    closers.push(() => client.close());
    const db = client.db();
    mongo = db;
    for (const c of COLLECTIONS) stores[c] = wrapMongo(db.collection(c));
    await db.collection('users').createIndex({ email: 1 }, { unique: true });
    for (const c of USER_COLLECTIONS) await db.collection(c).createIndex({ userId: 1 });
    await db.collection('aiUsage').createIndex({ month: 1 });
    mode = 'mongodb';
  } else {
    for (const c of COLLECTIONS) {
      const ds = new Datastore({ filename: path.join(DATA_DIR, `${c}.db`), autoload: true });
      if (c === 'users') ds.ensureIndex({ fieldName: 'email', unique: true, sparse: true });
      else if (USER_COLLECTIONS.includes(c)) ds.ensureIndex({ fieldName: 'userId' });
      ds.setAutocompactionInterval(10 * 60 * 1000);
      closers.push(() => ds.stopAutocompaction());
      stores[c] = wrapNedb(ds);
    }
    mode = 'embedded';
  }
  return mode;
}

export const db = new Proxy({}, { get: (_, name) => stores[name] });
export const dbMode = () => mode;
export const mongoDb = () => mongo;

export async function closeDb() {
  mongo = null;
  for (const c of closers.splice(0)) await c();
}
