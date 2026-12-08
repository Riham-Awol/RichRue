// Deterministic, explainable job ↔ profile matching. Claude (when available) adds a written
// explanation on top, but the score itself is computed here so it is consistent and auditable.
import { canonicalSkill, skillInfo, profileSkillSet, relatedSkills, findSkillsInText } from './skills.js';
import { aiEnabled, aiJson, obj, str, arr, FACTS_RULES, AiError } from './ai.js';
import { similarity } from './textUtils.js';
import { eligibility } from './geo.js';

const isSoft = (s) => ['Soft Skills', 'Professional Skills'].includes(skillInfo(s)?.category);
const isDomain = (s) => skillInfo(s)?.category === 'Domain';

function monthsBetween(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  if (!ya || !yb) return 0;
  return Math.max(0, (yb - ya) * 12 + ((mb || 12) - (ma || 1)) + 1);
}

export function experienceSummary(profile) {
  const now = new Date();
  const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let months = 0;
  const undated = [];
  for (const e of profile.experience || []) {
    if (e.startDate) months += monthsBetween(e.startDate, e.current ? nowStr : e.endDate || e.startDate);
    else undated.push(`${e.title} at ${e.company}`);
  }
  return { months, undated };
}

const customSkills = (profile) => Object.values(profile.skills || {}).flat().filter((x) => !skillInfo(x));
function expSkills(e, extra) {
  return new Set([...(e.skills || []).map(canonicalSkill), ...findSkillsInText(`${e.title}\n${(e.bullets || []).join('\n')}`, extra)]);
}
function projSkills(p, extra) {
  return new Set([...(p.technologies || []).map(canonicalSkill), ...findSkillsInText(`${p.description}\n${p.problem || ''}\n${(p.bullets || []).join('\n')}`, extra)]);
}

// ---- education: levels and field families (profession-neutral)
const LEVELS = [
  ['doctorate', /(ph\.?d|doctor(ate)? of|doctoral|\bmd\b|dphil)/i, 5],
  ['master', /(master|\bmsc\b|m\.sc|\bma\b|\bmba\b|m\.eng|postgraduate|mph)/i, 4],
  ['bachelor', /(bachelor|\bbsc\b|b\.sc|\bba\b|\bbeng\b|b\.eng|\bbs\b|undergraduate|\bdegree\b|\bllb\b|\bmbbs\b|\bbpharm\b)/i, 3],
  ['diploma', /(diploma|associate|certificate|\btvet\b|level [ivx]+)/i, 2],
  ['secondary', /(high school|secondary|grade 12|a-level|matric)/i, 1],
];
export function educationLevel(e) {
  const t = `${e.level || ''} ${e.degree || ''}`;
  for (const [name, rx, n] of LEVELS) if (rx.test(t)) return { name, n };
  return { name: e.institution ? 'unspecified' : 'none', n: e.institution ? 3 : 0 };
}
const FIELDS = {
  technology: /(computer|software|information (technology|systems|science)|\bit\b|computing|data science|cyber)/i,
  accounting: /(accounting|accountancy|finance|financial|economics|commerce|banking|audit)/i,
  health: /(medicine|medical|nursing|health|pharmac|midwif|laboratory|biomedical|clinical|dentist|physiotherap|anesthesi)/i,
  design: /(design|fine arts?|visual arts?|architecture|multimedia|animation)/i,
  engineering: /(engineering|civil|mechanical|electrical|chemical engineering)/i,
  business: /(business|management|administration|marketing|human resource|logistics|supply chain|procurement)/i,
  education: /(education|pedagog|teaching)/i,
  law: /(\blaw\b|legal|\bllb\b|jurisprudence)/i,
  science: /(biology|chemistry|physics|mathematics|statistics|agricultur)/i,
  social: /(sociology|psychology|social work|development studies|political science|journalism|communication)/i,
};
const familiesOf = (t) => Object.entries(FIELDS).filter(([, rx]) => rx.test(t)).map(([k]) => k);

