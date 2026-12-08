// Browser automation agent (Playwright). Flow: open → scan form → propose values → the user reviews →
// fill → preview screenshot → the user explicitly confirms → submit → record result.
// It never bypasses CAPTCHA, OTP or login; it pauses and asks the user to do those steps themselves.
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser } from './browser.js';
import { config, UPLOAD_DIR } from '../config.js';
import { newId } from '../db.js';
import { similarity } from './textUtils.js';
import { assertPublicUrl } from './jobExtract.js';

const sessions = new Map();
const IDLE_MS = 25 * 60 * 1000;

setInterval(() => {
  for (const [id, s] of sessions) if (Date.now() - s.lastActive > IDLE_MS) closeSession(id).catch(() => {});
}, 60 * 1000).unref();

export function getSession(id, userId) {
  const s = sessions.get(id);
  if (!s || s.userId !== userId) return null;
  s.lastActive = Date.now();
  return s;
}

export async function closeUserSessions(userId) {
  for (const [id, s] of sessions) if (s.userId === userId) await closeSession(id);
}

export async function closeSession(id) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  await s.browser?.close().catch(() => {});
}

// ------------------------------------------------------------------ page inspection
async function detectBlockers(page) {
  const out = [];
  const frames = page.frames();
  for (const f of frames) {
    const u = f.url();
    if (/recaptcha|hcaptcha|challenges\.cloudflare|turnstile|arkoselabs|funcaptcha/i.test(u)) { out.push('captcha'); break; }
  }
  const info = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const text = document.body?.innerText?.slice(0, 20000) || '';
    return {
      password: [...document.querySelectorAll('input[type=password]')].some(vis),
      otp: [...document.querySelectorAll('input[autocomplete="one-time-code"]')].some(vis) || /enter (the )?(verification|security|one[- ]time) code/i.test(text),
      captchaText: /verify (that )?you are (a )?human|i'?m not a robot|complete the captcha|security check/i.test(text),
    };
  }).catch(() => ({}));
  if (info.captchaText && !out.includes('captcha')) out.push('captcha');
  if (info.otp) out.push('otp');
  if (info.password) out.push('login');
  return out;
}

const SCAN_FN = () => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const txt = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();
  const labelFor = (el) => {
    if (el.labels && el.labels.length) return txt(el.labels[0]);
    const al = el.getAttribute('aria-label'); if (al) return al.trim();
    const lb = el.getAttribute('aria-labelledby');
    if (lb) { const t = lb.split(' ').map((id) => txt(document.getElementById(id))).join(' ').trim(); if (t) return t; }
    const wrap = el.closest('label'); if (wrap) return txt(wrap);
    const field = el.closest('.field, .form-group, .application-question, [class*="question"], [class*="field"], li, .form-field');
    if (field) { const l = field.querySelector('label, legend, .label, [class*="label"]'); if (l && txt(l)) return txt(l); }
    if (el.placeholder) return el.placeholder;
    let prev = el.previousElementSibling;
    while (prev && !txt(prev)) prev = prev.previousElementSibling;
    if (prev && txt(prev).length < 150) return txt(prev);
    return el.name || el.id || '';
  };
  const fields = [];
  const groups = new Map();
  let n = 0;
  const els = document.querySelectorAll('input, textarea, select');
  for (const el of els) {
    const type = (el.getAttribute('type') || el.tagName).toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(type)) continue;
    if (el.disabled || el.readOnly) continue;
    if (type !== 'file' && !vis(el)) continue;
    if (el.closest('[aria-hidden="true"]') && type !== 'file') continue;
    const fid = `am-${n++}`;
    el.setAttribute('data-applymate-id', fid);
    const required = el.required || el.getAttribute('aria-required') === 'true';
    if (type === 'radio' || type === 'checkbox') {
      const key = `${type}:${el.name || fid}`;
      const fs = el.closest('fieldset');
      const groupLabel = (fs && txt(fs.querySelector('legend'))) || txt(el.closest('[role="radiogroup"], [role="group"], .field, .form-group, .application-question')?.querySelector('label, legend, .label')) || el.name;
      if (!groups.has(key)) {
        const g = { fid: `grp-${fid}`, tag: 'group', type, name: el.name, label: groupLabel, required, options: [], value: '' };
        groups.set(key, g);
        fields.push(g);
      }
      const g = groups.get(key);
      g.required = g.required || required;
      g.options.push({ fid, label: labelFor(el) || el.value, value: el.value, checked: el.checked });
      continue;
    }
    fields.push({
      fid, tag: el.tagName.toLowerCase(), type, name: el.name || el.id || '', label: labelFor(el).replace(/\s*\*\s*$/, '').slice(0, 300), required: required || /\*\s*$/.test(labelFor(el)),
      options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, label: o.text.trim() })).filter((o) => o.label) : [],
      accept: el.accept || '', maxLength: el.maxLength > 0 ? el.maxLength : null, value: el.type === 'file' ? '' : el.value || '',
      role: el.getAttribute('role') || '',
    });
  }
  // single checkboxes behave like booleans
  for (const f of fields) if (f.tag === 'group' && f.type === 'checkbox' && f.options.length === 1) { f.single = true; f.label = f.label && f.label !== f.name ? f.label : f.options[0].label; }
  return fields;
};

