// Uploaded CV → structured data → proposed profile changes (conflicts are never auto-applied).
import mammoth from 'mammoth';
import { findSkillsInText, canonicalSkill, skillInfo, profileSkillSet } from './skills.js';
import { aiEnabled, aiJson, obj, str, arr, AiError } from './ai.js';
import { cleanText, similarity } from './textUtils.js';
import { newId } from '../db.js';

export async function fileToText(buffer, filename, mime) {
  const name = (filename || '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    // Loaded on first use: the PDF reader pulls in a native canvas module, which the rest of the API never needs.
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const r = await parser.getText();
      return cleanText(r.text);
    } finally {
      await parser.destroy?.();
    }
  }
  if (name.endsWith('.docx') || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const r = await mammoth.extractRawText({ buffer });
    return cleanText(r.value);
  }
  if (name.endsWith('.txt') || name.endsWith('.md') || (mime || '').startsWith('text/')) return cleanText(buffer.toString('utf8'));
  throw new Error('Unsupported file type. Upload a PDF, DOCX or TXT file.');
}

const CV_SCHEMA = obj({
  personal: obj({ fullName: str(), email: str(), phone: str(), location: str(), linkedin: str(), github: str(), portfolio: str() }),
  summary: str(),
  education: arr(obj({ institution: str(), degree: str(), field: str(), startDate: str('YYYY-MM or YYYY or empty'), endDate: str('YYYY-MM or YYYY or empty'), details: str() })),
  experience: arr(obj({ company: str(), title: str(), location: str(), startDate: str('YYYY-MM or empty'), endDate: str('YYYY-MM, empty if current'), current: { type: 'boolean' }, bullets: arr(str()) })),
  skills: arr(str()),
  projects: arr(obj({ name: str(), technologies: arr(str()), description: str(), bullets: arr(str()), url: str() })),
  certifications: arr(obj({ name: str(), issuer: str(), date: str() })),
  languages: arr(obj({ name: str(), proficiency: str() })),
});


