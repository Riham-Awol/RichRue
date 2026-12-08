// An account created through public sign-up before the owner existed can become the owner account,
// but only with the one-time setup code, its own session and its current password.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-claim-'));
process.env.AI_DISABLED = 'true';
process.env.NODE_ENV = 'test';

const { initDb, closeDb, db } = await import('../src/db.js');
const { createApp } = await import('../src/index.js');
const { ensureOwnerSetup } = await import('../src/routes/auth.js');
const { resetPlatformCache } = await import('../src/services/platform.js');

let srv; let base;
const jars = {};
async function api(who, method, url, body) {
  const headers = { 'x-requested-with': 'ApplyMate', cookie: jars[who] || '' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie');
  if (sc) jars[who] = sc.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

before(async () => {
  await initDb();
  resetPlatformCache();
  srv = createApp().listen(0);
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv?.closeAllConnections(); srv?.close(); await closeDb(); });

test('a signed-up account becomes the owner only with the setup code and its own password', async () => {
  const token = await ensureOwnerSetup();
  const signup = (who, email) => api(who, 'POST', '/api/auth/register', { fullName: 'Early User', email, password: 'early-password-1', country: 'Ethiopia', location: 'Addis Ababa' });
  assert.equal((await signup('me', 'me@example.com')).status, 201);
  assert.equal((await signup('other', 'other@example.com')).status, 201);

  // not signed in, wrong code, wrong password: refused, nothing changes
  assert.equal((await api('nobody', 'POST', '/api/auth/owner-setup/claim', { token, password: 'early-password-1' })).status, 401);
  assert.equal((await api('me', 'POST', '/api/auth/owner-setup/claim', { token: 'wrong-code-wrong-code-wrong', password: 'early-password-1' })).status, 403);
  assert.equal((await api('me', 'POST', '/api/auth/owner-setup/claim', { token, password: 'not-my-password' })).status, 403);
  assert.equal(await db.users.count({ role: 'owner' }), 0);

  const ok = await api('me', 'POST', '/api/auth/owner-setup/claim', { token, fullName: 'Riham Hassen', password: 'early-password-1', preload: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.user.role, 'owner');
  const me = await api('me', 'GET', '/api/auth/me');
  assert.equal(me.data.user.role, 'owner');
  assert.equal(me.data.profileStatus, 'active');
  const p = await api('me', 'GET', '/api/profile');
  assert.ok(p.data.profile.experience.some((e) => /EthSwitch/.test(e.company)), 'preloaded profile');
  assert.equal(p.data.profile.personal.email, '', 'the sign-in email is not put on applications unless asked');

  // one owner only; the code is used up; the other user is untouched
  assert.equal((await api('other', 'POST', '/api/auth/owner-setup/claim', { token, password: 'early-password-1' })).status, 409);
  assert.equal((await db.users.findOne({ email: 'other@example.com' })).role, 'user');
  const otherProfile = await api('other', 'GET', '/api/profile');
  assert.doesNotMatch(JSON.stringify(otherProfile.data.profile), /EthSwitch|Hilcoe|Riham/);
  assert.equal((await api('x', 'GET', '/api/auth/config')).data.ownerSetupRequired, false);
});