function educationFit(job, profile) {
  const req = `${job.educationRequirement || ''} ${(job.essentialRequirements || []).filter((l) => /degree|bachelor|master|diploma|graduate|qualification|ph\.?d|certif/i.test(l)).join(' ')}`.trim();
  const edus = profile.education || [];
  const best = edus.map((e) => ({ e, lvl: educationLevel(e) })).sort((a, b) => b.lvl.n - a.lvl.n)[0];
  const label = best ? [best.e.degree || best.e.level, best.e.field].filter(Boolean).join(' in ') || best.e.institution : '';
  if (!req) return { score: 85, status: 'not specified', note: 'No specific education requirement found.' };
  const needLevel = /(ph\.?d|doctorate)/i.test(req) ? 5 : /(master|msc|m\.sc|mba|postgraduate)/i.test(req) && !/(bachelor|or equivalent)/i.test(req) ? 4 : /(bachelor|degree|bsc|b\.sc|ba\b|graduate)/i.test(req) ? 3 : /(diploma|certificate)/i.test(req) ? 2 : 0;
  const reqFams = familiesOf(req);
  const anyField = !reqFams.length || /(any (field|discipline)|related field|or equivalent|similar field)/i.test(req);
  if (!best) return { score: needLevel ? 30 : 70, status: needLevel ? 'below' : 'unclear', note: needLevel ? 'The role asks for a formal qualification; add your education to your profile if you have one.' : 'Check the education requirement against your background.' };
  const myFams = familiesOf(edus.map((e) => `${e.field} ${e.degree}`).join(' '));
  const fieldOk = anyField || reqFams.some((f) => myFams.includes(f));
  const studying = best.e.status === 'current' || best.e.current;
  const levelOk = best.lvl.n >= needLevel || needLevel === 0;
  const where = best.e.institution ? ` from ${best.e.institution}` : '';
  if (levelOk && fieldOk && !studying) return { score: 100, status: 'meets', note: `Your ${label}${where} matches the education requirement.` };
  if (levelOk && fieldOk && studying) return { score: 75, status: 'partial', note: `You are currently studying ${label}${where}; check whether students or final-year candidates are accepted.` };
  if (!levelOk) return { score: 45, status: 'partial', note: `The role asks for a higher qualification than the ${label} listed in your profile.` };
  return { score: 55, status: 'partial', note: `The role asks for a background in ${reqFams.join(' / ')}; your education is in ${[...new Set(edus.map((e) => e.field).filter(Boolean))].join(', ') || 'another field'}. Transferable experience can still count.` };
}

// ---- role & priorities (from the user's own preferences)
const STOP = new Set(['jobs', 'job', 'positions', 'position', 'roles', 'role', 'opportunities', 'opportunity', 'and', 'or', 'the', 'in', 'of', 'for', 'with', 'related', 'companies', 'company', 'hiring', 'paying', 'technology', 'work', 'based', 'local', 'international', 'remote', 'global', 'globally', 'usd', 'dollar', 'dollars', 'a', 'an', 'to', 'at', 'on']);
const words = (t) => String(t || '').toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2 && !STOP.has(w));
const stemHit = (w, text) => text.includes(w.slice(0, Math.max(4, Math.min(6, w.length))));

function roleFit(job, profile) {
  const t = job.title || '';
  if (!t) return { score: 60 };
  const targets = [...(profile.preferences?.targetRoles || []), ...(profile.experience || []).map((e) => e.title)];
  if (!targets.length) return { score: 60 };
  const low = t.toLowerCase();
  const best = Math.max(0, ...targets.map((r) => {
    const ws = words(r);
    const hit = ws.filter((w) => stemHit(w, low)).length;
    return Math.max(similarity(r, t), ws.length ? hit / ws.length : 0);
  }));
  return { score: Math.round(Math.min(1, best) * 100) };
}

/** Rank by the user's own priority list (1 = their first priority). */
export function priorityOf(job, profile, accepts) {
  const pri = profile.preferences?.priorities || [];
  const country = profile.personal?.country || '';
  const text = `${job.title} ${(job.requiredSkills || []).join(' ')} ${job.companyDescription || ''} ${(job.responsibilities || []).slice(0, 5).join(' ')}`.toLowerCase();
  const inCountry = country && new RegExp(country, 'i').test(`${job.location} ${job.remoteScope}`);
  for (let i = 0; i < pri.length; i++) {
    const p = pri[i].toLowerCase();
    const conds = [];
    if (/remote/.test(p)) conds.push(job.workplaceType === 'remote');
    if (/hybrid/.test(p)) conds.push(job.workplaceType === 'hybrid');
    if (/\b(usd|dollar)/.test(p)) conds.push((job.salary?.currency || '').toUpperCase() === 'USD');
    if (/(international|global|abroad)/.test(p)) conds.push((accepts === 'yes' || accepts === 'likely') && !inCountry);
    if (/\blocal\b/.test(p) || (country && p.includes(country.toLowerCase()))) conds.push(!!inCountry);
    const ws = words(p);
    if (ws.length) conds.push(ws.some((w) => stemHit(w, text)));
    if (conds.length && conds.every(Boolean)) return { rank: i + 1, label: pri[i] };
  }
  return { rank: pri.length + 1, label: pri.length ? 'Outside your listed priorities' : 'No priorities set in your profile' };
}

