// Job extraction: URL / pasted text / screenshots all end up in the same structured shape.
import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import { eligibility, findCountry } from './geo.js';
import { htmlToText, cleanText, uniq } from './textUtils.js';
import { findSkillsInText, canonicalSkill } from './skills.js';
import { aiEnabled, aiJson, obj, str, arr, en, bool, AiError } from './ai.js';
import { config } from '../config.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export class ExtractError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------- empty shape
export function emptyJob() {
  return {
    title: '', company: '', companyDescription: '', location: '',
    workplaceType: 'unknown', remoteScope: '', locationRestrictions: [], acceptsCountry: 'unknown', eligibilityCountry: '',
    workAuthorization: '', visaSponsorship: 'unknown',
    employmentType: '', seniority: '', experienceYearsMin: null, experienceRequirement: '',
    salary: { text: '', min: null, max: null, currency: '', period: '' },
    responsibilities: [], requiredSkills: [], preferredSkills: [],
    essentialRequirements: [], preferredQualifications: [], educationRequirement: '',
    benefits: [], applicationInstructions: '', applicationUrl: '', applicationEmail: '',
    applicationQuestions: [], deadline: '', postedDate: '', platform: 'other', language: 'en',
  };
}

// ---------------------------------------------------------------- SSRF guard
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const l = ip.toLowerCase();
  return l === '::1' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l === '::';
}

export async function assertPublicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new ExtractError('INVALID_URL', 'That does not look like a valid URL. Paste the full link starting with https://');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new ExtractError('INVALID_URL', 'Only http(s) links are supported.');
  if (process.env.ALLOW_PRIVATE_URLS === 'true') return u;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new ExtractError('DNS', `Could not resolve ${host}. Check the link or your internet connection.`);
  if (addrs.some(isPrivateIp)) throw new ExtractError('PRIVATE_URL', 'Links to private/internal network addresses are not allowed.');
  return u;
}

async function fetchText(url, { accept = 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8', timeout = 20000 } = {}) {
  let res;
  try {
    res = await fetch(url, {
      headers: { 'user-agent': UA, accept, 'accept-language': 'en-US,en;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    throw new ExtractError('NETWORK', `Could not open the page (${e.cause?.code || e.name}). The site may be down, blocking automated access, or unreachable from this server.`);
  }
  const body = await res.text();
  return { status: res.status, body, finalUrl: res.url, contentType: res.headers.get('content-type') || '' };
}

// ---------------------------------------------------------------- platform specific
function detectPlatform(url) {
  const h = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  if (/greenhouse\.io$/.test(h)) return 'greenhouse';
  if (/lever\.co$/.test(h)) return 'lever';
  if (/myworkdayjobs\.com$|workday\.com$/.test(h)) return 'workday';
  if (/linkedin\.com$/.test(h)) return 'linkedin';
  if (/ashbyhq\.com$/.test(h)) return 'ashby';
  if (/smartrecruiters\.com$/.test(h)) return 'smartrecruiters';
  if (/workable\.com$/.test(h)) return 'workable';
  return 'other';
}

async function tryGreenhouse(u) {
  // boards.greenhouse.io/{board}/jobs/{id}  |  job-boards.greenhouse.io/{board}/jobs/{id}  | ?gh_jid=
  const m = u.pathname.match(/^\/(?:embed\/job_app\?for=)?([^/]+)\/jobs\/(\d+)/);
  const board = m?.[1] || u.searchParams.get('for');
  const id = m?.[2] || u.searchParams.get('gh_jid') || u.searchParams.get('token');
  if (!board || !id) return null;
  const r = await fetchText(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}?questions=true`, { accept: 'application/json' });
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  const descText = htmlToText(cheerio.load(j.content || '').text()); // content is HTML-escaped HTML
  const questions = (j.questions || []).map((q) => ({
    label: q.label,
    required: !!q.required,
    type: q.fields?.[0]?.type || 'input_text',
    options: (q.fields?.[0]?.values || []).map((v) => v.label),
  }));
  return {
    text: `${j.title}\n${j.location?.name || ''}\n\n${descText}`,
    hints: {
      title: j.title,
      company: j.company_name || board,
      location: j.location?.name || '',
      applicationUrl: j.absolute_url || u.href,
      postedDate: j.updated_at || '',
      applicationQuestions: questions,
      platform: 'greenhouse',
    },
  };
}

async function tryLever(u) {
  const m = u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{20,})/i);
  if (!m) return null;
  const r = await fetchText(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}`, { accept: 'application/json' });
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  const lists = (j.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join('\n\n');
  const text = cleanText(`${j.text}\n${j.categories?.location || ''}\n\n${j.descriptionPlain || htmlToText(j.description)}\n\n${lists}\n\n${j.additionalPlain || ''}`);
  return {
    text,
    hints: {
      title: j.text,
      company: m[1],
      location: j.categories?.location || (j.categories?.allLocations || []).join(', '),
      employmentType: j.categories?.commitment || '',
      workplaceType: j.workplaceType === 'remote' ? 'remote' : j.workplaceType === 'hybrid' ? 'hybrid' : j.workplaceType === 'on-site' ? 'onsite' : undefined,
      applicationUrl: j.applyUrl || `${j.hostedUrl}/apply`,
      postedDate: j.createdAt ? new Date(j.createdAt).toISOString() : '',
      salary: j.salaryRange ? { min: j.salaryRange.min, max: j.salaryRange.max, currency: j.salaryRange.currency, period: j.salaryRange.interval, text: '' } : undefined,
      platform: 'lever',
    },
  };
}

async function tryWorkday(u) {
  // https://{tenant}.wd5.myworkdayjobs.com/{lang?}/{site}/job/{location}/{slug}
  const host = u.hostname;
  const tenant = host.split('.')[0];
  const parts = u.pathname.split('/').filter(Boolean);
  const jobIdx = parts.indexOf('job');
  if (jobIdx < 1) return null;
  const site = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0]) ? parts[1] : parts[0];
  const rest = parts.slice(jobIdx).join('/');
  const api = `https://${host}/wday/cxs/${tenant}/${site}/${rest}`;
  const r = await fetchText(api, { accept: 'application/json' });
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body).jobPostingInfo;
  if (!j) return null;
  return {
    text: cleanText(`${j.title}\n${j.location || ''}\n\n${htmlToText(j.jobDescription)}`),
    hints: {
      title: j.title,
      company: JSON.parse(r.body).hiringOrganization?.name || tenant,
      location: [j.location, ...(j.additionalLocations || [])].filter(Boolean).join('; '),
      employmentType: j.timeType || '',
      postedDate: j.startDate || '',
      deadline: j.endDate || '',
      applicationUrl: j.externalUrl ? `${j.externalUrl}/apply` : `${u.href.replace(/\/$/, '')}/apply`,
      platform: 'workday',
    },
  };
}

function parseJsonLd($) {
  const out = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).contents().text());
      const walk = (d) => {
        if (!d) return;
        if (Array.isArray(d)) return d.forEach(walk);
        if (d['@graph']) walk(d['@graph']);
        const t = d['@type'];
        if (t === 'JobPosting' || (Array.isArray(t) && t.includes('JobPosting'))) out.push(d);
      };
      walk(data);
    } catch { /* ignore invalid JSON-LD */ }
  });
  return out[0] || null;
}

