// Multi-user platform: registration, conversational onboarding, per-user data isolation, plans/limits,
// admin boundaries, support access grants, suspension, verification, password reset, export and deletion.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-mu-'));
process.env.AI_DISABLED = 'true';
process.env.NODE_ENV = 'test';

const { initDb, closeDb, db } = await import('../src/db.js');
const { createApp } = await import('../src/index.js');
const { ensureOwnerSetup } = await import('../src/routes/auth.js');
const { outbox } = await import('../src/services/mailer.js');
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
const lastLink = (to, kind) => {
  const m = [...outbox].reverse().find((x) => x.to === to && x.text.includes(kind));
  return m && new URL(m.text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');
};

before(async () => {
  await initDb();
  resetPlatformCache();
  srv = createApp().listen(0);
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv?.closeAllConnections(); srv?.close(); await closeDb(); });

const ids = {};
const RIHAM = /Riham|EthSwitch|Hilcoe|Tofi|UniMate|Famour/;

test('a public sign-up before the owner exists is never promoted to owner on restart', async () => {
  await ensureOwnerSetup();
  const r = await api('early', 'POST', '/api/auth/register', { fullName: 'Early Bird', email: 'early@example.com', password: 'early-password-1', country: 'Ghana', location: 'Accra' });
  assert.equal(r.status, 201);
  const again = await ensureOwnerSetup(); // what a server restart does
  assert.ok(again, 'a fresh setup code is issued instead');
  const u = await db.users.findOne({ email: 'early@example.com' });
  assert.equal(u.role, 'user');
  assert.equal(await db.users.count({ role: 'owner' }), 0);
});

test('owner is created only with the one-time setup code; preloaded profile belongs to the owner', async () => {
  const token = await ensureOwnerSetup();
  const r = await api('owner', 'POST', '/api/auth/owner-setup', { token, fullName: 'Riham Hassen', email: 'owner@example.com', password: 'owner-password-123', preload: true });
  assert.equal(r.status, 201);
  ids.owner = r.data.user.id;
  const p = await api('owner', 'GET', '/api/profile');
  assert.equal(p.data.profile.personal.fullName, 'Riham Hassen');
  assert.equal(p.data.profile.profileStatus, 'active');
});

test('registration: required fields, empty profile from the user\'s own details (never the owner\'s)', async () => {
  const bad = await api('a', 'POST', '/api/auth/register', { fullName: 'Amina Otieno', email: 'amina@example.com', password: 'short', country: 'Kenya', location: 'Nairobi' });
  assert.equal(bad.status, 400);
  const noCountry = await api('a', 'POST', '/api/auth/register', { fullName: 'Amina Otieno', email: 'amina@example.com', password: 'amina-password-1', country: 'Atlantis', location: 'Nairobi' });
  assert.equal(noCountry.status, 400);
  const r = await api('a', 'POST', '/api/auth/register', { fullName: 'Amina Otieno', email: 'amina@example.com', password: 'amina-password-1', country: 'Kenya', location: 'Nairobi' });
  assert.equal(r.status, 201);
  ids.a = r.data.user.id;
  assert.notEqual(ids.a, ids.owner);
  const dup = await api('x', 'POST', '/api/auth/register', { fullName: 'Someone', email: 'AMINA@example.com', password: 'another-password', country: 'Kenya', location: 'Nairobi' });
  assert.equal(dup.status, 409);
  const me = await api('a', 'GET', '/api/auth/me');
  assert.equal(me.data.user.role, 'user');
  assert.equal(me.data.profileStatus, 'draft');
  const p = await api('a', 'GET', '/api/profile');
  assert.equal(p.data.profile.personal.fullName, 'Amina Otieno');
  assert.equal(p.data.profile.personal.country, 'Kenya');
  assert.equal(p.data.profile.experience.length, 0);
  assert.doesNotMatch(JSON.stringify(p.data.profile), RIHAM);
  // AI/job features wait for a confirmed profile
  const blocked = await api('a', 'POST', '/api/jobs/extract/text', { text: 'x'.repeat(100) });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'profile_incomplete');
});