async function scanAllFrames(page) {
  const all = [];
  const frames = page.frames();
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (/recaptcha|hcaptcha|turnstile/i.test(f.url())) continue;
    try {
      const fields = await f.evaluate(SCAN_FN);
      for (const x of fields) all.push({ ...x, frame: i, fid: `${i}:${x.fid}`, options: x.options.map((o) => (o.fid ? { ...o, fid: `${i}:${o.fid}` } : o)) });
    } catch { /* cross-origin frame not ready */ }
  }
  return all;
}

// ------------------------------------------------------------------ value mapping
const pickOption = (options, wanted) => {
  if (!wanted || !options?.length) return '';
  const w = String(wanted).toLowerCase();
  const exact = options.find((o) => o.label.toLowerCase() === w || String(o.value).toLowerCase() === w);
  if (exact) return exact.label;
  let best = null;
  for (const o of options) { const s = similarity(o.label, wanted); if (s > 0.5 && (!best || s > best.s)) best = { o, s }; }
  if (best) return best.o.label;
  const starts = options.find((o) => o.label.toLowerCase().startsWith(w) || w.startsWith(o.label.toLowerCase()));
  return starts ? starts.label : '';
};
const yesNo = (options, yes) => pickOption(options, yes ? 'Yes' : 'No') || options.find((o) => new RegExp(yes ? '^yes' : '^no', 'i').test(o.label))?.label || '';