export function locationFit(job, profile) {
  const country = profile.personal?.country || '';
  const accepts = !country ? 'unknown' : job.eligibilityCountry === country && job.acceptsCountry ? job.acceptsCountry : eligibility(job, country);
  const wt = job.workplaceType;
  const where = country || 'your country';
  let score; let status; let note;
  switch (accepts) {
    case 'yes': score = 100; status = 'eligible'; note = new RegExp(country, 'i').test(job.location || '') ? `Based in ${country}.` : `Open to applicants in ${where}.`; break;
    case 'likely': score = 80; status = 'likely eligible'; note = `The region named in the posting appears to include ${where} – confirm before applying.`; break;
    case 'no': score = 15; status = 'restricted'; note = `Location/work authorization restriction: ${[job.remoteScope, ...(job.locationRestrictions || []), job.workAuthorization].filter(Boolean).join('; ') || job.location}. You may not be eligible from ${where}${job.visaSponsorship === 'yes' ? ', although visa sponsorship is mentioned' : ''}.`; break;
    default:
      if (!country) { score = 50; status = 'unclear'; note = 'Add your country to your career profile so eligibility can be checked.'; }
      else if (wt === 'remote') { score = 60; status = 'unclear'; note = 'Remote, but the posting does not say which countries are accepted. Check before investing time, or ask the recruiter.'; }
      else { score = 40; status = 'unclear'; note = `Location: ${job.location || 'not stated'}. Relocation / visa requirements are not clear.`; }
  }
  if (job.visaSponsorship === 'yes' && score < 60) { score = 55; note += ' Visa sponsorship is offered.'; }
  if (status === 'restricted' && profile.preferences?.willingToRelocate === true && job.visaSponsorship === 'yes') score = 55;
  return { score, status, note, accepts, country };
}

