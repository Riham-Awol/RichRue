// Serverless (Vercel) entry point (server/server.js, the "api" service) and host-specific behaviour.
// Each scenario runs in a child process because the host is detected when the config module loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HANDLER = path.join(ROOT, 'server', 'server.js');

/** Runs `body` as an ES module with the default-exported Express app imported as `handler`; returns its JSON output. */
function run(env, body) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-vercel-'));
  const script = `
    import http from 'node:http';
    import handler from ${JSON.stringify(HANDLER)};
    const srv = http.createServer(handler).listen(0);
    const base = 'http://127.0.0.1:' + srv.address().port;
    const get = async (p) => { const r = await fetch(base + p); return { status: r.status, data: await r.json().catch(() => ({})) }; };
    const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'ApplyMate' }, body: JSON.stringify(b) }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
    const out = {};
    try { ${body} } finally { srv.close(); }
    console.log('RESULT' + JSON.stringify(out));
    process.exit(0);
  `;
  const clean = { ...process.env };
  for (const k of ['VERCEL', 'MONGODB_URI', 'JWT_SECRET', 'OWNER_SETUP_TOKEN', 'NODE_TEST_CONTEXT']) delete clean[k];
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...clean, DATA_DIR: dataDir, AI_DISABLED: 'true', NODE_TEST_CONTEXT: '1', ...env }, encoding: 'utf8', timeout: 60000,
  });
  const line = (r.stdout || '').split('\n').find((l) => l.startsWith('RESULT'));
  assert.ok(line, `no result. stderr: ${r.stderr}`);
  return JSON.parse(line.slice(6));
}

test('on Vercel without a database or secret, every API call explains what to configure (503)', () => {
  const out = run({ VERCEL: '1' }, `
    out.health = await get('/api/health');
    out.me = await get('/api/auth/me');
  `);
  assert.equal(out.health.status, 503);
  assert.match(out.health.data.problems.join(' '), /MONGODB_URI/);
  assert.match(out.health.data.problems.join(' '), /JWT_SECRET/);
  assert.equal(out.me.status, 503);
});

test('on Vercel with an unreachable database the handler answers 503 instead of crashing', () => {
  const out = run({ VERCEL: '1', JWT_SECRET: 'x'.repeat(40), MONGODB_URI: 'mongodb://127.0.0.1:1/applymate?serverSelectionTimeoutMS=300' }, `
    out.first = await get('/api/health');
  `);
  assert.equal(out.first.status, 503);
  assert.match(out.first.data.error, /database/);
});

test('the serverless handler runs the same API: capabilities, owner setup with a configured code', () => {
  // No VERCEL flag: the embedded database is allowed, so the whole handler path can run here.
  const token = 'T'.repeat(30);
  const out = run({ OWNER_SETUP_TOKEN: token }, `
    out.health = await get('/api/health');
    out.config = await get('/api/auth/config');
    out.badSetup = await post('/api/auth/owner-setup', { token: 'wrong', fullName: 'Owner', email: 'o@example.com', password: 'owner-password-123', preload: false });
    out.setup = await post('/api/auth/owner-setup', { token: ${JSON.stringify(token)}, fullName: 'Owner', email: 'o@example.com', password: 'owner-password-123', preload: false });
  `);
  assert.equal(out.health.status, 200);
  assert.equal(out.config.data.automation, true);
  assert.equal(out.config.data.uploadLimitMb, 10);
  assert.equal(out.badSetup.status, 403);
  assert.equal(out.setup.status, 201);
});

test('serverless mode: no automation, 4 MB uploads, owner setup only with OWNER_SETUP_TOKEN', () => {
  const script = (extraEnv) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-vercel-'));
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
      const { config } = await import(${JSON.stringify(path.join(ROOT, 'server/src/config.js'))});
      const { initDb } = await import(${JSON.stringify(path.join(ROOT, 'server/src/db.js'))});
      const { UPLOAD_LIMIT_MB } = await import(${JSON.stringify(path.join(ROOT, 'server/src/routes/helpers.js'))});
      const { ensureOwnerSetup } = await import(${JSON.stringify(path.join(ROOT, 'server/src/routes/auth.js'))});
      await initDb();
      const token = await ensureOwnerSetup();
      console.log('RESULT' + JSON.stringify({ serverless: config.serverless, isProd: config.isProd, automation: config.automation.available, upload: UPLOAD_LIMIT_MB, token }));
      process.exit(0);
    `], { env: { ...process.env, VERCEL: '1', DATA_DIR: dataDir, AI_DISABLED: 'true', ...extraEnv }, encoding: 'utf8', timeout: 30000 });
    const line = (r.stdout || '').split('\n').find((l) => l.startsWith('RESULT'));
    assert.ok(line, r.stderr);
    return JSON.parse(line.slice(6));
  };
  const without = script({ OWNER_SETUP_TOKEN: '' });
  assert.deepEqual({ ...without, token: undefined }, { serverless: true, isProd: true, automation: false, upload: 4, token: undefined });
  assert.equal(without.token, null, 'no random code is generated on serverless');
  const withCode = script({ OWNER_SETUP_TOKEN: 'C'.repeat(30) });
  assert.equal(withCode.token, 'C'.repeat(30));
});