export function proposeValues(fields, { profile, pkg, job }) {
  const p = profile.personal;
  const pref = profile.preferences || {};
  const [first, ...rest] = (p.fullName || '').split(' ');
  const last = rest.join(' ');
  const curExp = (profile.experience || []).find((e) => e.current) || profile.experience?.[0];
  const edu = profile.education?.[0];
  const answers = pkg.answers || [];
  const answerFor = (label) => {
    let best = null;
    for (const a of answers) { const s = similarity(a.question, label); if (s >= 0.5 && (!best || s > best.s)) best = { a, s }; }
    return best?.a;
  };

  return fields.map((f) => {
    const L = `${f.label} ${f.name}`.toLowerCase();
    const r = { ...f, proposed: '', source: '', status: 'needs_input', note: '' };
    const set = (v, source, note = '') => { if (v !== undefined && v !== null && v !== '') { r.proposed = v; r.source = source; r.status = 'ready'; r.note = note; } else { r.note = note || 'No value in your profile – please fill in.'; } return r; };
    const choose = (wanted, source) => {
      if (f.tag === 'select' || f.tag === 'group') return set(pickOption(f.options, wanted), source, pickOption(f.options, wanted) ? '' : `Could not match "${wanted}" to an option – choose manually.`);
      return set(wanted, source);
    };

    if (f.type === 'file') {
      if (/cover/.test(L)) return set('cover_letter_pdf', 'Generated cover letter (PDF)');
      if (/resume|cv|curriculum/.test(L) || fields.filter((x) => x.type === 'file').indexOf(f) === 0) return set('cv_pdf', 'Tailored CV (PDF)');
      r.status = 'skipped'; r.note = 'Optional attachment – left empty.'; return r;
    }
    if (f.tag === 'group' && f.single && /(agree|consent|privacy|terms|acknowledge|certify|confirm|gdpr|data)/i.test(L)) {
      r.status = 'needs_input'; r.note = 'Requires your own consent – tick it yourself after reading the statement.'; r.consent = true; return r;
    }
    if (/(gender|race|ethnic|veteran|disabilit|hispanic|latino|sexual orientation|transgender)/.test(L)) {
      if (/gender/.test(L) && pref.gender) return choose(pref.gender, 'Your profile');
      const decline = f.options?.find((o) => /decline|prefer not|don.?t wish|not to (say|answer|disclose)|i do not want/i.test(o.label));
      if (decline) return set(decline.label, 'Voluntary – declined by default', 'Voluntary EEO question. Change it if you wish to answer.');
      r.status = 'skipped'; r.note = 'Voluntary demographic question – left blank.'; return r;
    }
    if (/first.?name|given.?name|fname/.test(L)) return set(first, 'Profile');
    if (/last.?name|surname|family.?name|lname/.test(L)) return set(last, 'Profile');
    if (/preferred.?(first.?)?name/.test(L)) return set(first, 'Profile');
    if (/full.?name|^name\b|your name|\bname$/.test(L.trim())) return set(p.fullName, 'Profile');
    if (/e-?mail/.test(L)) return set(p.email, 'Profile', p.email ? '' : 'Add your email in My Career Profile.');
    if (/phone|mobile|tel\b|telephone/.test(L)) return set(p.phone, 'Profile', p.phone ? '' : 'Add your phone number in My Career Profile.');
    if (/linkedin/.test(L)) return set(p.linkedin, 'Profile', p.linkedin ? '' : 'Add your LinkedIn URL in My Career Profile.');
    if (/github/.test(L)) return set(p.github, 'Profile');
    if (/portfolio|website|personal (site|url)|other (link|url)|url/.test(L)) return set(p.portfolio || p.github, 'Profile');
    if (/country/.test(L) && !/countr(y|ies) .*(authori|work)/.test(L)) return p.country ? choose(p.country, 'Profile') : set('', 'Profile', 'Add your country in My Career Profile.');
    if (/\bcity\b/.test(L)) return p.city ? choose(p.city, 'Profile') : set('', 'Profile', 'Add your city in My Career Profile.');
    if (/location|address|where are you (based|located)|current residence/.test(L)) return choose(p.location, 'Profile');
    if (/(current|most recent) (company|employer)|^company$/.test(L.trim())) return set(curExp?.company, 'Profile');
    if (/(current|most recent) (job )?title|^title$/.test(L.trim())) return set(curExp?.title, 'Profile');
    if (/school|university|college|institution/.test(L)) return choose(edu?.institution, 'Profile');
    if (/degree/.test(L)) return choose(edu?.degree || "Bachelor's", 'Profile', edu?.degree ? '' : 'Degree title not set in your profile – confirm.');
    if (/discipline|field of study|major/.test(L)) return choose(edu?.field, 'Profile');
    if (/sponsor|visa/.test(L)) {
      if (pref.requiresSponsorship === null || pref.requiresSponsorship === undefined) { r.note = 'Set "Requires visa sponsorship" in My Career Profile → Preferences, or answer here.'; return r; }
      return f.options?.length ? set(yesNo(f.options, pref.requiresSponsorship), 'Profile preferences') : set(pref.requiresSponsorship ? 'Yes' : 'No', 'Profile preferences');
    }
    if (/authori[sz]ed|right to work|eligible to work|work permit/.test(L)) {
      if (!pref.workAuthorization) { r.note = 'Work authorization is not set in your profile – answer this yourself.'; return r; }
      return f.options?.length ? r : set(pref.workAuthorization, 'Profile preferences');
    }
    if (/relocat/.test(L)) {
      if (pref.willingToRelocate === null || pref.willingToRelocate === undefined) { r.note = 'Set relocation preference in My Career Profile, or answer here.'; return r; }
      return f.options?.length ? set(yesNo(f.options, pref.willingToRelocate), 'Profile preferences') : set(pref.willingToRelocate ? 'Yes' : 'No', 'Profile preferences');
    }
    if (/hear about|how did you (find|hear)|source|referr(al|ed) by/.test(L)) return choose(pref.howDidYouHear, 'Profile preferences');
    if (/years of (professional )?experience|how many years/.test(L)) { r.note = 'Enter your years of experience yourself – the agent never estimates this.'; return r; }
    if (/cover letter/.test(L) && f.tag === 'textarea') return set(pkg.coverLetter, 'Generated cover letter');
    const a = answerFor(f.label);
    if (/salary|compensation|pay|rate/.test(L)) return a?.answer ? set(a.answer, 'Approved answer') : set(pref.salaryExpectation, 'Profile preferences');
    if (/start|availability|notice/.test(L)) return a?.answer ? set(a.answer, 'Approved answer') : set(pref.availability, 'Profile preferences');
    if (a && a.answer && a.status !== 'needs_input') return choose(a.answer, a.approved ? 'Approved answer' : 'Generated answer (review)');
    if (f.tag === 'textarea' || (f.tag === 'input' && f.type === 'text')) { r.note = 'Custom question – write or paste an answer (generate one in the Questions tab).'; return r; }
    if (!f.required) { r.status = 'skipped'; r.note = 'Optional – left empty.'; }
    return r;
  });
}

