// Vercel serverless entry point: every /api/* request is handled by the same Express app as `npm start`.
// The React app is served separately as static files from client/dist (see vercel.json).
import { createApp } from '../server/src/index.js';
import { initDb } from '../server/src/db.js';
import { ensureOwnerSetup } from '../server/src/routes/auth.js';
import { deploymentProblems } from '../server/src/config.js';

const app = createApp();
let ready = null; // one database connection per warm instance

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  const problems = deploymentProblems();
  if (problems.length) {
    console.error('[applymate] configuration needed:', problems.join(' | '));
    return sendJson(res, 503, { error: 'ApplyMate AI is not configured on this host yet.', problems });
  }
  if (!ready) {
    ready = (async () => { await initDb(); await ensureOwnerSetup(); })();
    ready.catch(() => { ready = null; }); // retry on the next request
  }
  try {
    await ready;
  } catch (e) {
    console.error('[applymate] startup failed:', e);
    return sendJson(res, 503, { error: 'The server could not connect to its database. Try again shortly.' });
  }
  return app(req, res);
}