export function computeMatch(job, profile) {
  const mine = profileSkillSet(profile);
  const mineLower = new Set([...mine].map((x) => x.toLowerCase()));
  const extra = customSkills(profile);
  // Implied skills: a listed skill that necessarily covers a broader term (never the reverse).
  const IMPLIED = { Git: ['GitHub'], 'Test Automation': ['Playwright'], SQL: ['MySQL', 'PostgreSQL'], 'Software Validation': ['Functional Testing'], NoSQL: ['MongoDB', 'Firebase / Firestore'], 'Microsoft Office': ['Microsoft Excel', 'Microsoft Word'], 'Patient Care': ['Nursing'] };
  const has = (s) => { const c = canonicalSkill(s); return mine.has(c) || mineLower.has(c.toLowerCase()) || (IMPLIED[c] || []).some((x) => mine.has(x)); };

  // The user's own custom skills that the posting asks for (skills outside the built-in dictionary)
  const essentialsText = `${(job.essentialRequirements || []).join('\n')}\n${(job.requiredSkills || []).join(', ')}`;
  const prefText = `${(job.preferredQualifications || []).join('\n')}\n${(job.preferredSkills || []).join(', ')}`;
  const req = [...new Set([...(job.requiredSkills || []).map(canonicalSkill), ...findSkillsInText(essentialsText, extra).filter((x) => extra.includes(x))])];
  const pref = [...new Set([...(job.preferredSkills || []).map(canonicalSkill), ...findSkillsInText(prefText, extra).filter((x) => extra.includes(x))])].filter((s) => !req.includes(s));
  const techReq = req.filter((s) => !isSoft(s) && !isDomain(s));
  const techPref = pref.filter((s) => !isSoft(s) && !isDomain(s));

  // Skills the user describes using in their own experience/project text but has not listed as skills.
  // They are reported separately (never added to the skills list) and earn partial credit.
  const mentionedIn = (sk) => {
    const out = [];
    for (const e of profile.experience || []) if (expSkills(e, extra).has(sk)) out.push(`${e.title}${e.company ? ` at ${e.company}` : ''}`);
    for (const pr of profile.projects || []) if (projSkills(pr, extra).has(sk)) out.push(pr.name);
    return out;
  };
  const evidenced = [];
  const matchingSkills = techReq.filter(has);
  const missingSkills = techReq.filter((s) => !has(s)).filter((s) => { const w = mentionedIn(s); if (w.length) { evidenced.push({ skill: s, where: w.slice(0, 2), essential: true }); return false; } return true; });
  const matchedPreferred = techPref.filter(has);
  const missingPreferred = techPref.filter((s) => !has(s)).filter((s) => { const w = mentionedIn(s); if (w.length) { evidenced.push({ skill: s, where: w.slice(0, 2), essential: false }); return false; } return true; });

  const transferable = [];
  for (const m of [...missingSkills, ...missingPreferred]) {
    const via = relatedSkills(m).filter((r) => mine.has(r) || has(r));
    if (via.length) transferable.push({ skill: m, via, note: `${via.join(', ')} experience transfers to ${m}; it is not listed as a skill you have.` });
  }
  const transferCredit = transferable.filter((t) => missingSkills.includes(t.skill)).length * 0.4;
  const evEss = evidenced.filter((x) => x.essential).length * 0.75;
  const evPref = evidenced.filter((x) => !x.essential).length * 0.75;
  const skillsScore = techReq.length ? Math.round(((matchingSkills.length + transferCredit + evEss) / techReq.length) * 100) : 65;
  const prefScore = techPref.length ? Math.round(((matchedPreferred.length + evPref + transferable.filter((t) => missingPreferred.includes(t.skill)).length * 0.4) / techPref.length) * 100) : 60;

  // Sector bonus: the user's own industry experience appears in the posting
  const jobText = `${job.title} ${job.company} ${job.companyDescription} ${(job.responsibilities || []).join(' ')} ${(job.essentialRequirements || []).join(' ')}`.toLowerCase();
  const sectorExp = (profile.experience || []).filter((e) => e.industry && words(e.industry).some((w) => stemHit(w, jobText)));
  const domainNotes = sectorExp.slice(0, 1).map((e) => `Your experience as ${e.title} at ${e.company} is in the ${e.industry.toLowerCase()} sector, which matches this role.`);

  // Experience level
  const { months, undated } = experienceSummary(profile);
  const reqYears = job.experienceYearsMin;
  let expScore; let expStatus; let expNote;
  const seniorRole = /Senior|Lead/.test(job.seniority || '');
  const yrs = (months / 12).toFixed(1);
  const undatedNote = undated.length ? ` (plus ongoing ${undated.join(', ')} – add a start date in your profile for an exact figure)` : '';
  if (seniorRole) { expScore = 15; expStatus = 'below'; expNote = `This is a ${job.seniority} role; your documented professional experience is about ${yrs} years${undatedNote}.`; }
  else if (reqYears === null || reqYears === undefined) { expScore = ['Internship', 'Graduate', 'Entry-level', 'Junior'].includes(job.seniority) ? 95 : 75; expStatus = 'not specified'; expNote = `No minimum years stated. Documented experience: ~${yrs} years${undatedNote}${(profile.projects || []).length ? ', plus your projects' : ''}.`; }
  else if (reqYears === 0) { expScore = 100; expStatus = 'meets'; expNote = 'Entry level – no prior experience required.'; }
  else if (reqYears <= 1) { expScore = months >= 12 ? 100 : 75; expStatus = months >= 12 ? 'meets' : 'close'; expNote = `Requires ~${reqYears} year. You have ~${yrs} years documented${undatedNote}; ${(profile.projects || []).length ? 'your projects add practical evidence.' : 'education, internships and volunteering can also count.'}`; }
  else if (reqYears <= 2) { expScore = months >= 24 ? 100 : 55; expStatus = months >= 24 ? 'meets' : 'below'; expNote = `Requires ${reqYears}+ years. You have ~${yrs} years documented${undatedNote}. Many employers still consider strong early-career candidates – emphasise relevant projects and results.`; }
  else if (reqYears <= 4) { expScore = 30; expStatus = 'below'; expNote = `Requires ${reqYears}+ years; you have ~${yrs} years documented${undatedNote}. This is a stretch application.`; }
  else { expScore = 10; expStatus = 'well below'; expNote = `Requires ${reqYears}+ years – significantly above your current experience.`; }

  const edu = educationFit(job, profile);
  const eduScore = edu.score; const eduStatus = edu.status; const eduNote = edu.note;
  const loc = locationFit(job, profile);
  const locScore = loc.score; const locStatus = loc.status; const locNote = loc.note;
  const wt = job.workplaceType;

  const rf = roleFit(job, profile);

  const weights = { skills: 40, preferred: 10, experience: 20, education: 10, location: 15, role: 5 };
  let score = Math.round(
    (Math.min(skillsScore, 100) * weights.skills + Math.min(prefScore, 100) * weights.preferred + expScore * weights.experience
      + eduScore * weights.education + locScore * weights.location + rf.score * weights.role) / 100,
  );
  if (domainNotes.length) score = Math.min(100, score + 3);

  let recommendation = score >= 75 ? 'Strong Match' : score >= 60 ? 'Good Match' : score >= 45 ? 'Possible Match' : 'Low Match';
  if (locStatus === 'restricted' && ['Strong Match', 'Good Match'].includes(recommendation)) recommendation = 'Possible Match';

  // Relevant experience & projects
  const jobSkillSet = new Set([...req, ...pref]);
  const relevantExperience = (profile.experience || []).map((e) => {
    const matched = [...expSkills(e, extra)].filter((s) => jobSkillSet.has(s));
    const domain = sectorExp.includes(e);
    return { id: e.id, title: e.title, company: e.company, matchedSkills: matched, domainMatch: domain, relevance: matched.length + (domain ? 2 : 0) };
  }).filter((e) => e.relevance > 0).sort((a, b) => b.relevance - a.relevance);
  const relevantProjects = (profile.projects || []).map((p) => {
    const matched = [...projSkills(p, extra)].filter((s) => jobSkillSet.has(s));
    return { id: p.id, name: p.name, matchedSkills: matched, relevance: matched.length };
  }).filter((p) => p.relevance > 0).sort((a, b) => b.relevance - a.relevance);

  const reasons = [];
  const concerns = [];
  if (matchingSkills.length) reasons.push(`You have ${matchingSkills.length} of ${techReq.length} essential skills: ${matchingSkills.join(', ')}.`);
  if (matchedPreferred.length) reasons.push(`You also have preferred skills: ${matchedPreferred.join(', ')}.`);
  reasons.push(...domainNotes);
  if (relevantProjects.length) reasons.push(`Relevant projects: ${relevantProjects.slice(0, 3).map((p) => p.name).join('; ')}.`);
  if (eduStatus === 'meets') reasons.push(eduNote);
  if (locStatus === 'eligible') reasons.push(locNote);
  if (missingSkills.length) concerns.push(`Missing essential skills: ${missingSkills.join(', ')}.`);
  for (const ev of evidenced.slice(0, 3)) concerns.push(`${ev.skill} appears in your experience (${ev.where.join('; ')}) but is not in your skills list. If you are comfortable with it, add it in My Career Profile so your CV can list it.`);
  if (['below', 'well below'].includes(expStatus)) concerns.push(expNote);
  if (['restricted', 'unclear'].includes(locStatus)) concerns.push(locNote);
  if (eduStatus === 'partial') concerns.push(eduNote);

  const tips = [];
  if (transferable.length) tips.push(`Explain transferable experience honestly: ${transferable.slice(0, 3).map((t) => `${t.via.join('/')} → ${t.skill}`).join('; ')}.`);
  if (missingSkills.length && score >= 45) tips.push('You do not need to meet every requirement – apply and focus on the requirements you clearly meet.');
  if (locStatus === 'unclear' && loc.country) tips.push(`Ask the recruiter whether candidates based in ${loc.country} (for example as contractors) are accepted.`);
  if (relevantProjects.some((p) => { const x = profile.projects.find((y) => y.id === p.id); return x && !x.githubUrl && !x.liveUrl; })) tips.push('Add links (repository, portfolio or demo) to your relevant projects in My Career Profile so employers can see your work.');
  if (!(profile.experience || []).length) tips.push('No formal job yet? Lead with your education, projects, internships or volunteering – many entry-level employers weigh these heavily.');

  return {
    score,
    recommendation,
    breakdown: {
      skills: { score: Math.min(skillsScore, 100), weight: weights.skills, label: 'Essential skills' },
      preferred: { score: Math.min(prefScore, 100), weight: weights.preferred, label: 'Preferred skills' },
      experience: { score: expScore, weight: weights.experience, label: 'Experience level' },
      education: { score: eduScore, weight: weights.education, label: 'Education' },
      location: { score: locScore, weight: weights.location, label: 'Location & work authorization' },
      role: { score: rf.score, weight: weights.role, label: 'Role alignment' },
    },
    matchingSkills, missingSkills, matchedPreferred, missingPreferred, transferable, evidencedSkills: evidenced,
    softSkills: req.filter(isSoft),
    experienceLevel: { requiredYears: reqYears, candidateMonths: months, status: expStatus, note: expNote },
    education: { status: eduStatus, note: eduNote },
    location: { status: locStatus, note: locNote, workplaceType: wt, accepts: loc.accepts, country: loc.country, visaSponsorship: job.visaSponsorship },
    relevantExperience, relevantProjects,
    priority: priorityOf(job, profile, loc.accepts),
    essentialRequirements: job.essentialRequirements || [],
    preferredQualifications: job.preferredQualifications || [],
    reasons, concerns, tips,
    summary: '',
    method: 'rules',
  };
}