const MONTHS = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12' };
const DATE_RE = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4})`;
const RANGE_RE = new RegExp(`(${DATE_RE})\\s*(?:-|–|—|to)\\s*(${DATE_RE}|present|current|now|ongoing)`, 'i');

/** "Mar 2025" → "2025-03", "03/2025" → "2025-03", "2025" → "2025"; '' when not a date. */
export function normDate(v) {
  const t = String(v || '').trim().toLowerCase();
  let m = t.match(/^([a-z]{3,4})[a-z]*\.?\s+(\d{4})$/);
  if (m && MONTHS[m[1]] ) return `${m[2]}-${MONTHS[m[1]]}`;
  m = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})$/);
  return m ? m[1] : '';
}

const HEADINGS = {
  experience: /^(work |professional |relevant )?(experience|employment( history)?|work history)$/i,
  education: /^(education|academic background|education & training)$/i,
  other: /^(skills|technical skills|projects|personal projects|certifications?|languages|summary|profile|about me|references|awards|interests|volunteer( experience)?|contact)$/i,
};

function sections(text) {
  const out = { experience: [], education: [] };
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.replace(/[:\s]+$/, '');
    if (h.length < 40) {
      if (HEADINGS.experience.test(h)) { cur = 'experience'; continue; }
      if (HEADINGS.education.test(h)) { cur = 'education'; continue; }
      if (HEADINGS.other.test(h)) { cur = null; continue; }
    }
    if (cur) out[cur].push(line);
  }
  return out;
}

function splitTitleCompany(line) {
  const l = line.replace(RANGE_RE, '').replace(/[|,–—-]\s*$/, '').trim();
  const m = l.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i) || l.match(/^(.+?)\s+[|–—]\s+(.+)$/) || l.match(/^(.+?)\s+-\s+(.+)$/) || l.match(/^(.+?),\s+(.+)$/);
  return m ? { title: m[1].trim(), company: m[2].trim() } : null;
}

/** Conservative rule-based reading of experience entries: only entries with a clear date range and "Title – Company" line. */
export function parseExperience(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const r = lines[i].match(RANGE_RE);
    if (!r) continue;
    let tc = splitTitleCompany(lines[i]);
    if (!tc && i > 0) tc = splitTitleCompany(lines[i - 1]);
    if (!tc && i > 1) { const a = lines[i - 2]; const b = lines[i - 1]; if (!/^[•*-]/.test(a) && !/^[•*-]/.test(b)) tc = { title: a, company: b }; }
    if (!tc) continue;
    const current = /present|current|now|ongoing/i.test(r[2]);
    const bullets = [];
    for (let j = i + 1; j < lines.length && /^[•*▪◦-]\s*/.test(lines[j]); j++) bullets.push(lines[j].replace(/^[•*▪◦-]\s*/, '').trim());
    out.push({ title: tc.title, company: tc.company, location: '', startDate: normDate(r[1]), endDate: current ? '' : normDate(r[2]), current, bullets });
  }
  return out;
}

const DEGREE_RE = /\b(b\.?sc|bachelor(?:'s)?|b\.?a\.?|b\.?eng|m\.?sc|master(?:'s)?|mba|ph\.?d|diploma|associate(?:'s)?)\b[^,\n]*/i;
const INST_RE = /[^,\n|–—]*\b(university|college|school|institute|academy|polytechnic)\b[^,\n|–—]*/i;

export function parseEducation(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const inst = lines[i].match(INST_RE);
    if (!inst) continue;
    const ctx = [lines[i - 1] || '', lines[i], lines[i + 1] || ''].join(' | ');
    const deg = (lines[i].match(DEGREE_RE) || (lines[i - 1] || '').match(DEGREE_RE))?.[0] || '';
    const degree = deg.replace(/\s+(in|of)\s+.*$/i, '').replace(INST_RE, '').trim();
    const field = (deg.match(/\b(?:in|of)\s+([A-Za-z &]+?)(?:\s*[,|(]|$)/) || [])[1]?.trim() || '';
    const years = [...ctx.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => m[0]);
    const r = ctx.match(RANGE_RE);
    out.push({
      institution: inst[0].replace(DEGREE_RE, '').replace(/^[\s,–—-]+|[\s,–—-]+$/g, '').trim(),
      degree: degree.replace(/[,\s]+$/, ''), field,
      startDate: r ? normDate(r[1]) : '', endDate: r ? (/present|current/i.test(r[2]) ? '' : normDate(r[2])) : years.length === 1 ? years[0] : '',
      location: '', details: '',
    });
  }
  return out;
}

export function heuristicCv(text) {
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] || '';
  const phone = text.match(/(\+?\d[\d\s().-]{7,}\d)/)?.[0]?.trim() || '';
  const linkedin = text.match(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+\/?/i)?.[0] || '';
  const github = text.match(/(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/?/i)?.[0] || '';
  const urls = [...text.matchAll(/https?:\/\/[^\s)]+/g)].map((m) => m[0]).filter((u) => !/linkedin|github/i.test(u));
  const langs = ['English', 'Amharic', 'Arabic', 'French', 'Oromo', 'Afaan Oromo', 'Tigrinya', 'Somali', 'German', 'Spanish'].filter((l) => new RegExp(`\\b${l}\\b`, 'i').test(text));
  const certs = text.split('\n').filter((l) => /(certificat|certified|certification)/i.test(l) && l.length < 140 && !/^certifications?:?$/i.test(l.trim())).map((name) => ({ name: name.replace(/^[•\-*]\s*/, '').trim(), issuer: '', date: '' }));
  const norm = (u) => (u && !/^https?:/i.test(u) ? `https://${u}` : u);
  const sec = sections(text);
  return {
    personal: { fullName: '', email, phone, location: '', linkedin: norm(linkedin), github: norm(github), portfolio: urls[0] || '' },
    summary: '', education: parseEducation(sec.education), experience: parseExperience(sec.experience), projects: [],
    skills: findSkillsInText(text).filter((s) => !['Communication', 'Teamwork', 'Problem Solving'].includes(s)),
    certifications: certs,
    languages: langs.map((name) => ({ name, proficiency: '' })),
  };
}