function jsonLdHints(jp) {
  const loc = [].concat(jp.jobLocation || []).map((l) => {
    const a = l.address || {};
    return [a.addressLocality, a.addressRegion, a.addressCountry?.name || a.addressCountry].filter(Boolean).join(', ');
  }).filter(Boolean).join('; ');
  const appLoc = [].concat(jp.applicantLocationRequirements || []).map((x) => x.name || x).filter(Boolean);
  const bs = jp.baseSalary?.value || {};
  const sal = jp.baseSalary ? {
    min: Number(bs.minValue ?? bs.value) || null,
    max: Number(bs.maxValue ?? bs.value) || null,
    currency: jp.baseSalary.currency || '',
    period: String(bs.unitText || '').toLowerCase(),
    text: '',
  } : undefined;
  return {
    title: jp.title,
    company: jp.hiringOrganization?.name || '',
    location: loc,
    workplaceType: jp.jobLocationType === 'TELECOMMUTE' ? 'remote' : undefined,
    remoteScope: appLoc.join(', '),
    locationRestrictions: appLoc,
    employmentType: [].concat(jp.employmentType || []).join(', '),
    postedDate: jp.datePosted || '',
    deadline: jp.validThrough || '',
    salary: sal,
    descriptionHtml: jp.description || '',
  };
}

function findApplyLink($, baseUrl) {
  let best = '';
  $('a[href]').each((_, a) => {
    const t = $(a).text().trim().toLowerCase();
    const href = $(a).attr('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript')) return;
    if (/^(apply|apply now|apply for this job|apply for this position|submit application|easy apply|start application|apply here)$/i.test(t) || /\/apply\b/.test(href)) {
      try {
        if (!best) best = new URL(href, baseUrl).href;
      } catch { /* ignore */ }
    }
  });
  return best;
}

async function renderWithBrowser(url) {
  // Fallback for JavaScript-rendered job pages (only reads the page – never interacts).
  const { launchBrowser } = await import('./browser.js');
  const browser = await launchBrowser({ headless: true });
  try {
    const page = await browser.newPage({ userAgent: UA });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    return { html: await page.content(), finalUrl: page.url() };
  } finally {
    await browser.close();
  }
}

