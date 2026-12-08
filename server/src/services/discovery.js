// Job discovery from publicly accessible job APIs and company career boards.
// Only live listings returned by the sources are shown; stale/expired ones are filtered out.
import { htmlToText } from './textUtils.js';
import { findSkillsInText, profileSkillSet } from './skills.js';
import { parseSalary } from './jobExtract.js';
import { eligibility as geoEligibility, namedPlaces, isWorldwide, findCountry } from './geo.js';

const UA = 'ApplyMate-AI/1.0 (personal job search assistant)';
const cache = new Map();
const CACHE_MS = 30 * 60 * 1000;

async function getJson(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.data;
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  cache.set(url, { t: Date.now(), data });
  return data;
}

const toIso = (d) => { if (!d) return ''; const t = typeof d === 'number' ? new Date(d < 1e12 ? d * 1000 : d) : new Date(d); return Number.isNaN(t.getTime()) ? '' : t.toISOString(); };

function experienceGuess(title, text) {
  const t = `${title} ${text}`.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'Internship';
  if (/\b(senior|sr\.|staff|principal|lead)\b/.test(title.toLowerCase())) return 'Senior';
  if (/\b(junior|jr\.?|graduate|entry[- ]level|new grad|trainee)\b/.test(t)) return 'Entry / Junior';
  const m = t.match(/(\d{1,2})\+?\s*(?:years?|yrs?)/);
  if (m) return `${m[1]}+ years`;
  return 'Not stated';
}

function normalize(src, j) {
  const text = j.text || '';
  const loc = j.location || '';
  const sal = j.salary || (text ? parseSalary(text) : null);
  return {
    id: `${src}:${j.id}`,
    source: src,
    title: j.title,
    company: j.company,
    location: loc || (j.remote ? 'Remote' : 'Not stated'),
    remote: !!j.remote,
    salary: sal?.text || (sal?.min ? `${sal.currency || ''} ${sal.min}${sal.max && sal.max !== sal.min ? `–${sal.max}` : ''}${sal.period ? ` / ${sal.period}` : ''}`.trim() : ''),
    salaryMin: sal?.min || null,
    salaryCurrency: sal?.currency || '',
    experience: experienceGuess(j.title, text.slice(0, 3000)),
    deadline: j.deadline || '',
    postedAt: j.postedAt || '',
    url: j.url,
    tags: (j.tags || []).slice(0, 8),
    skills: findSkillsInText(`${j.title} ${(j.tags || []).join(' ')} ${text.slice(0, 4000)}`).slice(0, 10),
    category: j.category || '',
    snippet: text.slice(0, 400),
    description: text.slice(0, 20000),
  };
}