export async function extractCv(text) {
  if (aiEnabled()) {
    try {
      const r = await aiJson({
        system: 'Extract the CV content exactly as written. Do not infer or add anything not present. Use empty strings/arrays for missing data.',
        schema: CV_SCHEMA,
        content: `CV text:\n"""\n${text.slice(0, 60000)}\n"""`,
        maxTokens: 12000,
        effort: 'low',
      });
      // keep heuristically-detected contact info if the model missed it
      const h = heuristicCv(text);
      for (const k of Object.keys(h.personal)) if (!r.personal[k] && h.personal[k]) r.personal[k] = h.personal[k];
      return { data: r, method: 'ai' };
    } catch (e) {
      return { data: heuristicCv(text), method: 'rules', aiError: e instanceof AiError ? e.message : 'AI parsing failed' };
    }
  }
  return { data: heuristicCv(text), method: 'rules' };
}

const normVal = (v) => String(v || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[\s/+()-]/g, '');

/** Build a list of proposed changes; nothing is applied until the user approves each one. */
export function diffProfile(profile, cv, sourceName) {
  const changes = [];
  const add = (c) => changes.push({ id: newId(), source: sourceName, createdAt: new Date().toISOString(), ...c });

  const labels = { fullName: 'Full name', email: 'Email', phone: 'Phone', location: 'Location', linkedin: 'LinkedIn', github: 'GitHub', portfolio: 'Portfolio' };
  for (const [k, label] of Object.entries(labels)) {
    const inc = cv.personal?.[k];
    const cur = profile.personal?.[k];
    if (!inc) continue;
    if (!cur) add({ section: 'personal', type: 'new', label: `${label} (missing in profile)`, field: k, current: '', incoming: inc });
    else if (normVal(cur) !== normVal(inc) && !(k === 'location' && similarity(cur, inc) > 0.5)) add({ section: 'personal', type: 'conflict', label, field: k, current: cur, incoming: inc });
  }
  if (cv.summary && !profile.summary) add({ section: 'summary', type: 'new', label: 'Professional summary', current: '', incoming: cv.summary });

  const mine = profileSkillSet(profile);
  for (const s of cv.skills || []) {
    const c = canonicalSkill(s);
    if (mine.has(c)) continue;
    add({ section: 'skills', type: 'new', label: `Skill: ${c}`, incoming: c, category: skillInfo(c)?.category && !['Soft Skills', 'Domain'].includes(skillInfo(c).category) ? skillInfo(c).category : 'Other' });
  }

  for (const e of cv.experience || []) {
    const match = (profile.experience || []).find((x) => similarity(x.company, e.company) >= 0.6);
    if (!match) { add({ section: 'experience', type: 'new', label: `Experience: ${e.title} at ${e.company}`, incoming: e }); continue; }
    for (const [k, label] of [['title', 'Job title'], ['startDate', 'Start date'], ['endDate', 'End date']]) {
      if (!e[k]) continue;
      if (!match[k]) add({ section: 'experience', type: 'new', label: `${match.company}: ${label} (missing)`, targetId: match.id, field: k, current: '', incoming: e[k] });
      else if (normVal(match[k]) !== normVal(e[k]) && !(k === 'title' && similarity(match[k], e[k]) > 0.6)) add({ section: 'experience', type: 'conflict', label: `${match.company}: ${label}`, targetId: match.id, field: k, current: match[k], incoming: e[k] });
    }
    const newBullets = (e.bullets || []).filter((b) => !(match.bullets || []).some((x) => similarity(x, b) > 0.6));
    if (newBullets.length) add({ section: 'experience', type: 'new', label: `${match.company}: ${newBullets.length} description point(s) from your CV`, targetId: match.id, field: 'bullets', current: match.bullets, incoming: newBullets });
  }

  for (const e of cv.education || []) {
    const match = (profile.education || []).find((x) => similarity(x.institution, e.institution) >= 0.5);
    if (!match) { add({ section: 'education', type: 'new', label: `Education: ${e.degree || e.field} – ${e.institution}`, incoming: e }); continue; }
    for (const [k, label] of [['degree', 'Degree'], ['field', 'Field of study'], ['startDate', 'Start date'], ['endDate', 'Graduation date']]) {
      if (!e[k]) continue;
      if (!match[k]) add({ section: 'education', type: 'new', label: `${match.institution}: ${label} (missing)`, targetId: match.id, field: k, current: '', incoming: e[k] });
      else if (normVal(match[k]) !== normVal(e[k]) && similarity(match[k], e[k]) < 0.6) add({ section: 'education', type: 'conflict', label: `${match.institution}: ${label}`, targetId: match.id, field: k, current: match[k], incoming: e[k] });
    }
  }

  for (const p of cv.projects || []) {
    const match = (profile.projects || []).find((x) => similarity(x.name, p.name) >= 0.5);
    if (!match) add({ section: 'projects', type: 'new', label: `Project: ${p.name}`, incoming: p });
    else {
      const newTech = (p.technologies || []).filter((t) => !(match.technologies || []).some((m) => canonicalSkill(m) === canonicalSkill(t)));
      if (newTech.length) add({ section: 'projects', type: 'new', label: `${match.name}: technologies ${newTech.join(', ')}`, targetId: match.id, field: 'technologies', incoming: newTech });
      if (p.url && !match.githubUrl && !match.liveUrl) add({ section: 'projects', type: 'new', label: `${match.name}: link`, targetId: match.id, field: /github/i.test(p.url) ? 'githubUrl' : 'liveUrl', current: '', incoming: p.url });
    }
  }
  for (const c of cv.certifications || []) {
    if (!(profile.certifications || []).some((x) => similarity(x.name, c.name) > 0.6)) add({ section: 'certifications', type: 'new', label: `Certification: ${c.name}`, incoming: c });
  }
  for (const l of cv.languages || []) {
    const m = (profile.languages || []).find((x) => x.name.toLowerCase() === l.name.toLowerCase());
    if (!m) add({ section: 'languages', type: 'new', label: `Language: ${l.name}`, incoming: l });
    else if (l.proficiency && !m.proficiency) add({ section: 'languages', type: 'new', label: `${l.name}: proficiency`, targetId: m.id, field: 'proficiency', current: '', incoming: l.proficiency });
  }
  return changes;
}