test('conversational onboarding: one question at a time, back, skip, no-experience path, CV step, review, confirm', async () => {
  let cur = (await api('a', 'POST', '/api/onboarding/start')).data.onboarding;
  const say = async (qid, value, extra = {}) => {
    assert.equal(cur.question?.id, qid, `expected question ${qid}, got ${cur.question?.id || cur.status}`);
    const r = await api('a', 'POST', '/api/onboarding/answer', { qid, value, ...extra });
    assert.equal(r.status, 200, `${qid}: ${JSON.stringify(r.data)}`);
    cur = r.data.onboarding;
    return r.data;
  };
  const skip = (qid) => say(qid, undefined, { skip: true });

  await say('name', 'Amina Otieno');
  const badEmail = await api('a', 'POST', '/api/onboarding/answer', { qid: 'email', value: 'not-an-email' });
  assert.equal(badEmail.status, 400);
  await say('email', 'amina.work@example.com');
  await skip('phone');
  await say('country', 'Kenya');
  // go back and check the previous answer is pre-filled
  cur = (await api('a', 'POST', '/api/onboarding/back')).data.onboarding;
  assert.equal(cur.question.id, 'country');
  assert.equal(cur.question.value, 'Kenya');
  const stale = await api('a', 'POST', '/api/onboarding/answer', { qid: 'name', value: 'X' });
  assert.equal(stale.status, 409, 'answers to old questions are refused');
  await say('country', 'Kenya');
  await say('city', 'Nairobi');
  await skip('linkedin');
  await skip('portfolio');
  await skip('github');
  // education
  await say('edu_level', "Bachelor's degree");
  await say('edu_field', 'Accounting');
  await say('edu_degree', 'Bachelor of Commerce');
  await say('edu_institution', 'University of Nairobi');
  await say('edu_current', false);
  await say('edu_start', '2019-09');
  await say('edu_end', '2023-07');
  await say('edu_more', false);
  await say('certs', 'ACCA Applied Knowledge – ACCA – 2023');
  // experience – fresh graduate path, still able to add an internship
  assert.ok(cur.question.options.some((o) => o.value === 'graduate'));
  await say('stage', 'graduate');
  assert.match(cur.question.prompt, /graduates/);
  await say('noexp_add', true);
  await say('exp_title', 'Accounts Intern');
  await say('exp_company', 'Mwangi & Co');
  await say('exp_type', 'Internship');
  await say('exp_start', '2023-08');
  await say('exp_current', false);
  await say('exp_end', '2024-01');
  await say('exp_resp', 'prepared monthly bank reconciliations\nposted journal entries in QuickBooks');
  assert.ok(cur.question.suggestions.includes('QuickBooks'), 'tool suggestions come from the answer just given');
  await say('exp_tools', ['QuickBooks', 'Microsoft Excel']);
  await skip('exp_achievements');
  await say('exp_more', false);
  // skills – suggestions for an accountant, not developer skills
  assert.ok(cur.question.suggestions.includes('Bookkeeping'));
  assert.ok(!cur.question.suggestions.includes('React'));
  await say('skills_technical', ['Bookkeeping', 'Financial Reporting', 'IFRS']);
  await say('skills_tools', ['Microsoft Excel']);
  await say('skills_professional', ['Attention to Detail']);
  await say('skills_levels', { Bookkeeping: 'Intermediate', IFRS: 'Beginner' });
  await say('skills_learning', ['Power BI', 'Bookkeeping']);
  await say('proj_any', false);
  // preferences
  assert.ok(cur.question.suggestions.includes('Junior Accountant'));
  await say('pref_roles', ['Junior Accountant', 'Accounts Assistant']);
  await say('pref_modes', ['onsite', 'hybrid']);
  await say('pref_countries', ['Kenya']);
  await say('pref_levels', ['junior']);
  await say('pref_salary', 'KES 60,000 per month');
  await say('pref_currencies', ['KES']);
  await say('pref_start', 'Immediately');
  await say('pref_relocate', 'no');
  await say('pref_visa', 'no');
  assert.equal(cur.question.type, 'cv');
  await skip('cv');
  assert.equal(cur.status, 'review');

  const p = (await api('a', 'GET', '/api/profile')).data.profile;
  assert.equal(p.profileStatus, 'draft', 'not active until confirmed');
  assert.equal(p.education[0].institution, 'University of Nairobi');
  assert.equal(p.experience[0].type, 'Internship');
  assert.deepEqual(p.experience[0].bullets, ['Prepared monthly bank reconciliations.', 'Posted journal entries in QuickBooks.']);
  assert.equal(p.certifications[0].issuer, 'ACCA');
  assert.deepEqual(p.learning, ['Power BI'], 'a skill already held is not also "learning"');
  assert.equal(p.preferences.salaryCurrency, 'KES');
  assert.equal(p.preferences.salaryPeriod, 'month');
  assert.equal(p.preferences.requiresSponsorship, false);
  assert.equal(p.preferences.careerStage, 'graduate');
  assert.ok(Object.values(p.skills).flat().includes('QuickBooks'));

  const summary = (await api('a', 'POST', '/api/onboarding/summary')).data;
  assert.match(summary.summary, /Accounting/);
  assert.doesNotMatch(summary.summary, RIHAM);
  assert.doesNotMatch(summary.summary, /Power BI.*(skills include)/i);
  const notConfirmed = await api('a', 'POST', '/api/onboarding/confirm', { summary: summary.summary });
  assert.equal(notConfirmed.status, 400);
  const ok = await api('a', 'POST', '/api/onboarding/confirm', { summary: summary.summary, confirmed: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.profileStatus, 'active');
  assert.equal(ok.data.onboarding.status, 'complete');
});

const ACCOUNTING_JOB = `Junior Accountant
Savanna Foods Ltd
Location: Nairobi, Kenya (on-site)

About us: Savanna Foods is a food manufacturer.

Responsibilities:
- Prepare bank reconciliations and month-end journals
- Support the preparation of financial statements under IFRS
- Maintain records in QuickBooks

Requirements:
- Bachelor's degree in Accounting or Finance
- Knowledge of IFRS and bookkeeping
- Proficiency in Microsoft Excel
- Experience with SAP is a plus

Salary: KES 55,000 - 70,000 per month
Apply by sending your CV.`;

test('the AI assistant uses only this user\'s profile: analysis, CV, letter, interview prep', async () => {
  const j = await api('a', 'POST', '/api/jobs/extract/text', { text: ACCOUNTING_JOB });
  assert.equal(j.status, 201, JSON.stringify(j.data));
  ids.jobA = j.data.job._id;
  assert.equal(j.data.job.extracted.eligibilityCountry, 'Kenya');
  assert.equal(j.data.job.extracted.acceptsCountry, 'yes');
  const a = (await api('a', 'POST', `/api/jobs/${ids.jobA}/analyze`)).data.job.analysis;
  assert.ok(a.matchingSkills.includes('Bookkeeping'));
  assert.equal(a.location.status, 'eligible');
  const pk = await api('a', 'POST', `/api/jobs/${ids.jobA}/package`);
  assert.equal(pk.status, 201);
  ids.pkgA = pk.data.package._id;
  ids.cvA = pk.data.cvDoc._id;
  ids.appA = pk.data.applicationId;
  const all = JSON.stringify([pk.data.cvDoc, pk.data.clDoc, pk.data.package]);
  assert.doesNotMatch(all, RIHAM, 'nothing from the owner\'s profile');
  assert.doesNotMatch(all, /\bReact\b|Playwright|Postman/);
  assert.match(pk.data.clDoc.content, /Amina Otieno/);
  const skills = pk.data.cvDoc.content.skills.flatMap((g) => g.items);
  assert.ok(!skills.includes('SAP'), 'missing skill is never claimed');
  assert.ok(!skills.includes('Power BI'), 'skills being learned are not claimed');

  const prep = await api('a', 'POST', `/api/jobs/${ids.jobA}/interview-prep`);
  assert.equal(prep.status, 201);
  assert.ok(prep.data.prep.questions.length >= 6);
  assert.ok(prep.data.prep.questions.some((q) => /SAP/.test(q.question) && q.category === 'Gaps & growth'));
  assert.doesNotMatch(JSON.stringify(prep.data.prep), RIHAM);
  const got = await api('a', 'GET', `/api/jobs/${ids.jobA}/interview-prep`);
  assert.equal(got.data.prep._id, prep.data.prep._id);
  const upd = await api('a', 'PUT', `/api/applications/${ids.appA}`, { interviewAt: new Date(Date.now() + 3 * 864e5).toISOString() });
  assert.equal(upd.status, 200);
  const dash = (await api('a', 'GET', '/api/dashboard')).data;
  assert.equal(dash.upcomingInterviews.length, 1);
  assert.equal(dash.upcomingInterviews[0].hasPrep, true);
  assert.equal(dash.recentCvs.length, 1);
  assert.equal(dash.recentCvs[0].content, undefined, 'dashboard lists documents without their content');
});

test('tenant isolation: no user (including the owner) can read or change another user\'s records', async () => {
  const r = await api('b', 'POST', '/api/auth/register', { fullName: 'Brian Mensah', email: 'brian@example.com', password: 'brian-password-1', country: 'Ghana', location: 'Accra' });
  ids.b = r.data.user.id;
  for (const who of ['owner', 'b']) {
    assert.equal((await api(who, 'GET', `/api/documents/${ids.cvA}`)).status, 404, `${who}: document`);
    assert.equal((await api(who, 'GET', `/api/documents/${ids.cvA}/download?format=pdf`)).status, 404);
    assert.equal((await api(who, 'PUT', `/api/documents/${ids.cvA}`, { content: 'hacked' })).status, 404);
    assert.equal((await api(who, 'DELETE', `/api/applications/${ids.appA}`)).status, 404);
    assert.equal((await api(who, 'PUT', `/api/applications/${ids.appA}`, { notes: 'x' })).status, 404);
    const apps = (await api(who, 'GET', '/api/applications')).data.applications;
    assert.ok(!apps.some((x) => x._id === ids.appA));
    const docs = (await api(who, 'GET', '/api/documents')).data.documents;
    assert.ok(!docs.some((x) => x._id === ids.cvA));
  }
  // owner has an active profile, so the job routes themselves are reachable – but not A's records
  assert.equal((await api('owner', 'GET', `/api/jobs/${ids.jobA}`)).status, 404);
  assert.equal((await api('owner', 'POST', `/api/jobs/${ids.jobA}/package`)).status, 404);
  assert.equal((await api('owner', 'GET', `/api/jobs/${ids.jobA}/interview-prep`)).status, 404);
  assert.equal((await api('owner', 'GET', `/api/packages/${ids.pkgA}`)).status, 404);
  assert.ok(!(await api('owner', 'GET', '/api/jobs')).data.jobs.some((x) => x._id === ids.jobA));
  // B's own profile is empty and B's name only
  const pb = (await api('b', 'GET', '/api/profile')).data.profile;
  assert.equal(pb.personal.fullName, 'Brian Mensah');
  assert.doesNotMatch(JSON.stringify(pb), /Amina|Riham/);
  const still = (await api('a', 'GET', `/api/documents/${ids.cvA}`)).data.document;
  assert.notEqual(still.content, 'hacked');
});

test('admin: metadata only; private data only with the user\'s time-limited grant, a reason, and a visible log', async () => {
  assert.equal((await api('b', 'GET', '/api/admin/overview')).status, 403, 'regular users cannot open admin');
  const ov = await api('owner', 'GET', '/api/admin/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.data.users.total >= 3);
  const users = (await api('owner', 'GET', '/api/admin/users')).data.users;
  const ua = users.find((u) => u.id === ids.a);
  assert.ok(ua && ua.usage.analyses >= 1);
  assert.equal(ua.passwordHash, undefined);
  assert.doesNotMatch(JSON.stringify(users), /bank reconciliations|University of Nairobi/);

  const t = (await api('a', 'POST', '/api/support', { subject: 'CV looks wrong', message: 'My internship dates look wrong in the CV.', category: 'ai-output' })).data.ticket;
  const denied = await api('owner', 'POST', `/api/admin/support/${t._id}/user-data`, { reason: 'Checking the CV dates issue' });
  assert.equal(denied.status, 403, 'no grant → no access');
  await api('a', 'POST', `/api/support/${t._id}/access`, { hours: 24 });
  assert.equal((await api('owner', 'POST', `/api/admin/support/${t._id}/user-data`, { reason: 'x' })).status, 400, 'a reason is required');
  const view = await api('owner', 'POST', `/api/admin/support/${t._id}/user-data`, { reason: 'Checking the CV dates issue' });
  assert.equal(view.status, 200);
  assert.equal(view.data.profile.personal.fullName, 'Amina Otieno');
  const mine = (await api('a', 'GET', '/api/support')).data.tickets[0];
  assert.equal(mine.accessLog[0].reason, 'Checking the CV dates issue', 'the user sees who looked and why');
  await api('a', 'POST', `/api/support/${t._id}/access`, { hours: 0 });
  assert.equal((await api('owner', 'POST', `/api/admin/support/${t._id}/user-data`, { reason: 'Checking the CV dates issue again' })).status, 403, 'revoked');
  // another user cannot touch A's ticket
  assert.equal((await api('b', 'POST', `/api/support/${t._id}/access`, { hours: 24 })).status, 404);
});

test('plans: limits are enforced per user; paid plans stay unavailable until payments are configured', async () => {
  const s = (await api('owner', 'GET', '/api/admin/settings')).data;
  const plans = structuredClone(s.plans);
  plans.free.limits.interviewPreps = 1;
  plans.pro.available = true;
  const put = await api('owner', 'PUT', '/api/admin/plans', { plans });
  assert.equal(put.data.plans.pro.available, false, 'cannot sell Pro without a payment provider');
  const again = await api('a', 'POST', `/api/jobs/${ids.jobA}/interview-prep`);
  assert.equal(again.status, 429);
  assert.equal(again.data.code, 'plan_limit');
  // the owner is not limited
  const ownerJob = await api('owner', 'POST', '/api/jobs/extract/text', { text: ACCOUNTING_JOB });
  assert.equal((await api('owner', 'POST', `/api/jobs/${ownerJob.data.job._id}/interview-prep`)).status, 201);
  const events = (await api('owner', 'GET', '/api/admin/events')).data.events;
  assert.ok(events.some((e) => e.type === 'limit' && e.user === ids.a.slice(-6)), 'limit hits appear in the admin error log');
  const acct = (await api('a', 'GET', '/api/account')).data;
  assert.equal(acct.usage.interviewPreps, 1);
  assert.equal(acct.paymentsConfigured, false);
});

test('suspension signs the user out everywhere; reactivated users sign in again', async () => {
  await api('owner', 'PATCH', `/api/admin/users/${ids.b}`, { status: 'suspended' });
  assert.equal((await api('b', 'GET', '/api/auth/me')).status, 401);
  assert.equal((await api('b', 'POST', '/api/auth/login', { email: 'brian@example.com', password: 'brian-password-1' })).status, 403);
  assert.equal((await api('owner', 'PATCH', `/api/admin/users/${ids.owner}`, { status: 'suspended' })).status, 400, 'owner cannot be suspended');
  await api('owner', 'PATCH', `/api/admin/users/${ids.b}`, { status: 'active' });
  assert.equal((await api('b', 'POST', '/api/auth/login', { email: 'brian@example.com', password: 'brian-password-1' })).status, 200);
});

test('email verification (when enforced) and password reset with single-use links', async () => {
  await api('owner', 'PUT', '/api/admin/settings', { requireEmailVerification: true });
  const c = await api('c', 'POST', '/api/auth/register', { fullName: 'Chen Li', email: 'chen@example.com', password: 'chen-password-1', country: 'Singapore', location: 'Singapore' });
  assert.equal(c.status, 201);
  const blocked = await api('c', 'GET', '/api/discover');
  assert.equal(blocked.data.code, 'email_unverified');
  const token = lastLink('chen@example.com', 'verify-email');
  assert.ok(token);
  assert.equal((await api('c', 'POST', '/api/auth/verify-email', { token })).status, 200);
  assert.equal((await api('c', 'POST', '/api/auth/verify-email', { token })).status, 400, 'single use');
  assert.equal((await api('c', 'GET', '/api/discover')).data.code, 'profile_incomplete', 'next gate: the profile');
  await api('owner', 'PUT', '/api/admin/settings', { requireEmailVerification: null });

  const unknown = await api('x', 'POST', '/api/auth/forgot-password', { email: 'nobody@example.com' });
  assert.equal(unknown.status, 200, 'same answer for unknown emails');
  await api('x', 'POST', '/api/auth/forgot-password', { email: 'amina@example.com' });
  const reset = lastLink('amina@example.com', 'reset-password');
  assert.equal((await api('x', 'POST', '/api/auth/reset-password', { token: reset, password: 'amina-new-password-2' })).status, 200);
  assert.equal((await api('a', 'GET', '/api/auth/me')).status, 401, 'old sessions end after a reset');
  assert.equal((await api('a', 'POST', '/api/auth/login', { email: 'amina@example.com', password: 'amina-password-1' })).status, 401);
  assert.equal((await api('a', 'POST', '/api/auth/login', { email: 'amina@example.com', password: 'amina-new-password-2' })).status, 200);
});

test('data export contains only the user\'s own data; account deletion removes everything', async () => {
  const ex = (await api('a', 'GET', '/api/account/export')).data;
  assert.equal(ex.account.email, 'amina@example.com');
  assert.equal(ex.account.passwordHash, undefined);
  assert.equal(ex.profiles.length, 1);
  assert.ok(ex.jobs.length >= 1 && ex.jobs.every((j) => j.userId === ids.a));
  assert.ok(ex.supportAccessLog.length >= 1);
  assert.doesNotMatch(JSON.stringify(ex), /Riham|Brian/);
  assert.equal((await api('a', 'DELETE', '/api/account', { password: 'wrong-password-x' })).status, 400);
  assert.equal((await api('a', 'DELETE', '/api/account', { password: 'amina-new-password-2' })).status, 200);
  assert.equal((await api('a', 'GET', '/api/auth/me')).status, 401);
  for (const c of ['profiles', 'jobs', 'packages', 'documents', 'applications', 'interviewPreps', 'usage', 'support', 'aiUsage']) {
    assert.equal((await db[c].find({ userId: ids.a })).length, 0, `${c} removed`);
  }
  assert.equal(await db.users.findOne({ _id: ids.a }), null);
  assert.equal((await api('owner', 'DELETE', '/api/account', { password: 'owner-password-123' })).status, 400, 'owner account is protected');
});