// ------------------------------------------------------------------ sources
const SOURCES = {
  remotive: {
    name: 'Remotive',
    async fetch(q) {
      const d = await getJson(`https://remotive.com/api/remote-jobs?limit=150${q ? `&search=${encodeURIComponent(q)}` : ''}`);
      return (d.jobs || []).map((j) => normalize('remotive', { id: j.id, title: j.title, company: j.company_name, location: j.candidate_required_location, remote: true, salary: j.salary ? { text: j.salary } : null, postedAt: toIso(j.publication_date), url: j.url, tags: j.tags, category: j.category, text: htmlToText(j.description) }));
    },
  },
  arbeitnow: {
    name: 'Arbeitnow',
    async fetch() {
      const d = await getJson('https://www.arbeitnow.com/api/job-board-api');
      return (d.data || []).map((j) => normalize('arbeitnow', { id: j.slug, title: j.title, company: j.company_name, location: j.remote ? `Remote${j.location ? ` (${j.location})` : ''}` : j.location, remote: j.remote, postedAt: toIso(j.created_at), url: j.url, tags: [...(j.tags || []), ...(j.job_types || [])], text: htmlToText(j.description) }));
    },
  },
  remoteok: {
    name: 'RemoteOK',
    async fetch() {
      const d = await getJson('https://remoteok.com/api');
      return (Array.isArray(d) ? d : []).filter((j) => j.id && j.position).map((j) => normalize('remoteok', { id: j.id, title: j.position, company: j.company, location: j.location || 'Worldwide', remote: true, salary: j.salary_min ? { min: j.salary_min, max: j.salary_max, currency: 'USD', period: 'year', text: `USD ${j.salary_min.toLocaleString()}–${(j.salary_max || j.salary_min).toLocaleString()} / year` } : null, postedAt: toIso(j.date || j.epoch), url: j.url, tags: j.tags, text: htmlToText(j.description) }));
    },
  },
  jobicy: {
    name: 'Jobicy',
    async fetch(q) {
      const d = await getJson(`https://jobicy.com/api/v2/remote-jobs?count=100${q ? `&tag=${encodeURIComponent(q)}` : ''}`);
      return (d.jobs || []).map((j) => normalize('jobicy', { id: j.id, title: j.jobTitle, company: j.companyName, location: j.jobGeo, remote: true, salary: j.annualSalaryMin ? { min: Number(j.annualSalaryMin), max: Number(j.annualSalaryMax) || null, currency: j.salaryCurrency || 'USD', period: 'year', text: `${j.salaryCurrency || 'USD'} ${Number(j.annualSalaryMin).toLocaleString()}${j.annualSalaryMax ? `–${Number(j.annualSalaryMax).toLocaleString()}` : ''} / year` } : null, postedAt: toIso(j.pubDate), url: j.url, tags: [].concat(j.jobIndustry || [], j.jobType || [], j.jobLevel || []), category: [].concat(j.jobIndustry || []).join(', '), text: htmlToText(j.jobDescription || j.jobExcerpt) }));
    },
  },
  himalayas: {
    name: 'Himalayas',
    async fetch() {
      const d = await getJson('https://himalayas.app/jobs/api?limit=100');
      return (d.jobs || []).map((j) => normalize('himalayas', { id: j.guid || j.applicationLink, title: j.title, company: j.companyName, location: (j.locationRestrictions || []).length ? j.locationRestrictions.join(', ') : 'Worldwide', remote: true, salary: j.minSalary ? { min: j.minSalary, max: j.maxSalary, currency: j.currency || 'USD', period: 'year', text: `${j.currency || 'USD'} ${j.minSalary.toLocaleString()}${j.maxSalary ? `–${j.maxSalary.toLocaleString()}` : ''} / year` } : null, postedAt: toIso(j.pubDate), deadline: toIso(j.expiryDate), url: j.applicationLink, tags: [...(j.categories || []), ...(j.seniority || [])], text: htmlToText(j.description || j.excerpt) }));
    },
  },
};

async function greenhouseBoard(token) {
  const d = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`);
  return (d.jobs || []).map((j) => {
    const loc = j.location?.name || '';
    return normalize(`greenhouse`, { id: `${token}-${j.id}`, title: j.title, company: d.meta?.name || token, location: loc, remote: /remote/i.test(loc), postedAt: toIso(j.first_published || j.updated_at), url: j.absolute_url, text: htmlToText(j.content ? j.content.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') : '') });
  });
}

async function leverBoard(company) {
  const d = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`);
  return (Array.isArray(d) ? d : []).map((j) => {
    const loc = j.categories?.location || '';
    return normalize('lever', { id: `${company}-${j.id}`, title: j.text, company, location: loc, remote: j.workplaceType === 'remote' || /remote/i.test(loc), salary: j.salaryRange ? { min: j.salaryRange.min, max: j.salaryRange.max, currency: j.salaryRange.currency, period: j.salaryRange.interval, text: `${j.salaryRange.currency} ${j.salaryRange.min}–${j.salaryRange.max} / ${j.salaryRange.interval}` } : null, postedAt: toIso(j.createdAt), url: j.hostedUrl, tags: [j.categories?.team, j.categories?.commitment].filter(Boolean), text: j.descriptionPlain || '' });
  });
}

export const SOURCE_LIST = Object.entries(SOURCES).map(([id, s]) => ({ id, name: s.name }));