/** Apply one approved change to the profile (returns the mutated profile). */
export function applyChange(profile, ch) {
  const byId = (list) => (list || []).find((x) => x.id === ch.targetId);
  switch (ch.section) {
    case 'personal': profile.personal[ch.field] = ch.incoming; break;
    case 'summary': profile.summary = ch.incoming; break;
    case 'skills': {
      const cat = ch.category || 'Other';
      profile.skills[cat] = [...(profile.skills[cat] || []), ch.incoming];
      break;
    }
    case 'experience':
      if (ch.targetId) {
        const t = byId(profile.experience);
        if (!t) break;
        if (ch.field === 'bullets') t.bullets = [...(t.bullets || []), ...ch.incoming];
        else { t[ch.field] = ch.incoming; if (ch.field === 'endDate' && ch.incoming) t.current = false; }
      } else profile.experience.push({ id: newId(), industry: '', skills: findSkillsInText(`${ch.incoming.title} ${(ch.incoming.bullets || []).join(' ')}`), ...ch.incoming });
      break;
    case 'education':
      if (ch.targetId) { const t = byId(profile.education); if (t) t[ch.field] = ch.incoming; } else profile.education.push({ id: newId(), status: '', location: '', ...ch.incoming });
      break;
    case 'projects':
      if (ch.targetId) {
        const t = byId(profile.projects);
        if (!t) break;
        if (ch.field === 'technologies') t.technologies = [...(t.technologies || []), ...ch.incoming];
        else t[ch.field] = ch.incoming;
      } else {
        const p = ch.incoming;
        profile.projects.push({ id: newId(), name: p.name, role: '', technologies: p.technologies || [], description: p.description || '', bullets: p.bullets || [], githubUrl: /github/i.test(p.url || '') ? p.url : '', liveUrl: /github/i.test(p.url || '') ? '' : p.url || '', screenshots: [] });
      }
      break;
    case 'certifications': profile.certifications.push({ id: newId(), url: '', ...ch.incoming }); break;
    case 'languages':
      if (ch.targetId) { const t = byId(profile.languages); if (t) t[ch.field] = ch.incoming; } else profile.languages.push({ id: newId(), ...ch.incoming });
      break;
    default: break;
  }
  return profile;
}
