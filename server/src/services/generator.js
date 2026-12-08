// Application package generation: tailored CV, cover letter, answers and short messages.
// Template mode builds everything from verified profile facts; AI mode (Claude) writes better prose
// and every AI output is checked against the profile before it is accepted.
import { canonicalSkill, findSkillsInText, profileSkillSet } from './skills.js';
import { aiEnabled, aiJson, obj, str, arr, en, FACTS_RULES, AiError } from './ai.js';
import { slimProfile } from './matcher.js';
import { similarity, uniq } from './textUtils.js';
import { newId } from '../db.js';

// ------------------------------------------------------------------ helpers
const listJoin = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtMonth(s) {
  if (!s) return '';
  const [y, m] = String(s).split('-').map(Number);
  return m ? `${MONTHS[m - 1]} ${y}` : String(y);
}
export function fmtRange(start, end, current) {
  const a = fmtMonth(start);
  const b = current ? 'Present' : fmtMonth(end);
  if (!a && !b) return current ? 'Current' : '';
  if (!a) return b;
  return `${a} – ${b || 'Present'}`;
}

const jobSkillSet = (job) => new Set([...(job.requiredSkills || []), ...(job.preferredSkills || [])].map(canonicalSkill));
const relevance = (text, skills) => findSkillsInText(text).filter((s) => skills.has(s)).length;

function degreeLabel(e) {
  return [e.degree, e.field].filter(Boolean).join(' in ') || e.field || e.degree;
}

function roleLabel(job, profile) {
  const t = String(job.title || '').replace(/\(.*?\)|\b(remote|hybrid|on-?site|contract|full[- ]time|part[- ]time)\b/gi, '').replace(/[-–|,]\s*$/, '').replace(/\s+/g, ' ').trim();
  return t || profile.preferences?.targetRoles?.[0] || profile.experience?.[0]?.title || '';
}

/** "BSc in Accounting graduate from X" / "Nursing student at X" / most recent role – from the user's own profile. */
export function identityPhrase(profile, { withInstitution = true } = {}) {
  const edu = mainEducation(profile);
  if (edu) {
    const label = degreeLabel(edu);
    const inst = withInstitution && edu.institution ? ` ${edu.status === 'current' ? 'at' : 'from'} ${edu.institution}` : '';
    return edu.status === 'current' ? `${label} student${inst}` : `${label} graduate${inst}`;
  }
  const e = (profile.experience || [])[0];
  if (e) return `${e.title}${e.current ? ` at ${e.company}` : ''}`;
  return profile.preferences?.targetRoles?.[0] ? `candidate for ${profile.preferences.targetRoles[0]} roles` : 'professional';
}
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

function mainEducation(profile) {
  const list = profile.education || [];
  return list.find((e) => e.status === 'current') || list[0] || null;
}

function headlineBase(profile) {
  if (profile.personal?.headline) return profile.personal.headline;
  const edu = mainEducation(profile);
  const cur = (profile.experience || []).find((e) => e.current);
  if (cur) return cur.title;
  if (edu?.field) return `${edu.field} ${edu.status === 'current' ? 'Student' : 'Graduate'}`;
  return profile.experience?.[0]?.title || '';
}

function contactLine(p) {
  return [p.personal.email, p.personal.phone, p.personal.location].filter(Boolean).join(' · ');
}