// ------------------------------------------------------------------ public API
async function shot(page) {
  const b = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 70 }).catch(() => null);
  return b ? `data:image/jpeg;base64,${b.toString('base64')}` : null;
}

function blockerMessage(blockers) {
  const parts = [];
  if (blockers.includes('captcha')) parts.push('a CAPTCHA / human verification');
  if (blockers.includes('otp')) parts.push('a one-time verification code');
  if (blockers.includes('login')) parts.push('a login / account sign-in');
  const how = config.automation.headless
    ? 'The browser is running hidden on the server, so please use Copy-and-Paste mode for this application (or run ApplyMate locally with AUTOMATION_HEADLESS=false so the browser window opens for you).'
    : 'Please complete it yourself in the browser window that ApplyMate opened, then click "I have completed this step".';
  return `The application page requires ${parts.join(' and ')}. ApplyMate never bypasses these protections. ${how}`;
}

async function tryOpenForm(page) {
  // Many job pages show the description first with an "Apply" button.
  const hasForm = await page.locator('input[type=email], input[type=file], input[name*="name" i]').count().catch(() => 0);
  if (hasForm) return;
  const btn = page.getByRole('link', { name: /^(apply( now| for this (job|position))?|i'?m interested|start application)$/i }).or(page.getByRole('button', { name: /^(apply( now| for this (job|position))?|i'?m interested|start application)$/i }));
  if (await btn.count().catch(() => 0)) {
    await btn.first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
}

async function buildState(s, extra = {}) {
  const blockers = await detectBlockers(s.page);
  const raw = await scanAllFrames(s.page);
  s.fields = proposeValues(raw, s.ctx);
  return {
    sessionId: s.id, status: s.status, url: s.page.url(), headless: s.headless,
    blockers, blockerMessage: blockers.length ? blockerMessage(blockers) : '',
    fields: s.fields.map(({ frame, ...f }) => f), screenshot: await shot(s.page), log: s.log, ...extra,
  };
}