function looksBlocked(status, body) {
  if ([401, 403, 406, 429, 451, 503].includes(status)) return true;
  return /(captcha|verify you are (a )?human|access denied|are you a robot|cf-chl|challenge-platform|enable javascript and cookies)/i.test(body.slice(0, 20000)) && body.length < 60000;
}

/** Fetch a job URL and return { text, hints, sourceUrl }. */
export async function fetchJobPage(rawUrl) {
  const u = await assertPublicUrl(rawUrl.trim());
  const platform = detectPlatform(u.href);
  try {
    if (platform === 'greenhouse') { const r = await tryGreenhouse(u); if (r) return { ...r, sourceUrl: u.href }; }
    if (platform === 'lever') { const r = await tryLever(u); if (r) return { ...r, sourceUrl: u.href }; }
    if (platform === 'workday') { const r = await tryWorkday(u); if (r) return { ...r, sourceUrl: u.href }; }
  } catch { /* fall back to generic page fetch */ }

  let { status, body, finalUrl } = await fetchText(u.href);
  if (status === 404) throw new ExtractError('NOT_FOUND', 'The job page returned "not found" (404). The posting may have been removed or expired.');
  if (looksBlocked(status, body)) {
    const why = platform === 'linkedin'
      ? 'LinkedIn requires sign-in and blocks automated access to most job pages.'
      : `The website responded with ${status} and appears to block automated access (bot protection or login required).`;
    throw new ExtractError('BLOCKED', `${why} Please upload a screenshot of the posting or paste the job description instead.`);
  }
  if (status >= 400) throw new ExtractError('HTTP', `The website returned an error (${status}). Try a screenshot or paste the job description.`);

  let $ = cheerio.load(body);
  let jp = parseJsonLd($);
  let pageText = htmlToText($('main').html() || $('article').html() || $('body').html() || body);

  // JS-rendered page with almost no content: try a real browser render.
  if (!jp && pageText.length < 400 && !config.serverless) {
    try {
      const r = await renderWithBrowser(u.href);
      $ = cheerio.load(r.html);
      jp = parseJsonLd($);
      pageText = htmlToText($('main').html() || $('body').html() || r.html);
      finalUrl = r.finalUrl;
    } catch { /* browser not available – continue with what we have */ }
  }
  const hints = jp ? jsonLdHints(jp) : {};
  const text = cleanText(hints.descriptionHtml ? `${hints.title || ''}\n${hints.company || ''}\n${hints.location || ''}\n\n${htmlToText(hints.descriptionHtml)}` : pageText);
  delete hints.descriptionHtml;
  if (text.length < 150) {
    throw new ExtractError('EMPTY', 'The page loaded but contained almost no readable job text (it may require login or heavy JavaScript). Please upload a screenshot or paste the description.');
  }
  hints.title = hints.title || $('meta[property="og:title"]').attr('content') || $('h1').first().text().trim() || '';
  hints.company = hints.company || $('meta[property="og:site_name"]').attr('content') || '';
  hints.applicationUrl = findApplyLink($, finalUrl) || (platform !== 'other' ? finalUrl : '');
  hints.platform = platform;
  return { text, hints, sourceUrl: finalUrl };
}