// ------------------------------------------------------------------ filtering & ranking (per user)
export const CATEGORY_LIST = [
  ['software', 'Software & IT', /(software|developer|programmer|front[- ]?end|back[- ]?end|full[- ]?stack|mobile|devops|\bsre\b|web|engineer.*(software|platform|cloud)|\bqa\b|tester|testing|sdet|it support|system administrator)/i],
  ['data', 'Data & analytics', /(\bdata\b|analytics|\banalyst\b|business intelligence|\bbi\b|statistic|machine learning)/i],
  ['design', 'Design', /(design|\bux\b|\bui\b|graphic|creative|illustrat)/i],
  ['marketing', 'Marketing & communications', /(marketing|\bseo\b|content|social media|brand|growth|communications|copywrit|public relations)/i],
  ['sales', 'Sales & business development', /(sales|account executive|business development|\bsdr\b|\bbdr\b|account manager)/i],
  ['finance', 'Accounting & finance', /(accountant|accounting|finance|financial|bookkeep|audit|\btax\b|payroll|controller)/i],
  ['healthcare', 'Healthcare', /(nurse|nursing|medical|clinical|health|pharm|physician|doctor|therapist|midwife|laborator)/i],
  ['education', 'Education & training', /(teacher|tutor|teaching|education|instructor|curriculum|lecturer|trainer)/i],
  ['hr', 'HR & recruiting', /(\bhr\b|human resources|recruit|talent|people (ops|operations|partner))/i],
  ['support', 'Customer support', /(support|customer (service|success|experience)|help ?desk)/i],
  ['operations', 'Operations & admin', /(operations|project manager|program manager|administrat|assistant|office manager|logistics|supply chain|procurement)/i],
  ['legal', 'Legal & compliance', /(legal|lawyer|paralegal|compliance|counsel)/i],
  ['security', 'Security', /(security|cyber|\bsoc\b)/i],
];
const CATEGORY_RX = Object.fromEntries(CATEGORY_LIST.map(([id, , rx]) => [id, rx]));
export const REGION_LIST = [['eligible', 'Open to my country'], ['worldwide', 'Worldwide'], ['Africa', 'Africa'], ['Europe', 'Europe'], ['Middle East', 'Middle East'], ['Asia', 'Asia'], ['North America', 'North America'], ['Latin America', 'Latin America'], ['Oceania', 'Oceania']];
const REGION_ALIASES = { Europe: ['Europe', 'EU', 'EMEA'], Africa: ['Africa', 'EMEA'], 'Middle East': ['Middle East', 'EMEA'], Asia: ['Asia', 'APAC'], Oceania: ['Oceania', 'APAC'], 'North America': ['North America', 'Americas'], 'Latin America': ['LATAM', 'Americas'] };
function inRegion(j, region) {
  if (region === 'eligible') return ['yes', 'likely'].includes(j.eligibility);
  if (region === 'worldwide') return isWorldwide(j.location);
  const places = namedPlaces(j.location || '');
  return places.regions.some((r) => (REGION_ALIASES[region] || [region]).includes(r)) || places.countries.some((c) => findCountry(c)?.region === region);
}

const STOP = new Set(['junior', 'senior', 'sr', 'jr', 'graduate', 'entry', 'level', 'lead', 'intern', 'internship', 'trainee', 'the', 'and', 'of', 'for', 'in', 'to', 'with', 'mid', 'remote', 'ii', 'iii', 'i', 'principal', 'staff', 'head', 'f', 'm', 'd', 'w', 'x']);
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(?<=[a-z]{3})s$/, '');
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w && !STOP.has(w)).map(stem);

/** How relevant a listing is to THIS user's own target roles, past titles and skills (never anyone else's). */
export function relevanceFor(j, profile) {
  if (!profile) return { score: 0, matchedSkills: [], matchedRole: '' };
  const title = new Set(words(j.title));
  const roles = [...(profile.preferences?.targetRoles || []).map((r) => [r, 1]), ...(profile.experience || []).map((e) => [e.title, 0.6])];
  let best = 0; let matchedRole = '';
  for (const [role, w] of roles) {
    const rw = words(role);
    if (!rw.length) continue;
    const share = rw.filter((x) => title.has(x)).length / rw.length;
    const sc = (share >= 0.99 ? 30 : share >= 0.5 ? 18 : 0) * w;
    if (sc > best) { best = sc; matchedRole = role; }
  }
  const mine = profileSkillSet(profile);
  const matchedSkills = j.skills.filter((s) => mine.has(s));
  return { score: Math.round(best + Math.min(24, matchedSkills.length * 4)), matchedSkills, matchedRole };
}

const hasProfileSignal = (p) => !!p && ((p.preferences?.targetRoles || []).length > 0 || profileSkillSet(p).size > 0 || (p.experience || []).length > 0);
const LEVEL_OK = {
  internship: (e) => e === 'Internship',
  junior: (e) => e === 'Entry / Junior' || /^[0-2]\+ years$/.test(e) || e === 'Not stated',
  entry: (e) => e === 'Entry / Junior' || /^[0-2]\+ years$/.test(e) || e === 'Not stated',
  mid: (e) => /^[2-5]\+ years$/.test(e) || e === 'Not stated',
  experienced: (e) => /^([3-9]|1\d)\+ years$/.test(e) || e === 'Senior' || e === 'Not stated',
  senior: (e) => e === 'Senior' || /^([5-9]|1\d)\+ years$/.test(e),
};