export async function startSession({ userId, url, ctx, files, applicationId }) {
  const u = await assertPublicUrl(url);
  if (/(^|\.)linkedin\.com$/i.test(u.hostname)) {
    const e = new Error('LinkedIn does not permit automated applications (its terms prohibit bots), so ApplyMate will not automate Easy Apply. Use Copy-and-Paste mode – every answer is ready to paste into the Easy Apply form.');
    e.status = 400;
    throw e;
  }
  for (const [id, s] of sessions) if (s.userId === userId) await closeSession(id); // one live session at a time
  const headless = config.automation.headless;
  const browser = await launchBrowser({ headless });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  const page = await context.newPage();
  const s = { id: newId(), userId, applicationId, browser, context, page, headless, ctx, files, status: 'scanned', fields: [], log: [], lastActive: Date.now() };
  sessions.set(s.id, s);
  try {
    s.log.push(`Opening ${u.href}`);
    await page.goto(u.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await tryOpenForm(page);
    const state = await buildState(s);
    s.log.push(`Found ${state.fields.length} form fields.`);
    if (!state.fields.length && !state.blockers.length) state.warning = 'No application form fields were found on this page. If the form is on another page, open it in the job posting and use that URL, or use Copy-and-Paste mode.';
    if (state.blockers.length) s.status = 'needs_user_action';
    return { ...state, status: s.status };
  } catch (e) {
    await closeSession(s.id);
    throw new Error(`Could not open the application page: ${e.message.split('\n')[0]}`);
  }
}

async function locate(s, fid) {
  const [frameIdx, id] = fid.split(':');
  const frame = s.page.frames()[Number(frameIdx)] || s.page.mainFrame();
  return frame.locator(`[data-applymate-id="${id}"]`);
}

export async function fillSession(s, values) {
  // values: { [fid]: string|boolean }
  const results = [];
  for (const f of s.fields) {
    if (!(f.fid in values)) continue;
    const v = values[f.fid];
    if (v === '' || v === null || v === undefined || v === false && !(f.tag === 'group' && f.single)) continue;
    try {
      if (f.type === 'file') {
        const file = v === 'cover_letter_pdf' ? s.files.coverLetter : v === 'cv_pdf' ? s.files.cv : null;
        if (!file) continue;
        await (await locate(s, f.fid)).setInputFiles(file);
      } else if (f.tag === 'select') {
        const opt = f.options.find((o) => o.label === v) || f.options.find((o) => o.value === v);
        await (await locate(s, f.fid)).selectOption(opt ? { value: opt.value } : { label: String(v) });
      } else if (f.tag === 'group' && f.single) {
        const loc = await locate(s, f.options[0].fid);
        if (v === true || v === 'true') await loc.check({ force: true }); else await loc.uncheck({ force: true });
      } else if (f.tag === 'group') {
        const wanted = Array.isArray(v) ? v : [v];
        for (const o of f.options) if (wanted.includes(o.label)) await (await locate(s, o.fid)).check({ force: true });
      } else {
        const loc = await locate(s, f.fid);
        await loc.fill(String(v));
        if (f.role === 'combobox') { await s.page.waitForTimeout(700); await loc.press('Enter').catch(() => {}); }
      }
      results.push({ fid: f.fid, label: f.label, ok: true });
    } catch (e) {
      results.push({ fid: f.fid, label: f.label, ok: false, error: e.message.split('\n')[0] });
    }
  }
  s.status = 'filled';
  s.log.push(`Filled ${results.filter((r) => r.ok).length} fields${results.some((r) => !r.ok) ? `, ${results.filter((r) => !r.ok).length} failed` : ''}.`);
  const blockers = await detectBlockers(s.page);
  // Re-read the values from the page for the final preview (no re-tagging).
  const preview = [];
  for (const f of s.fields) {
    if (f.type === 'file' || f.tag === 'group') { preview.push({ fid: f.fid, label: f.label, value: f.tag === 'group' ? (values[f.fid] ?? '') : values[f.fid] ? (values[f.fid] === 'cv_pdf' ? 'CV attached' : 'Cover letter attached') : '' }); continue; }
    const val = await (await locate(s, f.fid)).inputValue({ timeout: 2000 }).catch(() => '');
    preview.push({ fid: f.fid, label: f.label, value: f.tag === 'select' ? (f.options.find((o) => o.value === val)?.label || val) : val, required: f.required });
  }
  const missingRequired = s.fields.filter((f) => f.required && !values[f.fid] && f.type !== 'file').map((f) => f.label);
  return { sessionId: s.id, status: s.status, results, preview, missingRequired, blockers, blockerMessage: blockers.length ? blockerMessage(blockers) : '', screenshot: await shot(s.page), log: s.log };
}

export async function nextPage(s) {
  const btn = s.page.getByRole('button', { name: /^(next|continue|save and continue|save & continue)$/i });
  if (!(await btn.count())) throw new Error('No "Next" / "Continue" button found on this page.');
  await btn.first().click();
  await s.page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
  await s.page.waitForTimeout(1500);
  s.status = 'scanned';
  s.log.push('Moved to the next page of the form.');
  return buildState(s);
}

export async function rescan(s) {
  s.status = 'scanned';
  return buildState(s);
}

const CONFIRM_RX = /(thank you for (your )?(applying|application|interest)|application (has been |was )?(received|submitted|sent)|we('|’)ve received your application|successfully (submitted|applied)|your application is (complete|in))/i;

export async function submitSession(s, { confirm }) {
  if (confirm !== true) { const e = new Error('Submission requires your explicit confirmation.'); e.status = 400; throw e; }
  const blockersBefore = await detectBlockers(s.page);
  if (blockersBefore.includes('captcha') && s.headless) return { sessionId: s.id, status: 'needs_user_action', blockers: blockersBefore, blockerMessage: blockerMessage(blockersBefore), screenshot: await shot(s.page) };

  let clicked = false;
  for (const frame of s.page.frames()) {
    const btn = frame.getByRole('button', { name: /submit( (my )?application)?|send application|apply( now)?|complete application/i })
      .or(frame.locator('input[type=submit]'));
    if (await btn.count().catch(() => 0)) {
      s.log.push('Clicking the submit button (confirmed by you).');
      await Promise.all([
        s.page.waitForLoadState('domcontentloaded', { timeout: 20000 }).catch(() => {}),
        btn.first().click({ timeout: 10000 }),
      ]);
      clicked = true;
      break;
    }
  }
  if (!clicked) throw new Error('Could not find the submit button. Submit the form yourself in the browser, or use Copy-and-Paste mode.');
  await s.page.waitForTimeout(3000);
  await s.page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

  const text = await s.page.evaluate(() => document.body?.innerText?.slice(0, 20000) || '').catch(() => '');
  const blockers = await detectBlockers(s.page);
  const errors = await s.page.evaluate(() => [...document.querySelectorAll('[aria-invalid="true"], .error, .field-error, .invalid-feedback, [class*="error-message"]')]
    .filter((e) => e.offsetWidth || e.offsetHeight).map((e) => (e.innerText || e.getAttribute('aria-label') || e.name || '').trim()).filter(Boolean).slice(0, 10)).catch(() => []);
  // fields the browser itself refused (HTML5 required / type validation) – the form was not sent
  for (const frame of s.page.frames()) {
    const invalid = await frame.evaluate(() => [...document.querySelectorAll('input, select, textarea')]
      .filter((e) => e.type !== 'hidden' && !e.disabled && e.willValidate && !e.checkValidity())
      .map((e) => `${((e.labels && e.labels[0] && e.labels[0].innerText) || e.getAttribute('aria-label') || e.name || 'A field').replace(/\s*\*\s*$/, '').trim()}: ${e.validationMessage}`)
      .slice(0, 10)).catch(() => []);
    for (const m of invalid) if (!errors.includes(m)) errors.push(m);
  }
  const confirmMatch = text.match(CONFIRM_RX);
  let status;
  if (confirmMatch) status = 'submitted';
  else if (blockers.includes('captcha') || blockers.includes('otp')) status = 'needs_user_action';
  else if (errors.length) status = 'validation_error';
  else status = 'unconfirmed';
  s.status = status;
  s.log.push(status === 'submitted' ? 'Confirmation detected on the page.' : `Result: ${status}.`);
  const snippet = confirmMatch ? text.slice(Math.max(0, confirmMatch.index - 120), confirmMatch.index + 300).trim() : '';
  return { sessionId: s.id, status, confirmationText: snippet, errors, blockers, blockerMessage: blockers.length ? blockerMessage(blockers) : '', url: s.page.url(), screenshot: await shot(s.page), log: s.log };
}

export function tempDir(userId) {
  const d = path.join(UPLOAD_DIR, userId, 'automation');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
