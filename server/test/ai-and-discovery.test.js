// Exercises the Claude code path against a local mock of the Messages API (streaming SSE),
// plus job discovery (with cached source responses) and CAPTCHA detection.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'applymate-ai-test-'));
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.ALLOW_PRIVATE_URLS = 'true';
process.env.AUTOMATION_HEADLESS = 'true';
if (!process.env.CHROMIUM_PATH && fs.existsSync('/opt/pw-browsers/chromium')) process.env.CHROMIUM_PATH = '/opt/pw-browsers/chromium';

const requests = [];
let respond = () => ({});
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body);
    requests.push({ url: req.url, headers: req.headers, body: json });
    const text = JSON.stringify(respond(json));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: json.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } });
    ev('message_stop', {});
    res.end();
  });
});

before(async () => {
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
});
after(() => { mock.closeAllConnections(); mock.close(); });

test('AI extraction sends a well-formed structured-output request and merges the result', async () => {
  const { extractJob } = await import('../src/services/jobExtract.js');
  respond = () => ({
    title: 'QA Automation Engineer', company: 'Globex', companyDescription: 'Payments platform.', location: 'Remote', workplaceType: 'remote', remoteScope: 'Worldwide',
    locationRestrictions: [], acceptsEthiopia: 'yes', workAuthorization: '', visaSponsorship: 'unknown', employmentType: 'Full-time', seniority: 'Junior',
    experienceYearsMin: 1, experienceRequirement: '1+ years', salary: { text: '$2,000/month', min: 2000, max: null, currency: 'USD', period: 'month' },
    responsibilities: ['Automate tests'], requiredSkills: ['Playwright', 'API testing'], preferredSkills: ['Docker'], essentialRequirements: ['1+ years QA'],
    preferredQualifications: ['Docker'], educationRequirement: '', benefits: [], applicationInstructions: '', applicationUrl: '', applicationEmail: '',
    applicationQuestions: [], deadline: '', postedDate: '', platform: 'other', language: 'en',
  });
  const { job, method } = await extractJob({ text: 'QA Automation Engineer at Globex. Remote worldwide. Playwright, API testing, Postman. 1+ years experience. Docker nice to have. Salary $2,000/month.' });
  assert.equal(method, 'ai');
  assert.equal(job.company, 'Globex');
  assert.ok(job.requiredSkills.includes('API Testing'), 'skills are canonicalised');
  assert.ok(job.requiredSkills.includes('Postman'), 'rule-detected skills are kept');
  const req = requests.at(-1);
  assert.match(req.url, /^\/v1\/messages/);
  assert.equal(req.body.model, 'claude-opus-5-5');
  assert.equal(req.body.stream, true);
  assert.equal(req.body.fallbacks, 'default');
  assert.match(req.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(req.body.output_config.format.type, 'json_schema');
  assert.equal(req.body.output_config.format.schema.additionalProperties, false);
  assert.equal(req.body.thinking, undefined);
});

test('AI CV output is fact-checked: invented skills and numbers are dropped', async () => {
  const { aiCv } = await import('../src/services/generator.js');
  const { ownerProfile } = await import('../src/seed/profile.js');
  const profile = ownerProfile();
  const ethswitch = profile.experience[0];
  const uni = profile.projects[0];
  respond = () => ({
    headline: 'Computer Science Graduate | QA Engineer | Playwright · Postman',
    summary: 'Computer Science graduate with QA exposure at EthSwitch.',
    skillOrder: [{ category: 'Quality Assurance', items: ['Playwright', 'Postman', 'Selenium'] }],
    experience: [{ id: ethswitch.id, bullets: ['Automated 95% of regression tests with Selenium.', 'Exposure to API testing with Postman and test automation with Playwright.'] }],
    projects: [{ id: uni.id, bullets: ['Served 10,000 students daily.', 'Built with Flutter and Firebase, with QR attendance and timetables.'] }],
  });
  const cv = await aiCv(profile, { title: 'QA Engineer', requiredSkills: ['Playwright', 'Postman'], preferredSkills: [] }, { matchingSkills: ['Playwright', 'Postman'] });
  const qa = cv.skills.find((g) => g.category === 'Quality Assurance');
  assert.ok(!qa.items.includes('Selenium'), 'skill not in profile is removed');
  const exp = cv.experience.find((e) => e.id === ethswitch.id);
  assert.deepEqual(exp.bullets, ['Exposure to API testing with Postman and test automation with Playwright.']);
  const proj = cv.projects.find((p) => p.id === uni.id);
  assert.ok(!proj.bullets.some((b) => /10,000/.test(b)), 'fabricated metric removed');
});

test('screenshots go to Claude vision as base64 images', async () => {
  const { readScreenshots } = await import('../src/services/ocr.js');
  respond = () => ({ transcribedText: 'Frontend Developer at Initech. React, Tailwind CSS. Remote (Africa).', job: { ...Object.fromEntries(Object.entries((requests[0].body.output_config.format.schema.properties)).map(([k]) => [k, ''])), title: 'Frontend Developer', company: 'Initech', locationRestrictions: [], responsibilities: [], requiredSkills: ['React'], preferredSkills: [], essentialRequirements: [], preferredQualifications: [], benefits: [], applicationQuestions: [], salary: { text: '', min: null, max: null, currency: '', period: '' }, experienceYearsMin: null, workplaceType: 'remote', acceptsEthiopia: 'likely', visaSponsorship: 'unknown', seniority: '', platform: 'other' } });
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const r = await readScreenshots([{ buffer: png, mime: 'image/png' }]);
  assert.equal(r.method, 'ai-vision');
  assert.equal(r.aiJob.company, 'Initech');
  const content = requests.at(-1).body.messages[0].content;
  assert.equal(content[0].type, 'image');
  assert.equal(content[0].source.type, 'base64');
});

test('discovery: hides stale listings; eligibility, relevance and ranking follow each user\'s own profile', async () => {
  const d = await import('../src/services/discovery.js');
  const { ownerProfile, emptyProfile } = await import('../src/seed/profile.js');
  const now = Date.now();
  const day = (n) => new Date(now - n * 864e5).toISOString();
  d.__setCache('https://remotive.com/api/remote-jobs?limit=150', { jobs: [
    { id: 1, url: 'https://remotive.com/1', title: 'Junior React Developer', company_name: 'A', category: 'Software Development', tags: ['react'], publication_date: day(2), candidate_required_location: 'Worldwide', salary: '$40k - $50k', description: '<p>React, JavaScript. Junior role.</p>' },
    { id: 2, url: 'https://remotive.com/2', title: 'Senior Backend Engineer', company_name: 'B', category: 'Software Development', tags: [], publication_date: day(3), candidate_required_location: 'USA Only', salary: '', description: '<p>Go, Node.js, 7+ years</p>' },
    { id: 3, url: 'https://remotive.com/3', title: 'QA Engineer', company_name: 'C', category: 'Software Development', tags: [], publication_date: day(200), candidate_required_location: 'Worldwide', salary: '', description: '<p>old</p>' },
    { id: 4, url: 'https://remotive.com/4', title: 'Junior Accountant', company_name: 'D', category: 'Finance', tags: ['accounting'], publication_date: day(1), candidate_required_location: 'Africa', salary: '', description: '<p>Bookkeeping, QuickBooks, IFRS, reconciliations. Entry level.</p>' },
  ] });
  const owner = ownerProfile();
  const r = await d.discoverJobs({ sources: ['remotive'], profile: owner });
  assert.equal(r.errors.length, 0);
  assert.ok(!r.jobs.some((j) => j.title === 'QA Engineer'), 'stale (200 days) listing is hidden');
  assert.equal(r.jobs[0].title, 'Junior React Developer');
  assert.equal(r.jobs[0].eligibility, 'yes');
  assert.equal(r.jobs.find((j) => j.company === 'B').eligibility, 'no', 'USA-only is restricted for a user in Ethiopia');
  assert.ok(!r.jobs.some((j) => j.company === 'D'), 'unrelated accounting role is not recommended to a developer');

  const acc = emptyProfile({ name: 'Test Accountant', country: 'Kenya' });
  acc.personal.country = 'Kenya';
  acc.preferences.targetRoles = ['Junior Accountant'];
  acc.skills = { 'Accounting & Finance': ['Bookkeeping', 'QuickBooks'] };
  const k = await d.discoverJobs({ sources: ['remotive'], profile: acc });
  assert.equal(k.jobs[0].company, 'D', 'the accountant sees the accounting role first');
  assert.equal(k.jobs[0].eligibility, 'likely', '"Africa" covers Kenya');
  assert.ok(!k.jobs.some((j) => j.company === 'A'));

  const w = await d.discoverJobs({ sources: ['remotive'], profile: owner, regions: ['eligible'], levels: ['junior'] });
  assert.deepEqual(w.jobs.map((j) => j.company), ['A']);
});

test('automation pauses on CAPTCHA and refuses LinkedIn', async () => {
  const { startSession, closeSession } = await import('../src/services/automation.js');
  const { ownerProfile } = await import('../src/seed/profile.js');
  const site = http.createServer((req, res) => res.end('<html><body><form><label>Email <input type="email" name="email"></label><p>Please verify you are human</p><button>Submit</button></form></body></html>'));
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const ctx = { profile: ownerProfile(), pkg: { answers: [] }, job: {} };
  const s = await startSession({ userId: 'u1', url: `http://127.0.0.1:${site.address().port}/`, ctx, files: {}, applicationId: 'a1' });
  assert.equal(s.status, 'needs_user_action');
  assert.ok(s.blockers.includes('captcha'));
  assert.match(s.blockerMessage, /never bypasses/);
  await closeSession(s.sessionId);
  site.closeAllConnections(); site.close();
  await assert.rejects(startSession({ userId: 'u1', url: 'https://www.linkedin.com/jobs/view/123', ctx, files: {}, applicationId: 'a1' }), /LinkedIn/);
});