/**
 * Live listings for one user. `profile` is the signed-in user's own profile: it decides eligibility (their country),
 * relevance (their roles/skills) and ranking (their preferences). With `relevantOnly`, unrelated listings are hidden.
 */
export async function discoverJobs({ q = '', sources, remoteOnly = false, regions = [], levels = [], categories = [], salaryMin = null, maxAgeDays = 45, watchlist = {}, profile = null, relevantOnly = true } = {}) {
  const chosen = (sources?.length ? sources : Object.keys(SOURCES)).filter((s) => SOURCES[s]);
  const tasks = chosen.map((s) => SOURCES[s].fetch(q).then((jobs) => ({ s, jobs })).catch((e) => ({ s, error: e.message })));
  for (const t of watchlist.greenhouse || []) tasks.push(greenhouseBoard(t).then((jobs) => ({ s: `greenhouse:${t}`, jobs })).catch((e) => ({ s: `greenhouse:${t}`, error: e.message })));
  for (const t of watchlist.lever || []) tasks.push(leverBoard(t).then((jobs) => ({ s: `lever:${t}`, jobs })).catch((e) => ({ s: `lever:${t}`, error: e.message })));
  const results = await Promise.all(tasks);

  const errors = results.filter((r) => r.error).map((r) => ({ source: r.s, error: r.error }));
  const now = Date.now();
  const country = profile?.personal?.country || '';
  let jobs = results.flatMap((r) => r.jobs || []);
  const total = jobs.length;
  // Never show stale or expired listings as active.
  jobs = jobs.filter((j) => {
    if (j.deadline && new Date(j.deadline).getTime() < now) return false;
    if (j.postedAt && now - new Date(j.postedAt).getTime() > maxAgeDays * 86400000) return false;
    if (!j.postedAt && !j.deadline) return false; // cannot verify freshness
    return j.url && j.title;
  });
  jobs = jobs.map((j) => ({
    ...j,
    eligibility: geoEligibility(j.remote ? { workplaceType: 'remote', location: '', remoteScope: j.location } : { workplaceType: 'onsite', location: j.location }, country, ''),
    eligibilityCountry: country,
    relevance: relevanceFor(j, profile),
  }));
  if (q) {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    jobs = jobs.filter((j) => ws.every((w) => `${j.title} ${j.company} ${j.tags.join(' ')} ${j.skills.join(' ')} ${j.description}`.toLowerCase().includes(w)));
  } else if (relevantOnly && !categories.length && hasProfileSignal(profile)) {
    jobs = jobs.filter((j) => j.relevance.score > 0);
  }
  if (remoteOnly) jobs = jobs.filter((j) => j.remote);
  if (regions.length) jobs = jobs.filter((j) => regions.some((r) => inRegion(j, r)));
  if (categories.length) jobs = jobs.filter((j) => categories.some((c) => CATEGORY_RX[c]?.test(`${j.title} ${j.category} ${j.tags.join(' ')}`)));
  if (levels.length) jobs = jobs.filter((j) => levels.some((l) => LEVEL_OK[l]?.(j.experience)));
  if (salaryMin) jobs = jobs.filter((j) => !j.salaryMin || j.salaryMin >= salaryMin);

  // de-duplicate (same company + title)
  const seen = new Set();
  jobs = jobs.filter((j) => { const k = `${j.company}|${j.title}`.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });

  // Rank by the user's own situation: can apply from their country, relevance, their preferred work modes/levels/currencies, recency.
  const pref = profile?.preferences || {};
  const wantLevels = pref.levels || [];
  const ELIG = { yes: 30, likely: 20, unknown: 5, no: -25 };
  const rank = (j) => (ELIG[j.eligibility] ?? 0) + j.relevance.score
    + (j.remote && (pref.workModes || []).includes('remote') ? 8 : 0)
    + (j.salaryCurrency && (pref.currencies || []).includes(j.salaryCurrency) ? 5 : 0)
    + (wantLevels.length ? (wantLevels.some((l) => LEVEL_OK[l]?.(j.experience) && j.experience !== 'Not stated') ? 8 : j.experience === 'Senior' && !wantLevels.some((l) => ['senior', 'experienced'].includes(l)) ? -15 : 0) : 0)
    + Math.max(0, 10 - (now - new Date(j.postedAt || now).getTime()) / (3 * 86400000));
  jobs.sort((a, b) => rank(b) - rank(a));
  return { jobs: jobs.slice(0, 200), total, errors, fetchedAt: new Date().toISOString(), country };
}

export function __setCache(url, data) { cache.set(url, { t: Date.now(), data }); }