// ------------------------------------------------------------------ CV (template)
export function templateCv(profile, job, analysis) {
  const js = jobSkillSet(job);
  const mine = profileSkillSet(profile);
  const matched = (analysis?.matchingSkills || []).concat(analysis?.matchedPreferred || []);
  const skills = Object.entries(profile.skills || {})
    .map(([category, items]) => {
      const sorted = [...items].sort((a, b) => Number(js.has(canonicalSkill(b))) - Number(js.has(canonicalSkill(a))));
      return { category, items: sorted, hits: items.filter((i) => js.has(canonicalSkill(i))).length };
    })
    .filter((c) => c.items.length)
    .sort((a, b) => (a.category === 'Other') - (b.category === 'Other') || b.hits - a.hits)
    .map(({ category, items }) => ({ category, items }));

  const experience = (profile.experience || []).map((e) => ({
    id: e.id,
    title: e.title,
    company: e.company,
    location: e.location,
    dates: fmtRange(e.startDate, e.endDate, e.current),
    bullets: [...(e.bullets || [])].sort((a, b) => relevance(b, js) - relevance(a, js)),
  }));

  const projects = [...(profile.projects || [])]
    .map((p) => ({ p, r: relevance(`${(p.technologies || []).join(' ')} ${p.description} ${(p.bullets || []).join(' ')}`, js) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, 4)
    .map(({ p }) => ({
      id: p.id,
      name: p.name,
      technologies: p.technologies || [],
      link: p.githubUrl || p.liveUrl || '',
      bullets: (p.bullets?.length ? p.bullets : [p.description]).filter(Boolean),
    }));

  const topSkills = uniq(matched.length ? matched : [...mine]).slice(0, 6);
  const cur = (profile.experience || []).filter((e) => e.current).map((e) => `${e.title} at ${e.company}`);
  const past = (profile.experience || []).filter((e) => !e.current).map((e) => `${e.title} at ${e.company}`);
  const relProjects = (analysis?.relevantProjects || []).slice(0, 2).map((p) => p.name.split(' – ')[0]);
  const id = identityPhrase(profile);
  const summary = profile.summary?.trim()
    ? profile.summary.trim()
    : [
      `${id.charAt(0).toUpperCase()}${id.slice(1)}${profile.personal.location ? `, based in ${profile.personal.location}` : ''}.`,
      cur.length ? `Currently ${listJoin(cur)}${past.length ? `; previously ${listJoin(past)}` : ''}.` : past.length ? `Experience as ${listJoin(past)}.` : '',
      topSkills.length ? `Hands-on with ${topSkills.join(', ')}.` : '',
      relProjects.length ? `Projects include ${relProjects.join(' and ')}.` : '',
    ].filter(Boolean).join(' ');

  return {
    header: {
      name: profile.personal.fullName,
      location: profile.personal.location,
      email: profile.personal.email,
      phone: profile.personal.phone,
      linkedin: profile.personal.linkedin,
      github: profile.personal.github,
      portfolio: profile.personal.portfolio,
    },
    headline: uniq([headlineBase(profile), roleLabel(job, profile)].filter(Boolean)).join(' | ') + (topSkills.length ? ` | ${topSkills.slice(0, 4).join(' · ')}` : ''),
    summary,
    skills,
    experience,
    projects,
    education: (profile.education || []).map((e) => ({ institution: e.institution, degree: degreeLabel(e), dates: fmtRange(e.startDate, e.endDate, false) + (e.status === 'current' ? ' (expected)' : '') || '', details: e.details || '' })),
    certifications: (profile.certifications || []).map((c) => ({ name: c.name, issuer: c.issuer, date: c.date })),
    languages: (profile.languages || []).map((l) => (l.proficiency ? `${l.name} (${l.proficiency})` : l.name)),
    keywords: [...js].filter((s) => mine.has(s)),
  };
}

// ------------------------------------------------------------------ CV (AI) + verification
const CV_AI_SCHEMA = obj({
  headline: str('One line built only from the profile, e.g. "Accounting Graduate | Junior Accountant | IFRS · QuickBooks"'),
  summary: str('3-4 sentence professional summary, factual'),
  skillOrder: arr(obj({ category: str(), items: arr(str()) }), 'Profile skill categories reordered for relevance. Items MUST be copied from the profile.'),
  experience: arr(obj({ id: str('profile experience id'), bullets: arr(str()) })),
  projects: arr(obj({ id: str('profile project id'), bullets: arr(str()) }), 'Up to 4 most relevant projects'),
});

export function verifyBullet(bullet, sourceText, mine) {
  // Reject bullets that introduce skills/tools not in the profile or source, or numbers not in the source.
  const introduced = findSkillsInText(bullet).filter((s) => !mine.has(s) && !findSkillsInText(sourceText).includes(s));
  const nums = (bullet.match(/\d+(\.\d+)?%?/g) || []).filter((n) => !sourceText.includes(n));
  return introduced.length === 0 && nums.length === 0;
}

export async function aiCv(profile, job, analysis) {
  const base = templateCv(profile, job, analysis);
  const ai = await aiJson({
    system: `You tailor an ATS-friendly CV for the candidate whose profile is given (any profession) to one specific job. Prioritise skills, experience bullets and projects most relevant to the job, and use the job's keywords where the profile genuinely supports them.\n${FACTS_RULES}`,
    schema: CV_AI_SCHEMA,
    content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\n\nJOB:\n${JSON.stringify({ title: job.title, company: job.company, requiredSkills: job.requiredSkills, preferredSkills: job.preferredSkills, responsibilities: job.responsibilities, essentialRequirements: job.essentialRequirements })}\n\nMATCH ANALYSIS:\n${JSON.stringify({ matchingSkills: analysis?.matchingSkills, missingSkills: analysis?.missingSkills })}`,
    maxTokens: 10000,
    effort: 'medium',
  });
  const mine = profileSkillSet(profile);
  const cv = { ...base };
  if (ai.headline) cv.headline = ai.headline;
  if (ai.summary && verifyBullet(ai.summary, JSON.stringify(slimProfile(profile)), mine)) cv.summary = ai.summary;

  // skills: only items that exist in the profile; append any profile skills the AI dropped
  const profileItems = new Map(Object.entries(profile.skills || {}).map(([c, items]) => [c, items]));
  const seen = new Set();
  const skills = [];
  for (const g of ai.skillOrder || []) {
    if (!profileItems.has(g.category)) continue;
    const allowed = profileItems.get(g.category);
    const items = g.items.map((i) => allowed.find((a) => a.toLowerCase() === i.toLowerCase())).filter(Boolean);
    const rest = allowed.filter((a) => !items.includes(a));
    skills.push({ category: g.category, items: [...items, ...rest] });
    seen.add(g.category);
  }
  for (const g of base.skills) if (!seen.has(g.category)) skills.push(g);
  cv.skills = skills;

  cv.experience = base.experience.map((e) => {
    const src = profile.experience.find((x) => x.id === e.id);
    const a = (ai.experience || []).find((x) => x.id === e.id);
    if (!a?.bullets?.length) return e;
    const srcText = `${src.title} ${src.company} ${src.industry} ${(src.bullets || []).join(' ')} ${(src.skills || []).join(' ')}`;
    const ok = a.bullets.filter((b) => verifyBullet(b, srcText, mine));
    return { ...e, bullets: ok.length ? ok : e.bullets };
  });
  if (ai.projects?.length) {
    const projects = [];
    for (const ap of ai.projects.slice(0, 4)) {
      const src = profile.projects.find((x) => x.id === ap.id);
      if (!src) continue;
      const srcText = `${src.name} ${src.description} ${(src.bullets || []).join(' ')} ${(src.technologies || []).join(' ')}`;
      const ok = ap.bullets.filter((b) => verifyBullet(b, srcText, mine));
      projects.push({ id: src.id, name: src.name, technologies: src.technologies || [], link: src.githubUrl || src.liveUrl || '', bullets: ok.length ? ok : (src.bullets?.length ? src.bullets : [src.description]) });
    }
    if (projects.length) cv.projects = projects;
  }
  return cv;
}

// ------------------------------------------------------------------ cover letter
export function templateCoverLetter(profile, job, analysis) {
  const p = profile.personal;
  const company = job.company || 'your company';
  const role = job.title || 'this position';
  const matched = uniq([...(analysis?.matchingSkills || []), ...(analysis?.matchedPreferred || [])]);
  const relExp = (analysis?.relevantExperience || []).map((r) => profile.experience.find((e) => e.id === r.id)).filter(Boolean);
  const exps = relExp.length ? relExp : profile.experience || [];
  const relProj = (analysis?.relevantProjects || []).map((r) => profile.projects.find((x) => x.id === r.id)).filter(Boolean).slice(0, 2);

  const paras = [];
  const id = identityPhrase(profile);
  paras.push(`I am applying for the ${role} position at ${company}. I am ${article(id)} ${id}${p.location ? `, based in ${p.location}` : ''}${matched.length ? `, and my background in ${matched.slice(0, 4).join(', ')} lines up well with what you are looking for` : ''}.`);
  const expSentences = exps.slice(0, 2).map((e) => {
    const lead = `${e.current ? 'In my current role as' : 'As'} ${e.title} at ${e.company}${e.startDate ? ` (${fmtRange(e.startDate, e.endDate, e.current)})` : ''}`;
    const js = jobSkillSet(job);
    const sk = [...(e.skills || [])].sort((a, b) => Number(js.has(canonicalSkill(b))) - Number(js.has(canonicalSkill(a)))).slice(0, 5);
    const where = e.industry && !/^software$/i.test(e.industry) ? ` in the ${e.industry.toLowerCase()} sector` : '';
    const verb = /trainee|intern/i.test(e.title) ? (e.current ? 'I am gaining hands-on exposure to' : 'I gained hands-on exposure to') : (e.current ? 'I work with' : 'I worked with');
    return `${lead}${where}, ${verb} ${sk.length ? listJoin(sk.map((x) => (/ /.test(x) && /Testing|Development|Reporting|Validation|Design/.test(x) ? x.split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ') : x))) : 'the team\'s day-to-day work'}.`;
  });
  if (expSentences.length) paras.push(expSentences.join(' '));
  if (relProj.length) {
    paras.push(`I have also worked on ${relProj.map((x) => `${x.name.split(' – ')[0]}${x.description ? ` (${x.description.replace(/\.$/, '')})` : ''}`).join(', and ')}. ${relProj[0].githubUrl || relProj[0].liveUrl ? `You can see it at ${relProj[0].githubUrl || relProj[0].liveUrl}.` : p.portfolio ? `More of my work is at ${p.portfolio}.` : ''}`.trim());
  }
  if (analysis?.missingSkills?.length && analysis?.transferable?.length) {
    const t = analysis.transferable.filter((x) => analysis.missingSkills.includes(x.skill)).slice(0, 2);
    if (t.length) paras.push(`I have not yet used ${t.map((x) => x.skill).join(' or ')} professionally, but my work with ${uniq(t.flatMap((x) => x.via)).join(' and ')} gives me a solid base to pick ${t.length > 1 ? 'them' : 'it'} up quickly.`);
  }
  if (job.workplaceType === 'remote' && (profile.preferences?.workModes || []).includes('remote') && p.location) paras.push(`I am based in ${p.location} and looking for remote work.`);
  paras.push(`Thank you for considering my application. I would welcome the opportunity to discuss how I can contribute to ${company}.`);

  return [
    `Dear Hiring Team${job.company ? ` at ${job.company}` : ''},`,
    '',
    paras.join('\n\n'),
    '',
    'Kind regards,',
    p.fullName,
    [contactLine(profile), p.linkedin, p.portfolio || p.github].filter(Boolean).join('\n'),
  ].join('\n');
}

// ------------------------------------------------------------------ answers
export const STANDARD_QUESTIONS = [
  { key: 'about', q: 'Tell us about yourself.' },
  { key: 'why_company', q: 'Why do you want to work here?' },
  { key: 'why_hire', q: 'Why should we hire you?' },
  { key: 'suitable', q: 'What makes you suitable for this position?' },
  { key: 'experience', q: 'Describe your relevant experience.' },
  { key: 'salary', q: 'What are your salary expectations?' },
  { key: 'availability', q: 'What is your availability?' },
  { key: 'goals', q: 'What are your career goals?' },
  { key: 'challenge', q: 'Describe a challenging project or situation you handled.' },
  { key: 'strengths', q: 'What are your strengths?' },
];

function classifyQuestion(q) {
  const l = q.toLowerCase();
  if (/salary|compensation|pay expectation|rate/.test(l)) return 'salary';
  if (/availab|start date|when can you start|notice period/.test(l)) return 'availability';
  if (/sponsor|visa|authori[sz]ed|right to work|work permit/.test(l)) return 'authorization';
  if (/relocat/.test(l)) return 'relocation';
  if (/why .*(us|here|company|join|work (at|for))/.test(l)) return 'why_company';
  if (/why should we hire|why (are you|you are) (the|a) (best|right|good)/.test(l)) return 'why_hire';
  if (/suitable|good fit|qualif/.test(l)) return 'suitable';
  if (/tell (us|me) about yourself|introduce yourself|about you\b/.test(l)) return 'about';
  if (/experience/.test(l)) return 'experience';
  if (/goal|five years|5 years|future|aspiration/.test(l)) return 'goals';
  if (/challeng|difficult|problem you solved|proud/.test(l)) return 'challenge';
  if (/strength/.test(l)) return 'strengths';
  if (/linkedin/.test(l)) return 'linkedin';
  if (/github|portfolio|website/.test(l)) return 'portfolio';
  if (/hear about|how did you find|source/.test(l)) return 'hear';
  return 'custom';
}

function templateAnswer(kind, question, profile, job, analysis) {
  const p = profile.personal;
  const pref = profile.preferences || {};
  const edu = mainEducation(profile);
  const company = job.company || 'your company';
  const matched = uniq([...(analysis?.matchingSkills || []), ...(analysis?.matchedPreferred || [])]).slice(0, 5);
  const exps = profile.experience || [];
  const relProj = (analysis?.relevantProjects || []).map((r) => profile.projects.find((x) => x.id === r.id)).filter(Boolean);
  const eduText = identityPhrase(profile);
  const expText = exps.map((e) => `${e.title} at ${e.company}${e.startDate ? ` (${fmtRange(e.startDate, e.endDate, e.current)})` : e.current ? ' (current)' : ''}`).join(' and ');
  const need = (prompt, partial = '') => ({ answer: partial, status: 'needs_input', inputPrompt: prompt });
  const ready = (answer) => ({ answer, status: 'ready', inputPrompt: '' });
  const review = (answer, prompt) => ({ answer, status: 'needs_review', inputPrompt: prompt });

  switch (kind) {
    case 'about':
      return ready(`I'm ${p.fullName}, ${article(eduText)} ${eduText}${p.location ? ` based in ${p.location}` : ''}. ${expText ? `My experience includes ${expText}.` : ''} ${matched.length ? `I work with ${matched.join(', ')}.` : ''} ${relProj.length ? `I have also built ${relProj.slice(0, 2).map((x) => x.name.split(' – ')[0]).join(' and ')}.` : ''}`.replace(/\s+/g, ' ').trim());
    case 'why_company':
      return review(`The ${job.title || 'role'} at ${company} matches the work I want to grow in${matched.length ? ` – it uses ${matched.slice(0, 3).join(', ')}, which I already work with` : ''}.${job.companyDescription ? ` ${company}'s focus (${job.companyDescription.slice(0, 160).replace(/\s+\S*$/, '')}…) is the kind of product I want to contribute to.` : ''}`, `Add one genuine, specific reason you want to work at ${company} (product, mission, team, technology).`);
    case 'suitable': {
      const parts = [];
      const reqCount = (analysis?.matchingSkills?.length || 0) + (analysis?.missingSkills?.length || 0);
      if (matched.length) parts.push(`I already work with ${matched.length === reqCount ? 'all' : `${analysis.matchingSkills.length} of the ${reqCount}`} core technologies listed for this role (${matched.join(', ')}).`);
      if (edu && analysis?.education?.status === 'meets') parts.push(`My ${degreeLabel(edu)}${edu.institution ? ` from ${edu.institution}` : ''} meets the education requirement.`);
      const sector = (analysis?.relevantExperience || []).find((r) => r.domainMatch);
      const se = sector && exps.find((e) => e.id === sector.id);
      if (se) parts.push(`My experience as ${se.title} at ${se.company} is in the same sector (${se.industry}).`);
      const tr = (analysis?.transferable || []).slice(0, 2);
      if (tr.length) parts.push(`Where I have not used a listed tool directly, I have closely related experience: ${tr.map((t) => `${t.via.join('/')} for ${t.skill}`).join('; ')}.`);
      if (analysis?.location?.status === 'eligible' && /remote/i.test(job.workplaceType || '') && p.location) parts.push(`The role is open to remote applicants from my location (${p.location}).`);
      return review(parts.join(' ') || `I meet the main requirements of the ${job.title || 'role'}.`, 'Check the claims match this specific posting.');
    }
    case 'why_hire':
      return ready(`I bring ${matched.length ? `practical experience with ${matched.join(', ')}` : `my background as ${article(eduText)} ${eduText}`}${exps.length && matched.length ? `, gained as ${expText}` : ''}. ${relProj.length ? `My work on ${relProj[0].name.split(' – ')[0]} is a concrete example of applying these skills.` : ''}`.replace(/\s+/g, ' ').trim());
    case 'experience':
      return ready(exps.map((e) => `${e.title}, ${e.company}${e.startDate || e.current ? ` (${fmtRange(e.startDate, e.endDate, e.current)})` : ''}: ${(e.bullets || []).slice(0, 3).join(' ')}`).join('\n\n') + (relProj.length ? `\n\nRelevant projects: ${relProj.slice(0, 3).map((x) => `${x.name} – ${x.description}`).join(' ')}` : ''));
    case 'salary':
      if (pref.salaryExpectation) return ready(String(pref.salaryExpectation));
      return need(`What salary should I state for this role?${job.salary?.text ? ` (The posting lists: ${job.salary.text})` : ''} You can also save a default in My Career Profile → Preferences.`);
    case 'availability':
      if (pref.availability) return ready(`${pref.availability}${pref.noticePeriod ? ` (notice period: ${pref.noticePeriod})` : ''}`);
      return need('When can you start, and do you have a notice period? (You can save a default in My Career Profile → Preferences.)');
    case 'authorization':
      if (pref.workAuthorization || pref.requiresSponsorship !== null) {
        return review(`${pref.workAuthorization || ''}${pref.requiresSponsorship === true ? ` I would require visa sponsorship to work on-site outside ${p.country || 'my country'}.` : pref.requiresSponsorship === false ? ' I do not require visa sponsorship.' : ''}`.trim(), 'Check this matches the exact question asked.');
      }
      return need('How should I answer this work-authorization / visa question? (Your answer can be saved in My Career Profile → Preferences.)');
    case 'relocation':
      if (pref.willingToRelocate !== null && pref.willingToRelocate !== undefined) return ready(pref.willingToRelocate ? 'Yes, I am open to relocating.' : 'I am not able to relocate at this time, but I am fully available to work remotely.');
      return need('Are you willing to relocate for this role?');
    case 'goals':
      return review(`In the near term I want to grow ${pref.targetRoles?.length ? `as ${article(pref.targetRoles[0])} ${pref.targetRoles[0]}` : 'in my field'}${focusAreas(pref).length ? `, with a focus on ${listJoin(focusAreas(pref))}` : ''}${(pref.priorities || []).some((x) => /international|global/i.test(x)) ? ', ideally as part of an international team' : ''}.`, 'Check that these goals are yours and add your longer-term goal in your own words.');
    case 'challenge': {
      const pr = relProj[0] || profile.projects?.[0];
      if (!pr) return need('Describe a challenging project or situation you handled: what was the problem, what did you do, and what was the result?');
      return need(`Describe one specific challenge you faced in ${pr.name.split(' – ')[0]} and how you handled it. I will turn it into a polished answer without adding anything you did not say.`, `${pr.name}: ${pr.description || ''}${pr.technologies?.length ? ` Used ${pr.technologies.join(', ')}.` : ''}`.trim());
    }
    case 'strengths':
    {
      const levels = profile.skillLevels || {};
      const strong = Object.entries(levels).filter(([, l]) => /advanced|expert/i.test(l)).map(([k]) => k);
      const notWeak = (k) => !/beginner/i.test(levels[k] || '');
      const top = uniq([...matched.filter(notWeak).slice(0, 4), ...strong]).slice(0, 5);
      const list = top.length ? top : Object.values(profile.skills || {}).flat().filter(notWeak).slice(0, 4);
      const soft = (profile.skills?.['Professional Skills'] || profile.skills?.['Soft Skills'] || []).slice(0, 2);
      return review(`My strongest skills for this role are ${listJoin(list)}.${exps.length ? ` I have applied them as ${expText}.` : ''}${soft.length ? ` I would also describe myself as strong in ${listJoin(soft.map((x) => x.toLowerCase()))}.` : ''}`, 'Check this reflects how you see your strengths.');
    }
    case 'linkedin':
      return p.linkedin ? ready(p.linkedin) : need('Add your LinkedIn URL in My Career Profile (or tell me here).');
    case 'portfolio':
      return ready([p.portfolio, p.github].filter(Boolean).join('\n') || p.github);
    case 'hear':
      return pref.howDidYouHear ? ready(pref.howDidYouHear) : need('How did you hear about this job? (e.g. LinkedIn, company website, referral)');
    default:
      return need(`This question is specific to the role: "${question}". Tell me the key facts you want included, and I will write the answer using only what you provide and your profile.`);
  }
}

function focusAreas(pref) {
  // the user's own priorities, minus generic location/pay preferences
  return (pref.priorities || []).filter((x) => !/(remote|usd|dollar|international|global|local|hiring|paying)/i.test(x)).map((x) => x.replace(/\b(jobs?|positions?|roles?|opportunities)\b/gi, '').trim().toLowerCase()).filter(Boolean).slice(0, 3);
}

function libraryMatch(question, library) {
  let best = null;
  for (const a of library || []) {
    const s = similarity(a.question, question);
    if (s >= 0.75 && (!best || s > best.s)) best = { a, s };
  }
  return best?.a || null;
}

export function templateAnswers(profile, job, analysis, library = []) {
  const jobQs = (job.applicationQuestions || []).filter((q) => q.label && !/^(first|last|full)? ?name$|e-?mail|phone|resume|cv\b|cover letter/i.test(q.label));
  const jobKinds = new Set(jobQs.map((q) => classifyQuestion(q.label)).filter((k) => k !== 'custom'));
  // The posting's own wording replaces a standard question of the same kind.
  const qs = STANDARD_QUESTIONS.filter((s) => !jobKinds.has(s.key)).map((s) => s.q);
  for (const q of jobQs) if (!qs.some((x) => similarity(x, q.label) > 0.8)) qs.push(q.label);
  return qs.map((question) => {
    const kind = classifyQuestion(question);
    const fromJob = (job.applicationQuestions || []).some((q) => q.label === question);
    const lib = ['salary', 'availability', 'authorization', 'relocation', 'goals', 'strengths', 'challenge', 'hear'].includes(kind) ? libraryMatch(question, library) : null;
    const t = lib ? { answer: lib.answer, status: 'needs_review', inputPrompt: 'Reused from your approved answer library – confirm it still applies.' } : templateAnswer(kind, question, profile, job, analysis);
    return { id: newId(), question, kind, fromJob, required: (job.applicationQuestions || []).find((q) => q.label === question)?.required || false, ...t, source: lib ? 'library' : 'template', approved: false };
  });
}

const ANSWERS_SCHEMA = obj({
  answers: arr(obj({
    question: str(),
    answer: str('Answer in first person. Empty string if it cannot be answered truthfully from the profile.'),
    status: en(['ready', 'needs_input', 'needs_review']),
    inputPrompt: str('If needs_input/needs_review: the exact question to ask the candidate; else empty'),
  })),
});

export async function aiAnswers(profile, job, analysis, library = []) {
  const base = templateAnswers(profile, job, analysis, library);
  const ai = await aiJson({
    system: `You write job-application answers for the candidate whose profile is given (any profession), in their voice (first person), tailored to the specific job. Keep each answer 60-170 words unless the question needs less (URLs, yes/no, salary). When the profile lacks the information (salary, availability, notice period, visa/authorization, relocation, a specific story or challenge detail, personal motivation for this exact company), set status "needs_input", put what you can truthfully write in answer, and ask a precise question in inputPrompt. Use "needs_review" when the answer contains an inferred preference the candidate should confirm.\n${FACTS_RULES}`,
    schema: ANSWERS_SCHEMA,
    content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\n\nJOB:\n${JSON.stringify({ title: job.title, company: job.company, companyDescription: job.companyDescription, requiredSkills: job.requiredSkills, responsibilities: job.responsibilities, salary: job.salary, workplaceType: job.workplaceType })}\n\nMATCH:\n${JSON.stringify({ matchingSkills: analysis?.matchingSkills, transferable: analysis?.transferable, relevantProjects: analysis?.relevantProjects })}\n\nPREVIOUSLY APPROVED ANSWERS (reuse facts and style; do not copy company-specific parts):\n${JSON.stringify(library.slice(0, 15).map((a) => ({ q: a.question, a: a.answer })))}\n\nQUESTIONS (answer every one, same order):\n${base.map((b, i) => `${i + 1}. ${b.question}`).join('\n')}`,
    maxTokens: 16000,
    effort: 'medium',
  });
  const mine = profileSkillSet(profile);
  const facts = JSON.stringify(slimProfile(profile)) + JSON.stringify(library);
  return base.map((b, i) => {
    const a = ai.answers?.[i];
    if (!a || similarity(a.question, b.question) < 0.5) return b;
    // Structural facts (salary/availability) must come from the profile or the user's input
    if (['salary', 'availability', 'authorization', 'relocation'].includes(b.kind) && b.status === 'needs_input') return b;
    if (!verifyBullet(a.answer, facts + JSON.stringify(job), mine)) return { ...b, source: 'template' };
    return { ...b, answer: a.answer, status: a.status, inputPrompt: a.inputPrompt, source: 'ai' };
  });
}

/** Complete an answer that needs the user's input. */
export async function completeAnswer(profile, job, answer, input) {
  if (aiEnabled()) {
    try {
      const r = await aiJson({
        system: `Rewrite one job-application answer for the candidate in first person, using ONLY their profile and the new information they have provided. Keep it concise (40-170 words; one line for salary/availability).\n${FACTS_RULES}`,
        schema: obj({ answer: str() }),
        content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\n\nJOB: ${job.title} at ${job.company}\n\nQUESTION: ${answer.question}\nCURRENT DRAFT: ${answer.answer}\nCANDIDATE'S INPUT: ${input}`,
        maxTokens: 3000,
        effort: 'low',
      });
      return { answer: r.answer, source: 'ai' };
    } catch { /* fall through to template */ }
  }
  const kind = answer.kind;
  if (['salary', 'availability', 'authorization', 'relocation', 'linkedin', 'hear'].includes(kind)) return { answer: input.trim(), source: 'user' };
  const base = answer.answer?.trim();
  return { answer: base ? `${base}\n\n${input.trim()}` : input.trim(), source: 'user' };
}

// ------------------------------------------------------------------ short messages
export function templateMessages(profile, job, analysis) {
  const p = profile.personal;
  const company = job.company || 'your company';
  const role = job.title || 'the open role';
  const matched = uniq([...(analysis?.matchingSkills || []), ...(analysis?.matchedPreferred || [])]).slice(0, 4);
  const exps = (profile.experience || []).slice(0, 2).map((e) => `${e.title} at ${e.company}`);
  const exp = listJoin(exps);
  const sig = [p.fullName, p.email, p.phone, p.linkedin, p.portfolio || p.github].filter(Boolean).join('\n');
  const skillList = matched.length ? matched : Object.values(profile.skills || {}).flat().slice(0, 4);
  const skillStr = listJoin(skillList);
  const id = identityPhrase(profile);
  const idNoInst = identityPhrase(profile, { withInstitution: false });
  const where = p.location ? ` based in ${p.location}` : '';
  const background = `${article(id)} ${id}${where}${exp ? `, with experience as ${exp}` : ''}`;
  return {
    recruiter: `Hi [Recruiter name],\n\nI came across the ${role} position at ${company} and wanted to reach out directly. I'm ${background}.${skillStr ? ` I work with ${skillStr}, which match the role's requirements.` : ''}\n\nWould you be open to a short conversation about the position? I've attached my CV for reference.\n\nThank you,\n${p.fullName}`,
    email: {
      subject: `Application: ${role} – ${p.fullName}`,
      body: `Dear Hiring Team${job.company ? ` at ${job.company}` : ''},\n\nPlease find attached my CV and cover letter for the ${role} position.\n\nI'm ${background}.${skillStr ? ` My skills in ${skillStr} match what you are looking for, and I would be glad to contribute to ${company}.` : ''}\n\nThank you for your time and consideration. I look forward to hearing from you.\n\nKind regards,\n${sig}`,
    },
    linkedin: `Hi [Name], I'm ${p.fullName.split(' ')[0]}, ${article(idNoInst)} ${idNoInst}${p.city ? ` in ${p.city}` : ''}${skillList.length ? ` working with ${listJoin(skillList.slice(0, 3))}` : ''}. I've applied for the ${role} role at ${company} and would love to connect and learn more about the team.`.slice(0, 300),
    intro: `I'm ${p.fullName}, ${background}.${skillStr ? ` I work with ${skillStr}.` : ''}`,
    referral: `Hi [Name],\n\nI hope you're well. I noticed ${company} is hiring for a ${role}${job.applicationUrl ? ` (${job.applicationUrl})` : ''}. With my background as ${article(id)} ${id}${skillStr ? ` and skills in ${skillStr}` : ''}, I think I'd be a good fit.\n\nWould you be comfortable referring me, or sharing any advice about the team? I'm happy to send my CV and a short summary to make it easy.\n\nThank you so much,\n${p.fullName}`,
    followUp: {
      subject: `Following up: ${role} application – ${p.fullName}`,
      body: `Dear Hiring Team,\n\nI applied for the ${role} position at ${company} on [date] and wanted to follow up on my application. I'm still very interested in the role and would welcome the chance to discuss how my ${skillStr ? `experience with ${skillStr}` : 'background'} can help your team.\n\nPlease let me know if you need anything else from me.\n\nKind regards,\n${sig}`,
    },
  };
}

const MSG_SCHEMA = obj({
  coverLetter: str('Full cover letter, 250-380 words, with greeting and sign-off. Sign with name and available contact details only.'),
  recruiter: str(), emailSubject: str(), emailBody: str(), linkedin: str('Max 300 characters'), intro: str('2-3 sentences'),
  referral: str(), followUpSubject: str(), followUpBody: str(),
});

export async function aiLetterAndMessages(profile, job, analysis) {
  const ai = await aiJson({
    system: `You write a cover letter and short outreach messages for the candidate whose profile is given (any profession) for one specific job. The letter should address the company and role, connect real experience to the job's requirements, highlight relevant projects, and sound like a real person (plain, specific, warm, not salesy). Placeholders allowed only in square brackets for unknown recipient names/dates, e.g. [Recruiter name].\n${FACTS_RULES}`,
    schema: MSG_SCHEMA,
    content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\nContact details: ${JSON.stringify({ email: profile.personal.email, phone: profile.personal.phone, github: profile.personal.github, linkedin: profile.personal.linkedin })}\n\nJOB:\n${JSON.stringify(job)}\n\nMATCH:\n${JSON.stringify({ matchingSkills: analysis?.matchingSkills, missingSkills: analysis?.missingSkills, transferable: analysis?.transferable, relevantExperience: analysis?.relevantExperience, relevantProjects: analysis?.relevantProjects })}`,
    maxTokens: 12000,
    effort: 'medium',
  });
  const mine = profileSkillSet(profile);
  const facts = JSON.stringify(profile) + JSON.stringify(job);
  const ok = (t) => verifyBullet(t, facts, mine);
  const base = templateMessages(profile, job, analysis);
  return {
    coverLetter: ok(ai.coverLetter) ? ai.coverLetter : null,
    messages: {
      recruiter: ok(ai.recruiter) ? ai.recruiter : base.recruiter,
      email: ok(ai.emailBody) ? { subject: ai.emailSubject, body: ai.emailBody } : base.email,
      linkedin: ok(ai.linkedin) ? ai.linkedin.slice(0, 300) : base.linkedin,
      intro: ok(ai.intro) ? ai.intro : base.intro,
      referral: ok(ai.referral) ? ai.referral : base.referral,
      followUp: ok(ai.followUpBody) ? { subject: ai.followUpSubject, body: ai.followUpBody } : base.followUp,
    },
  };
}

// ------------------------------------------------------------------ full package
export async function generatePackage(profile, job, analysis, library = []) {
  let cv = templateCv(profile, job, analysis);
  let coverLetter = templateCoverLetter(profile, job, analysis);
  let answers = templateAnswers(profile, job, analysis, library);
  let messages = templateMessages(profile, job, analysis);
  const warnings = [];
  let method = 'template';
  if (aiEnabled()) {
    const [cvR, msgR, ansR] = await Promise.allSettled([aiCv(profile, job, analysis), aiLetterAndMessages(profile, job, analysis), aiAnswers(profile, job, analysis, library)]);
    if (cvR.status === 'fulfilled') cv = cvR.value; else warnings.push(`CV: ${errMsg(cvR.reason)}`);
    if (msgR.status === 'fulfilled') { if (msgR.value.coverLetter) coverLetter = msgR.value.coverLetter; messages = msgR.value.messages; } else warnings.push(`Cover letter: ${errMsg(msgR.reason)}`);
    if (ansR.status === 'fulfilled') answers = ansR.value; else warnings.push(`Answers: ${errMsg(ansR.reason)}`);
    method = warnings.length === 3 ? 'template' : 'ai';
  }
  return { cv, coverLetter, answers, messages, method, warnings };
}

const errMsg = (e) => (e instanceof AiError ? e.message : e?.message || 'generation failed');

// ------------------------------------------------------------------ base (non-tailored) CV
export function baseCv(profile) {
  return templateCv(profile, { title: '', requiredSkills: [], preferredSkills: [] }, null);
}
