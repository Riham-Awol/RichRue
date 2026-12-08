// End-to-end API test: runs the real Express app against a temporary data directory.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-test-'));
process.env.ALLOW_PRIVATE_URLS = 'true';
process.env.AI_DISABLED = 'true'; // deterministic: exercise the rules/template engine
process.env.AUTOMATION_HEADLESS = 'true';
if (!process.env.CHROMIUM_PATH && fs.existsSync('/opt/pw-browsers/chromium')) process.env.CHROMIUM_PATH = '/opt/pw-browsers/chromium';

const { initDb, closeDb } = await import('../src/db.js');
const { createApp } = await import('../src/index.js');
const { startFixtureServer } = await import('./fixtures/server.js');

let srv; let base; let fixture; let cookie = '';

async function api(method, url, body, { raw = false, form = null } = {}) {
  const headers = { 'x-requested-with': 'ApplyMate', cookie };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  await initDb();
  const app = createApp();
  srv = app.listen(0);
  base = `http://127.0.0.1:${srv.address().port}`;
  fixture = await startFixtureServer();
});
after(async () => {
  srv?.closeAllConnections(); srv?.close();
  fixture?.server.closeAllConnections(); fixture?.server.close();
  await closeDb();
});

let jobId; let pkgId; let appId;

test('owner setup: one-time code from the server log, CSRF guard', async () => {
  const { ensureOwnerSetup } = await import('../src/routes/auth.js');
  const token = await ensureOwnerSetup();
  assert.ok(token && token.length >= 24);
  assert.equal((await api('GET', '/api/auth/config')).data.ownerSetupRequired, true);
  const r0 = await fetch(`${base}/api/auth/owner-setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r0.status, 403, 'mutating request without custom header is rejected');
  const bad = await api('POST', '/api/auth/owner-setup', { token: 'wrong-code-wrong-code-wrong', fullName: 'Riham Hassen', email: 'riham@example.com', password: 'correct-horse-battery' });
  assert.equal(bad.status, 403, 'a wrong setup code is refused');
  const r = await api('POST', '/api/auth/owner-setup', { token, fullName: 'Riham Hassen', email: 'riham@example.com', password: 'correct-horse-battery', preload: true, useEmailInProfile: true });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const again = await api('POST', '/api/auth/owner-setup', { token, fullName: 'X', email: 'x@example.com', password: 'another-password-1' });
  assert.equal(again.status, 409, 'the setup code works only once');
  const me = await api('GET', '/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.role, 'owner');
  assert.equal(me.data.profileStatus, 'active');
});

test('profile is preloaded with verified facts only', async () => {
  const { data } = await api('GET', '/api/profile');
  const p = data.profile;
  assert.equal(p.personal.fullName, 'Riham Hassen');
  assert.equal(p.personal.github, 'https://github.com/Riham-Awol');
  assert.equal(p.personal.phone, '');
  assert.equal(p.personal.linkedin, '');
  assert.equal(p.experience.length, 2);
  assert.equal(p.projects.length, 5);
  assert.ok(data.completeness.missing.some((m) => m.key === 'phone'));
});

test('job input: pasted text → structured job', async () => {
  const text = fs.readFileSync(path.join(here, 'fixtures/job1.txt'), 'utf8');
  const { status, data } = await api('POST', '/api/jobs/extract/text', { text });
  assert.equal(status, 201);
  assert.equal(data.job.extracted.company, 'Acme Payments');
  assert.equal(data.job.extracted.salary.currency, 'USD');
  assert.equal(data.job.extracted.acceptsCountry, 'yes');
  assert.equal(data.job.extracted.eligibilityCountry, 'Ethiopia');
  jobId = data.job._id;
});

test('job input: URL with JSON-LD; blocked URL explains alternatives', async () => {
  const { status, data } = await api('POST', '/api/jobs/extract/url', { url: `${fixture.url}/job` });
  assert.equal(status, 201);
  assert.equal(data.job.extracted.title, 'Junior Full Stack Engineer');
  assert.equal(data.job.extracted.workplaceType, 'remote');
  assert.match(data.job.extracted.applicationUrl, /\/apply$/);
  const blocked = await api('POST', '/api/jobs/extract/url', { url: `${fixture.url}/blocked` });
  assert.equal(blocked.status, 422);
  assert.match(blocked.data.error, /screenshot|paste/i);
  // use the URL-based job (has an application form) for the rest
  jobId = data.job._id;
});

test('analysis: score, recommendation, essential vs preferred', async () => {
  const { data } = await api('POST', `/api/jobs/${jobId}/analyze`);
  const a = data.job.analysis;
  assert.ok(a.score > 0 && a.score <= 100);
  assert.ok(['Strong Match', 'Good Match', 'Possible Match', 'Low Match'].includes(a.recommendation));
  assert.ok(a.matchingSkills.includes('React'));
  assert.ok(Array.isArray(a.missingPreferred));
  assert.equal(a.location.status, 'eligible');
});

test('package: CV, cover letter, answers, messages; nothing fabricated', async () => {
  const { status, data } = await api('POST', `/api/jobs/${jobId}/package`);
  assert.equal(status, 201);
  pkgId = data.package._id;
  appId = data.applicationId;
  const cv = data.cvDoc.content;
  const allowed = new Set(['HTML', 'CSS', 'JavaScript', 'React', 'Ant Design', 'Tailwind CSS', 'Node.js', 'REST APIs', 'MySQL', 'MongoDB', 'Firebase / Firestore', 'Flutter', 'Capacitor', 'Manual Testing', 'Functional Testing', 'API Testing', 'Regression Testing', 'Test Case Development', 'Defect Reporting', 'Postman', 'Playwright', 'Performance Testing', 'OWASP Security Testing', 'UI/UX Design', 'Agile', 'Git', 'GitHub']);
  for (const g of cv.skills) for (const s of g.items) assert.ok(allowed.has(s), `CV must not claim ${s}`);
  assert.ok(!cv.skills.flatMap((g) => g.items).includes('TypeScript'));
  assert.match(data.clDoc.content, /Acme Payments/);
  const salary = data.package.answers.find((a) => a.kind === 'salary');
  assert.equal(salary.status, 'needs_input', 'unknown salary is asked, not invented');
  assert.ok(data.package.messages.linkedin.length <= 300);
});

test('answers: complete missing info and approve into library', async () => {
  const { data } = await api('GET', `/api/packages/${pkgId}`);
  const salary = data.package.answers.find((a) => a.kind === 'salary');
  const c = await api('POST', `/api/packages/${pkgId}/answers/${salary.id}/complete`, { input: 'USD 1,500 per month, negotiable', saveToProfile: 'salaryExpectation' });
  assert.equal(c.data.package.answers.find((a) => a.id === salary.id).answer, 'USD 1,500 per month, negotiable');
  await api('POST', `/api/packages/${pkgId}/answers/${salary.id}/approve`, {});
  const lib = await api('GET', '/api/answers');
  assert.equal(lib.data.answers.length, 1);
  const prof = await api('GET', '/api/profile');
  assert.equal(prof.data.profile.preferences.salaryExpectation, 'USD 1,500 per month, negotiable');
  const custom = await api('POST', `/api/packages/${pkgId}/answers`, { question: 'Do you require visa sponsorship?' });
  assert.equal(custom.status, 201);
});

test('documents: PDF and DOCX exports, editing, versions', async () => {
  const { data } = await api('GET', `/api/packages/${pkgId}`);
  const pdf = await api('GET', `/api/documents/${data.cvDoc._id}/download?format=pdf`, undefined, { raw: true });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  const docx = await api('GET', `/api/documents/${data.clDoc._id}/download?format=docx`, undefined, { raw: true });
  assert.equal(Buffer.from(await docx.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  const edited = await api('PUT', `/api/documents/${data.clDoc._id}`, { content: 'Dear team,\n\nEdited letter.' });
  assert.equal(edited.data.document.content, 'Dear team,\n\nEdited letter.');
  const regen = await api('POST', `/api/packages/${pkgId}/regenerate`, { part: 'cv' });
  assert.equal(regen.data.cvDoc.version, 2);
  const base = await api('POST', '/api/documents', { type: 'cv', name: 'General CV' });
  assert.equal(base.status, 201);
});

test('applications: tracking, status history, reminders, stats', async () => {
  const list = await api('GET', '/api/applications');
  assert.equal(list.data.applications[0].status, 'Ready to Apply');
  const m = await api('POST', '/api/applications', { company: 'Local Co', position: 'QA Engineer', status: 'Applied' });
  await api('PUT', `/api/applications/${m.data.application._id}`, { status: 'Interview' });
  await api('POST', `/api/applications/${m.data.application._id}/reminders`, { date: '2027-01-05', text: 'Send thank-you email' });
  const stats = await api('GET', '/api/applications/stats');
  assert.equal(stats.data.total, 2);
  assert.equal(stats.data.submitted, 1);
  assert.equal(stats.data.interviews, 1);
  assert.equal(stats.data.successRate, 100);
  const rem = await api('GET', '/api/applications/reminders');
  assert.equal(rem.data.reminders.length, 1);
});

test('CV upload: conflicts and new info need approval', async () => {
  const cvText = 'Riham Hassen\nriham.other@example.com | +251 911 000 000 | linkedin.com/in/riham-test\nSkills: React, Node.js, Docker, Python\nLanguages: English, Amharic, Arabic\nCertification: Postman API Fundamentals Student Expert\n'.padEnd(200, ' ');
  const form = new FormData();
  form.append('file', new Blob([cvText], { type: 'text/plain' }), 'cv.txt');
  const { status, data } = await api('POST', '/api/profile/cv', undefined, { form });
  assert.equal(status, 200);
  const emailConflict = data.changes.find((c) => c.section === 'personal' && c.field === 'email');
  assert.equal(emailConflict.type, 'conflict');
  const docker = data.changes.find((c) => c.label === 'Skill: Docker');
  assert.ok(docker);
  const prof0 = await api('GET', '/api/profile');
  assert.equal(prof0.data.profile.personal.email, 'riham@example.com', 'nothing changes before approval');
  const res = await api('POST', '/api/profile/changes/resolve', { decisions: [{ id: emailConflict.id, accept: false }, { id: docker.id, accept: true }] });
  assert.equal(res.data.profile.personal.email, 'riham@example.com');
  assert.ok(Object.values(res.data.profile.skills).flat().includes('Docker'));
});

test('browser automation: scan → fill → preview → submit only with confirmation', { timeout: 120000 }, async () => {
  const start = await api('POST', '/api/automation/start', { applicationId: appId });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const f = start.data.fields;
  const byLabel = (rx) => f.find((x) => rx.test(x.label));
  assert.equal(byLabel(/first name/i).proposed, 'Riham');
  assert.equal(byLabel(/last name/i).proposed, 'Hassen');
  assert.equal(byLabel(/email/i).proposed, 'riham@example.com');
  assert.equal(byLabel(/resume/i).proposed, 'cv_pdf');
  assert.equal(byLabel(/gender/i).proposed, 'Decline to self identify');
  assert.equal(byLabel(/sponsorship/i).status, 'needs_input', 'unknown sponsorship is not guessed');
  const consent = byLabel(/privacy/i);
  assert.equal(consent.consent, true);
  const values = Object.fromEntries(f.filter((x) => x.proposed).map((x) => [x.fid, x.proposed]));
  values[byLabel(/why do you want/i).fid] = 'I like building payment products.';
  values[byLabel(/sponsorship/i).fid] = 'No';
  values[consent.fid] = true;
  const sid = start.data.sessionId;
  const filled = await api('POST', `/api/automation/${sid}/fill`, { values });
  assert.equal(filled.data.status, 'filled');
  assert.ok(filled.data.results.every((r) => r.ok), JSON.stringify(filled.data.results));
  assert.ok(filled.data.preview.find((p) => /first name/i.test(p.label)).value === 'Riham');
  const noConfirm = await api('POST', `/api/automation/${sid}/submit`, {});
  assert.equal(noConfirm.status, 400, 'submit without confirmation is refused');
  assert.equal(fixture.submissions.length, 0);
  const sub = await api('POST', `/api/automation/${sid}/submit`, { confirm: true });
  assert.equal(sub.data.status, 'submitted', JSON.stringify(sub.data.errors));
  assert.equal(fixture.submissions.length, 1);
  assert.match(fixture.submissions[0], /Riham/);
  assert.match(fixture.submissions[0], /%PDF/);
  const app = (await api('GET', '/api/applications')).data.applications.find((a) => a._id === appId);
  assert.equal(app.status, 'Applied');
  assert.equal(app.submission.mode, 'automatic');
});

test('screenshot input: OCR extracts the job', { timeout: 180000 }, async () => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 900, height: 1400 } });
  const text = fs.readFileSync(path.join(here, 'fixtures/job1.txt'), 'utf8');
  await page.setContent(`<pre style="font: 20px Arial; white-space: pre-wrap; padding: 20px">${text}</pre>`);
  const png = await page.screenshot({ fullPage: true });
  await browser.close();
  const form = new FormData();
  form.append('images', new Blob([png], { type: 'image/png' }), 'job.png');
  const { status, data } = await api('POST', '/api/jobs/extract/screenshots', undefined, { form });
  assert.equal(status, 201, JSON.stringify(data));
  assert.match(data.job.extracted.title, /Junior Full Stack Engineer/);
  assert.ok(data.job.extracted.requiredSkills.includes('React'));
  assert.equal(data.job.extractionMethod, 'ocr');
  // the stored screenshot is served back to its owner, byte for byte
  const fileId = data.job.screenshots[0].fileId;
  const res = await api('GET', `/api/files/${fileId}`, undefined, { raw: true });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(png));
  const missing = await api('GET', '/api/files/doesnotexist');
  assert.equal(missing.status, 404);
});