const NARRATIVE_SCHEMA = obj({
  summary: str('3-5 sentence plain-English assessment addressed to the candidate ("you")'),
  reasons: arr(str(), 'Why this is a fit – each grounded in a specific profile fact'),
  concerns: arr(str(), 'Gaps/risks, distinguishing essential vs preferred'),
  transferable: arr(obj({ skill: str(), via: arr(str()), note: str() }), 'Missing job skills where a real profile skill/project is transferable'),
  tips: arr(str(), 'Concrete, honest advice for this application'),
  requirementCheck: arr(obj({ requirement: str(), type: { type: 'string', enum: ['essential', 'preferred'] }, status: { type: 'string', enum: ['met', 'partially met', 'not met', 'unclear'] }, evidence: str('Profile evidence, or empty') }), 'Each listed requirement checked against the profile'),
});

export async function analyzeJob(job, profile) {
  const base = computeMatch(job, profile);
  if (!aiEnabled()) return base;
  try {
    const ai = await aiJson({
      system: `You are a careful career advisor. Assess fit between the candidate's profile (and only that profile) and a job. The candidate can be from any profession. The numeric score has already been computed – do not change it; explain it. Never reject an opportunity only because not every requirement is met. Clearly separate essential from preferred requirements.\n${FACTS_RULES}`,
      schema: NARRATIVE_SCHEMA,
      content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\n\nJOB:\n${JSON.stringify(job)}\n\nCOMPUTED ANALYSIS:\n${JSON.stringify({ score: base.score, recommendation: base.recommendation, breakdown: base.breakdown, matchingSkills: base.matchingSkills, missingSkills: base.missingSkills, experienceLevel: base.experienceLevel, location: base.location })}`,
      maxTokens: 8000,
      effort: 'medium',
    });
    // Keep only transferable claims whose "via" skills really exist in the profile
    const mine = profileSkillSet(profile);
    const transferable = (ai.transferable || []).filter((t) => t.via.length && t.via.every((v) => mine.has(canonicalSkill(v)) || (profile.projects || []).some((p) => similarity(p.name, v) > 0.6)));
    return { ...base, summary: ai.summary, reasons: ai.reasons.length ? ai.reasons : base.reasons, concerns: ai.concerns, tips: [...new Set([...ai.tips, ...base.tips])], transferable: transferable.length ? transferable : base.transferable, requirementCheck: ai.requirementCheck, method: 'ai' };
  } catch (e) {
    return { ...base, aiError: e instanceof AiError ? e.message : 'AI analysis failed' };
  }
}

export function slimProfile(p) {
  return {
    personal: { fullName: p.personal.fullName, location: p.personal.location, country: p.personal.country, github: p.personal.github, linkedin: p.personal.linkedin, portfolio: p.personal.portfolio },
    careerStage: p.preferences?.careerStage || '',
    summary: p.summary, education: p.education, experience: p.experience, skills: p.skills, projects: (p.projects || []).map(({ screenshots, ...r }) => r), skillLevels: p.skillLevels || {}, learning: p.learning || [],
    certifications: p.certifications, languages: p.languages,
    preferences: { targetRoles: p.preferences.targetRoles, salaryExpectation: p.preferences.salaryExpectation, availability: p.preferences.availability, noticePeriod: p.preferences.noticePeriod, requiresSponsorship: p.preferences.requiresSponsorship, workAuthorization: p.preferences.workAuthorization, willingToRelocate: p.preferences.willingToRelocate },
  };
}

export { skillInfo };