// ---------------------------------------------------------------- heuristic extraction
const HEAD = {
  responsibilities: /(responsibilit|what you('|’)?ll (do|be doing)|what you will (do|be doing)|the role|your role|duties|day[- ]to[- ]day|key tasks|your mission|in this role|what the job involves|job description)/i,
  preferred: /(nice[- ]to[- ]have|preferred|bonus|desirable|good to have|would be (great|a plus)|pluses|extra credit|is a plus)/i,
  requirements: /(requirement|qualification|what you('|’)?ll need|what we('|’)?re looking for|what we are looking for|who you are|must[- ]have|you have|skills|about you|you bring|what you bring|we expect|you should have|ideal candidate|experience required|competenc)/i,
  benefits: /(benefits|perks|what we offer|why join|compensation|we offer)/i,
  apply: /(how to apply|application process|to apply|application instructions|apply now|submission)/i,
  about: /(about us|about the company|who we are|our company|company overview|about [A-Z][\w&. ]+$)/i,
};

function isHeading(line) {
  const l = line.replace(/^#+\s*/, '').trim();
  if (!l || l.length > 70 || /^[•\-*–]/.test(line)) return false;
  if (/[.;]$/.test(l) && !/:$/.test(l)) return false;
  return /:$/.test(l) || /^#+/.test(line) || l.split(' ').length <= 7;
}

const META_LINE = /^(salary|compensation|pay( range)?|deadline|closing date|application deadline|start date|contract type|employment type|job type|location|posted( on)?)\s*[:\-–]/i;
const APPLY_LINE = /^(to apply|apply (by|via|at|through|here|now|online)|send (your )?(cv|resume|application))\b/i;

function sectionize(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const sections = { intro: [] };
  let cur = 'intro';
  for (const line of lines) {
    // inline facts ("Salary: ...", "Deadline: ...") and apply lines end the current list section
    if (META_LINE.test(line)) { cur = 'meta'; sections.meta = sections.meta || []; sections.meta.push(line); continue; }
    if (APPLY_LINE.test(line)) { cur = 'apply'; sections.apply = sections.apply || []; sections.apply.push(line); continue; }
    if (isHeading(line)) {
      const l = line.replace(/:$/, '');
      const key = HEAD.preferred.test(l) ? 'preferred'
        : HEAD.benefits.test(l) ? 'benefits'
        : HEAD.apply.test(l) ? 'apply'
        : HEAD.responsibilities.test(l) ? 'responsibilities'
        : HEAD.requirements.test(l) ? 'requirements'
        : HEAD.about.test(l) ? 'about' : null;
      if (key) { cur = key; sections[cur] = sections[cur] || []; continue; }
    }
    sections[cur] = sections[cur] || [];
    sections[cur].push(line.replace(/^[•\-*–·▪●]\s*/, ''));
  }
  return sections;
}

// Role nouns across professions (not only technology).
const ROLE_WORDS = /(engineer|developer|tester|qa\b|quality assurance|analyst|intern|internship|support|designer|specialist|administrator|devops|programmer|architect|consultant|associate|graduate|trainee|scientist|technician|officer|manager|lead|accountant|bookkeeper|auditor|controller|clerk|cashier|nurse|midwife|doctor|physician|pharmacist|therapist|dentist|surgeon|caregiver|teacher|tutor|lecturer|instructor|trainer|professor|assistant|coordinator|representative|executive|director|head of|supervisor|advisor|adviser|recruiter|marketer|writer|editor|journalist|planner|buyer|agent|operator|receptionist|secretary|paralegal|lawyer|attorney|counsel|chef|driver|worker|researcher|strategist|producer|photographer|translator|economist|statistician)/i;

function guessTitle(lines) {
  for (const l of lines.slice(0, 30)) {
    const m = l.match(/^(job title|position|role|title|vacancy)\s*[:\-–]\s*(.+)$/i);
    if (m) return m[2].trim();
  }
  for (const l of lines.slice(0, 12)) {
    if (/^[•\-*–·▪●]/.test(l) || /:/.test(l)) continue; // bullets and "Label: value" lines are not titles
    if (l.length <= 90 && ROLE_WORDS.test(l) && !/[.!?]$/.test(l)) return l.replace(/\s+[-–|@].*$/, '').trim();
  }
  return '';
}

function guessCompany(lines, text, title = '') {
  for (const l of lines.slice(0, 40)) {
    const m = l.match(/^(company|organization|organisation|employer|hiring company)\s*[:\-–]\s*(.+)$/i);
    if (m) return m[2].trim();
  }
  const at = text.slice(0, 600).match(/\bat ([A-Z][\w&.\- ]{1,40}?)(?:[,.\n!]| is | we )/);
  if (at) return at[1].trim();
  const hiring = text.match(/([A-Z][\w&.\-]{1,30}(?: [A-Z][\w&.\-]{1,30}){0,3}) is (hiring|looking for|seeking)/);
  if (hiring) return hiring[1].trim();
  // "Title\nCompany Ltd\nLocation" header layout: a short Title-Case line right after the title
  const ti = lines.findIndex((l) => l === title);
  const next = ti >= 0 ? lines[ti + 1] : '';
  if (next && next.length <= 60 && !/[:.!?]$|:/.test(next) && !ROLE_WORDS.test(next) && /^([A-Z0-9][\w&.'’\-]*)(\s+([A-Z0-9&][\w&.'’\-]*|of|and|&|de|la))*$/.test(next) && !findCountry(next.split(',').pop().trim())) return next;
  const about = text.match(/About ([A-Z][\w&.\-]{1,30}(?: [A-Z][\w&.\-]{1,30}){0,3})\s*\n/);
  if (about && !/^(us|the|you|this)/i.test(about[1])) return about[1].trim();
  return '';
}

// ISO codes for currencies seen in job ads worldwide, plus common symbols/local names
const ISO = 'USD|EUR|GBP|CAD|AUD|NZD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|TRY|AED|SAR|QAR|KWD|BHD|OMR|JOD|EGP|MAD|TND|DZD|NGN|GHS|KES|UGX|TZS|RWF|ETB|ZAR|BWP|NAD|ZMW|MWK|XOF|XAF|INR|PKR|BDT|LKR|NPR|CNY|HKD|TWD|JPY|KRW|SGD|MYR|IDR|PHP|THB|VND|BRL|MXN|ARS|CLP|COP|PEN|UYU|ILS|RUB|UAH|KZT';
const SYMBOLS = { 'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD', 'S$': 'SGD', 'HK$': 'HKD', 'R$': 'BRL', '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₦': 'NGN', '₵': 'GHS', '₱': 'PHP', '₩': 'KRW', '₺': 'TRY', '₪': 'ILS', '₽': 'RUB', 'KSH': 'KES', 'KSHS': 'KES', 'BIRR': 'ETB', 'RS': 'INR', 'RS.': 'INR', 'RP': 'IDR', 'RM': 'MYR', 'EGP': 'EGP' };
const CUR_TOKEN = `(?:${ISO}|US\\$|CA\\$|C\\$|A\\$|AU\\$|NZ\\$|S\\$|HK\\$|R\\$|\\$|€|£|¥|₹|₦|₵|₱|₩|₺|₪|₽|KShs?|Birr|Rs\\.?|Rp|RM)`;
const curCode = (t) => { if (!t) return ''; const u = t.toUpperCase(); return new RegExp(`^(${ISO})$`).test(u) ? u : SYMBOLS[u] || SYMBOLS[t] || ''; };
const PERIOD = '(?:\\s?(?:per|\\/|a|an|p\\.?)\\s?(year|yr|annum|a\\b|month|mo|m\\b|hour|hr|h\\b|week|wk|day))?';
const normPeriod = (p) => { p = (p || '').toLowerCase(); return /^(year|yr|annum|a)$/.test(p) ? 'year' : /^(month|mo|m)$/.test(p) ? 'month' : /^(hour|hr|h)$/.test(p) ? 'hour' : /^(week|wk)$/.test(p) ? 'week' : p === 'day' ? 'day' : ''; };
const NUM = '(\\d[\\d,.\\s]*\\d|\\d)\\s?([kKmM](?![a-zA-Z]))?';

export function parseSalary(text) {
  // "KES 55,000 - 70,000 per month", "$80k–$100k/yr", "₦250,000 monthly"
  const re = new RegExp(`(${CUR_TOKEN})\\s?${NUM}(?:\\s?(?:-|–|—|to)\\s?(?:${CUR_TOKEN})?\\s?${NUM})?(?:\\s?(${ISO}))?${PERIOD}`, 'i');
  // "55,000 - 70,000 KES per month", "3000 EUR/month"
  const re2 = new RegExp(`${NUM}(?:\\s?(?:-|–|—|to)\\s?${NUM})?\\s?(${ISO}|Birr|KShs?)\\b${PERIOD}`, 'i');
  const toNum = (v, k) => { if (!v) return null; const n = parseFloat(v.replace(/[,\s]/g, '').replace(/\.(?=\d{3}\b)/g, '')); if (!Number.isFinite(n)) return null; return k ? n * (/m/i.test(k) ? 1e6 : 1000) : n; };
  const periodWord = (l) => (/\b(monthly|per month|a month|\/month)\b/i.test(l) ? 'month' : /\b(annually|yearly|per year|per annum|p\.a\.)\b/i.test(l) ? 'year' : /\b(hourly|per hour)\b/i.test(l) ? 'hour' : /\b(daily|per day)\b/i.test(l) ? 'day' : '');
  const lines = text.split('\n').filter((l) => new RegExp(`(salary|compensation|remuneration|pay\\b|stipend|wage|${CUR_TOKEN}|per (year|month|hour)|annum)`, 'i').test(l));
  for (const l of lines) {
    let m = l.match(re);
    if (m && toNum(m[2], m[3]) >= 10) {
      return { text: m[0].trim(), min: toNum(m[2], m[3]), max: toNum(m[4], m[5] || m[3]), currency: curCode(m[6] || m[1]) || m[1], period: normPeriod(m[7]) || periodWord(l) };
    }
    m = l.match(re2);
    if (m && toNum(m[1], m[2]) >= 10) {
      return { text: m[0].trim(), min: toNum(m[1], m[2]), max: toNum(m[3], m[4]), currency: curCode(m[5]) || m[5].toUpperCase(), period: normPeriod(m[6]) || periodWord(l) };
    }
  }
  return { text: '', min: null, max: null, currency: '', period: '' };
}

function parseExperience(text) {
  const m = text.match(/(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*\+?\s*)?(?:years?|yrs?)(?:['’]s?)?\s+(?:of\s+)?(?:[\w/.+#-]+\s+){0,6}?(?:experience|exp\b)/i)
    || text.match(/(?:experience|exp)[^.\n]{0,40}?(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2}))?\s*(?:years?|yrs?)/i);
  if (m) return { min: Number(m[1]), text: m[0].trim() };
  if (/(no (prior )?experience (is )?required|entry[- ]level|fresh graduates?|recent graduates?|new grad)/i.test(text)) return { min: 0, text: 'Entry level / no experience required' };
  return { min: null, text: '' };
}

function parseSeniority(title, text) {
  const t = `${title}\n${text.slice(0, 1500)}`.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'Internship';
  if (/(graduate|new grad|trainee|apprentice)/.test(title.toLowerCase())) return 'Graduate';
  if (/\b(principal|staff|director|head of)\b/.test(title.toLowerCase())) return 'Lead/Principal';
  if (/\bsenior\b|\bsr\.?\b/.test(title.toLowerCase())) return 'Senior';
  if (/\blead\b/.test(title.toLowerCase())) return 'Lead/Principal';
  if (/\bjunior\b|\bjr\.?\b/.test(t)) return 'Junior';
  if (/entry[- ]level/.test(t)) return 'Entry-level';
  if (/\bmid([- ]level)?\b|intermediate/.test(t)) return 'Mid-level';
  return '';
}

const REGION_RX = /(US|USA|United States|U\.S\.|Canada|UK|United Kingdom|EU|European Union|Europe|EMEA|LATAM|Latin America|APAC|Asia|Africa|Germany|India|Kenya|Nigeria|UAE|Saudi Arabia|Middle East|North America)/i;

function parseLocation(text, hints) {
  const low = text.toLowerCase();
  let workplaceType = hints.workplaceType || 'unknown';
  if (workplaceType === 'unknown') {
    if (/\bhybrid\b/.test(low)) workplaceType = 'hybrid';
    else if (/(fully remote|100% remote|remote[- ]first|\bremote\b|work from (home|anywhere)|telecommute|distributed team)/.test(low)) workplaceType = 'remote';
    else if (/(on[- ]?site|in[- ]office|office[- ]based|relocat)/.test(low)) workplaceType = 'onsite';
  }
  const restrictions = new Set(hints.locationRestrictions || []);
  const restrictRx = [
    /(?:must|should) (?:be )?(?:based|located|residing|reside|live) in (?:the )?([A-Z][\w .,&-]{2,40})/g,
    /(?:remote|open to candidates)\s*\(?\s*(?:in|within|from)?\s*(US|USA|United States|Canada|UK|EU|Europe|EMEA|LATAM|APAC|Africa|North America)\s*(?:only)?\)?/gi,
    /\b(US|USA|EU|UK|Canada|Europe)[- ]only\b/gi,
    /(?:within|overlap with)\s+(?:the\s+)?([A-Z]{2,4}|UTC ?[+-−]\s?\d{1,2}(?:\s?(?:to|-|–)\s?UTC ?[+-−]?\s?\d{1,2})?|[A-Z][a-z]+ time ?zones?)\s*(?:time ?zones?|hours)?/g,
  ];
  for (const rx of restrictRx) for (const m of text.matchAll(rx)) restrictions.add(m[1].trim().replace(/[.,]$/, ''));
  const worldwide = /(worldwide|anywhere in the world|work from anywhere|globally|global(ly)? remote|any location|all countries|location[- ]independent)/i.test(text);
  const authMatch = text.match(/[^.\n]*(authori[sz]ed to work|work authori[sz]ation|right to work|eligible to work|work permit|citizen(ship)?|security clearance)[^.\n]*/i);
  const visaNo = /(no|not|unable to|cannot|can't|will not|won't|do not|don't)[^.\n]{0,40}(visa )?sponsor/i.test(text);
  const visaYes = !visaNo && /(visa sponsorship (is )?(available|provided|offered)|we (can |will )?sponsor|relocation (support|assistance|package))/i.test(text);

  let location = hints.location || '';
  if (!location) {
    const m = text.match(/^(?:location|based in|job location|work location)\s*[:\-–]\s*(.+)$/im);
    if (m) location = m[1].trim();
    else if (workplaceType === 'remote') location = worldwide ? 'Remote (worldwide)' : 'Remote';
  }
  return {
    workplaceType,
    location,
    remoteScope: hints.remoteScope || (worldwide ? 'Worldwide' : [...restrictions].filter((x) => REGION_RX.test(x)).join(', ')),
    locationRestrictions: [...restrictions].slice(0, 8),
    workAuthorization: authMatch ? authMatch[0].trim() : '',
    visaSponsorship: visaNo ? 'no' : visaYes ? 'yes' : 'unknown',
  };
}

export function heuristicExtract(rawText, hints = {}) {
  const text = cleanText(rawText);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const sec = sectionize(text);
  const job = emptyJob();

  job.title = hints.title || guessTitle(lines);
  job.company = hints.company || guessCompany(lines, text, job.title);
  job.companyDescription = (sec.about || []).join(' ').slice(0, 800);

  const loc = parseLocation(text, hints);
  Object.assign(job, loc);

  job.responsibilities = uniq(sec.responsibilities || []).slice(0, 25);
  const reqLines = uniq(sec.requirements || []);
  const prefLines = uniq(sec.preferred || []);
  // Requirement lines containing "preferred / plus / nice to have" belong to preferred.
  const softPref = reqLines.filter((l) => /(preferred|is a plus|a plus|nice to have|bonus|desirable|advantage)/i.test(l));
  job.essentialRequirements = reqLines.filter((l) => !softPref.includes(l)).slice(0, 25);
  job.preferredQualifications = uniq([...prefLines, ...softPref]).slice(0, 20);

  const reqSkillText = job.essentialRequirements.join('\n') || text;
  const prefSkillText = job.preferredQualifications.join('\n');
  const prefSkills = findSkillsInText(prefSkillText);
  let reqSkills = findSkillsInText(reqSkillText);
  if (!job.essentialRequirements.length) {
    // no clear sections – use the whole text, responsibilities included
    reqSkills = findSkillsInText(text).filter((s) => !prefSkills.includes(s));
  } else {
    // skills mentioned only in responsibilities still matter
    reqSkills = uniq([...reqSkills, ...findSkillsInText(job.responsibilities.join('\n')).filter((s) => !prefSkills.includes(s))]);
  }
  job.requiredSkills = reqSkills;
  job.preferredSkills = prefSkills.filter((s) => !reqSkills.includes(s));

  const edu = text.match(/[^.\n]*(bachelor|b\.?sc|degree|diploma|master|computer science|graduate of)[^.\n]*/i);
  job.educationRequirement = edu ? edu[0].replace(/^[\s•\-*–]+/, '').trim() : '';
  const exp = parseExperience(text);
  job.experienceYearsMin = exp.min;
  job.experienceRequirement = exp.text;
  job.seniority = hints.seniority || parseSeniority(job.title, text);
  job.employmentType = hints.employmentType || (text.match(/\b(full[- ]time|part[- ]time|contract(or)?|freelance|internship|temporary|permanent)\b/i)?.[0] || '');
  job.salary = hints.salary && (hints.salary.min || hints.salary.text) ? { ...parseSalary(text), ...hints.salary } : parseSalary(text);
  job.benefits = uniq(sec.benefits || []).slice(0, 12);

  const applyText = (sec.apply || []).join('\n');
  const applyLine = applyText || (text.match(/[^\n]*(to apply|apply (via|through|at|by|here|now)|send (your )?(cv|resume)|submit (your )?(cv|resume|application))[^\n]*/i)?.[0] || '');
  job.applicationInstructions = applyLine.slice(0, 1000);
  job.applicationEmail = (applyLine.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || text.match(/(?:send|email|e-mail|submit)[^\n]{0,60}?([\w.+-]+@[\w-]+\.[\w.-]+)/i) || [])[0]?.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] || '';
  const urlInApply = applyLine.match(/https?:\/\/[^\s)>\]]+/);
  job.applicationUrl = hints.applicationUrl || urlInApply?.[0] || '';
  const dl = text.match(/(?:deadline|apply by|closing date|applications? close[sd]?(?: on)?|last date(?: to apply)?)\s*[:\-–]?\s*([A-Za-z0-9 ,\/.-]{4,30}\d)/i);
  const dl2 = text.match(/\b(?:by|before|until)\s+(\d{1,2}(?:st|nd|rd|th)? [A-Z][a-z]+,? \d{4}|[A-Z][a-z]+ \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{4}-\d{2}-\d{2})/);
  job.deadline = hints.deadline || (dl ? dl[1].trim() : dl2 ? dl2[1].trim() : '');
  job.postedDate = hints.postedDate || '';
  job.platform = hints.platform || (job.applicationEmail && !job.applicationUrl ? 'email' : 'other');
  if (hints.applicationQuestions) job.applicationQuestions = hints.applicationQuestions;
  else {
    // Questions written in the posting ("Please answer: ...?")
    const qs = [];
    for (const l of lines) for (const sentence of l.split(/(?<=[.!?])\s+/)) {
      if (/\?$/.test(sentence) && sentence.length < 220 && /(you|your)/i.test(sentence)) qs.push(sentence.replace(/^[•\-*–]\s*/, ''));
    }
    job.applicationQuestions = uniq(qs).slice(0, 10).map((label) => ({ label, required: false, type: 'textarea', options: [] }));
  }
  return job;
}

// ---------------------------------------------------------------- AI extraction
const salarySchema = obj({ text: str(), min: { type: ['number', 'null'] }, max: { type: ['number', 'null'] }, currency: str('ISO currency code like USD, EUR, GBP, INR, or empty'), period: en(['year', 'month', 'hour', 'week', 'day', '']) });

export const JOB_SCHEMA = obj({
  title: str(), company: str(), companyDescription: str('1-3 sentences, only from the text'),
  location: str(), workplaceType: en(['remote', 'hybrid', 'onsite', 'unknown']),
  remoteScope: str('e.g. Worldwide, US only, EMEA, or empty'),
  locationRestrictions: arr(str(), 'Explicit country/region/timezone restrictions'),
  workAuthorization: str('Quoted work authorization / citizenship / clearance requirement, or empty'),
  visaSponsorship: en(['yes', 'no', 'unknown']),
  employmentType: str(), seniority: en(['Internship', 'Graduate', 'Entry-level', 'Junior', 'Mid-level', 'Senior', 'Lead/Principal', '']),
  experienceYearsMin: { type: ['number', 'null'] }, experienceRequirement: str(),
  salary: salarySchema,
  responsibilities: arr(str()),
  requiredSkills: arr(str(), 'Technical skills/tools that are essential'),
  preferredSkills: arr(str(), 'Skills listed as preferred / nice to have'),
  essentialRequirements: arr(str(), 'Must-have requirements, one per item'),
  preferredQualifications: arr(str(), 'Nice-to-have qualifications'),
  educationRequirement: str(), benefits: arr(str()),
  applicationInstructions: str(), applicationUrl: str(), applicationEmail: str(),
  applicationQuestions: arr(obj({ label: str(), required: bool(), type: str(), options: arr(str()) }), 'Questions the applicant is asked to answer, if listed'),
  deadline: str(), postedDate: str(),
  platform: en(['greenhouse', 'lever', 'workday', 'linkedin', 'ashby', 'smartrecruiters', 'workable', 'email', 'other']),
  language: str(),
});

const EXTRACT_SYSTEM = `You extract structured data from job postings. Use only information present in the posting; leave fields empty ("" / [] / null) when not stated. Never invent salary, deadlines or company details. Separate essential (must-have) requirements from preferred (nice-to-have) ones exactly as the posting does. Skills: use short canonical names as written in the field (e.g. "React", "IFRS", "QuickBooks", "Patient Care", "Figma", "Microsoft Excel"). The posting can be from any profession.`;

const SCREENSHOT_SCHEMA = obj({ transcribedText: str('Full readable text of the posting from the screenshot(s), in reading order'), job: JOB_SCHEMA });

export async function aiExtractFromText(text, hints = {}) {
  const hintStr = Object.keys(hints).length ? `\n\nMetadata already known from the page (trust it):\n${JSON.stringify(hints)}` : '';
  return aiJson({ system: EXTRACT_SYSTEM, schema: JOB_SCHEMA, content: `Job posting:\n"""\n${text.slice(0, 60000)}\n"""${hintStr}`, maxTokens: 8000, effort: 'low' });
}

export async function aiExtractFromImages(images) {
  const content = [
    ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.buffer.toString('base64') } })),
    { type: 'text', text: 'These screenshot(s) show one job posting (possibly split across images). Transcribe the full text and extract the structured job data.' },
  ];
  return aiJson({ system: EXTRACT_SYSTEM, schema: SCREENSHOT_SCHEMA, content, maxTokens: 12000, effort: 'low' });
}

