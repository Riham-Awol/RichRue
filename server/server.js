// Vercel entry point (the "api" service in ../vercel.json). Vercel detects Express from this file and runs the
// default-exported app as one function. Locally and on a normal server, `npm start` runs src/index.js instead.
import express from 'express'; // eslint-disable-line no-unused-vars -- Vercel detects the framework from this import
import { createApp } from './src/index.js';
import { initDb } from './src/db.js';
import { ensureOwnerSetup } from './src/routes/auth.js';
import { deploymentProblems } from './src/config.js';

let ready = null; // one database connection per warm instance

/** Refuses requests with a clear message until the host is configured, and connects to the database once. */
async function startupGate(req, res, next) {
  const problems = deploymentProblems();
  if (problems.length) {
    console.error('[applymate] configuration needed:', problems.join(' | '));
    res.set('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'ApplyMate AI is not configured on this host yet.', problems });
  }
  if (!ready) {
    ready = (async () => { await initDb(); await ensureOwnerSetup(); })();
    ready.catch(() => { ready = null; }); // retry on the next request
  }
  try {
    await ready;
  } catch (e) {
    console.error('[applymate] startup failed:', e);
    res.set('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'The server could not connect to its database. If you run this site, check MONGODB_URI (user name and password) and that MongoDB Atlas Network Access allows 0.0.0.0/0. Details are in the Vercel function logs.' });
  }
  next();
}

const app = createApp({ before: startupGate });
export default app;