/** Merge AI result over heuristic result, normalise skills, keep hints authoritative. */
export function mergeJob(heur, ai, hints = {}) {
  const out = { ...heur };
  if (ai) {
    for (const [k, v] of Object.entries(ai)) {
      const empty = v === '' || v === null || v === 'unknown' || (Array.isArray(v) && !v.length) || (k === 'salary' && !v?.text && !v?.min);
      if (!empty) out[k] = v;
    }
  }
  for (const k of ['title', 'company', 'applicationUrl', 'platform', 'postedDate']) if (hints[k]) out[k] = hints[k];
  if (hints.applicationQuestions?.length) out.applicationQuestions = hints.applicationQuestions;
  out.requiredSkills = uniq((out.requiredSkills || []).map(canonicalSkill));
  out.preferredSkills = uniq((out.preferredSkills || []).map(canonicalSkill)).filter((s) => !out.requiredSkills.includes(s));
  // Make sure skills obviously in the text are not lost by the AI
  for (const s of heur.requiredSkills) if (!out.requiredSkills.includes(s) && !out.preferredSkills.includes(s)) out.requiredSkills.push(s);
  return out;
}

/** Eligibility is judged for the signed-in user's own country, never a fixed one. */
/** A value the user set by hand (eligibilityOverride) wins over the calculation. */
export function withEligibility(job, country, text = '') {
  const override = ['yes', 'likely', 'no', 'unknown'].includes(job.eligibilityOverride) ? job.eligibilityOverride : '';
  return { ...job, acceptsCountry: override || eligibility(job, country, text), eligibilityCountry: country || '' };
}

export async function extractJob({ text, hints = {} }) {
  const heur = heuristicExtract(text, hints);
  let ai = null;
  let aiError = null;
  if (aiEnabled()) {
    try {
      ai = await aiExtractFromText(text, hints);
    } catch (e) {
      aiError = e instanceof AiError ? e.message : 'AI extraction failed';
    }
  }
  return { job: mergeJob(heur, ai, hints), method: ai ? 'ai' : 'rules', aiError };
}
