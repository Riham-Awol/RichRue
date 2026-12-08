// Conversational onboarding: one question at a time, 8 steps. Every answer is written to the signed-in
// user's OWN draft profile immediately (so nothing is lost), and the profile only becomes active after
// the user reviews and confirms it. Nothing here invents facts: empty answers stay empty.
import { newId } from '../db.js';
import { COUNTRIES, findCountry } from './geo.js';
import { suggestSkills, skillInfo, canonicalSkill, PROFESSIONAL_SKILLS, findSkillsInText, profileSkillSet } from './skills.js';
import { aiEnabled, aiJson, obj, str, arr, FACTS_RULES } from './ai.js';
import { verifyBullet, identityPhrase } from './generator.js';

export const STEPS = ['Personal details', 'Education', 'Experience', 'Skills', 'Projects', 'Job preferences', 'CV upload (optional)', 'Review & confirm'];

const EDU_LEVELS = ['High school / secondary', 'Vocational certificate / diploma', 'Associate degree', "Bachelor's degree", "Master's degree", 'Doctorate (PhD)', 'Professional qualification', 'Other'];
const EXP_TYPES = ['Full-time', 'Part-time', 'Internship', 'Volunteer', 'Freelance', 'Contract', 'Apprenticeship'];
const STAGES = [
  { value: 'experienced', label: 'Yes, I have work experience' },
  { value: 'student', label: "No – I'm still studying" },
  { value: 'graduate', label: "No – I've recently graduated" },
  { value: 'career_changer', label: "I'm changing careers (my experience is in another field)" },
  { value: 'returning', label: "I'm returning to work after a break" },
];
const LEVELS = [
  { value: 'internship', label: 'Internship' }, { value: 'junior', label: 'Entry-level / junior' }, { value: 'mid', label: 'Mid-level' },
  { value: 'experienced', label: 'Experienced' }, { value: 'senior', label: 'Senior / lead' },
];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SAR', 'INR', 'NGN', 'KES', 'ETB', 'ZAR', 'EGP', 'GHS', 'PKR', 'BRL', 'MXN', 'JPY', 'CNY', 'SGD'];
const PROFICIENCY = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

const s = (v) => String(v ?? '').trim();
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,\n;]/)).map(s).filter(Boolean);
const lines = (v) => String(v || '').split(/\n|(?<=\.)\s+(?=[A-Z])/).map((x) => x.replace(/^[\s•\-*–\d.)]+/, '').trim()).filter((x) => x.length > 2);
const yes = (v) => v === true || /^(y|yes|true)$/i.test(s(v));
const month = (v) => (/^\d{4}-\d{2}$/.test(s(v)) ? s(v) : /^\d{4}$/.test(s(v)) ? `${s(v)}-01` : '');
const url = (v) => { const t = s(v); if (!t) return ''; const u = /^https?:\/\//i.test(t) ? t : `https://${t}`; try { new URL(u); return u; } catch { return null; } };

const edu = (p, c) => (p.education || [])[c.eduIdx ?? 0] || {};
const exp = (p, c) => (p.experience || [])[c.expIdx ?? 0] || {};
const proj = (p, c) => (p.projects || [])[c.projIdx ?? 0] || {};
function setAt(p, key, idx, patch) {
  const arr2 = [...(p[key] || [])];
  arr2[idx] = { ...(arr2[idx] || { id: newId() }), ...patch };
  p[key] = arr2;
}
const isTechy = (p) => /(software|computer|developer|programm|information tech|\bit\b|web|data|engineer|cyber|network)/i.test(
  [...(p.education || []).map((e) => e.field), ...(p.experience || []).map((e) => e.title), ...(p.preferences?.targetRoles || [])].join(' '),
);
const background = (p) => [...(p.education || []).map((e) => `${e.field} ${e.degree}`), ...(p.experience || []).map((e) => `${e.title} ${(e.bullets || []).join(' ')} ${(e.skills || []).join(' ')}`), ...(p.preferences?.targetRoles || [])].join('\n');

function addSkills(p, names, fallbackCategory) {
  const skills = { ...(p.skills || {}) };
  const have = profileSkillSet(p);
  for (const raw of names) {
    const name = canonicalSkill(raw);
    if (!name || have.has(name)) continue;
    const cat = skillInfo(name)?.category || fallbackCategory;
    skills[cat] = [...(skills[cat] || []), name];
    have.add(name);
  }
  p.skills = skills;
}
const skillsByCategory = (p, cats) => Object.entries(p.skills || {}).filter(([c]) => cats(c)).flatMap(([, v]) => v);
const PROF_CATS = (c) => ['Professional Skills', 'Soft Skills'].includes(c);

/**
 * Question catalogue. Each question:
 *  step, type, prompt(p,c), help?, options?, suggestions?(p), optional?, value(p,c) (prefill), apply(p, v, c) → error string | undefined,
 *  next(p, v, c) → id of the next question (and may mutate c for loops).
 */
const Q = {
  // ---------------------------------------------------------------- 1. personal
  name: { step: 0, type: 'text', prompt: () => "Let's build your career profile. First, what's your full name as it should appear on your CV?", value: (p) => p.personal.fullName, apply: (p, v) => { if (!s(v)) return 'Please enter your name.'; p.personal.fullName = s(v); }, next: () => 'email' },
  email: { step: 0, type: 'email', prompt: () => 'Which email address should employers use to contact you?', help: 'This can differ from your sign-in email.', value: (p) => p.personal.email, apply: (p, v) => { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s(v))) return 'Enter a valid email address.'; p.personal.email = s(v).toLowerCase(); }, next: () => 'phone' },
  phone: { step: 0, type: 'phone', optional: true, prompt: () => 'What phone number should employers use? Include the country code.', value: (p) => p.personal.phone, apply: (p, v) => { if (s(v) && !/^\+?[\d\s().-]{6,20}$/.test(s(v))) return 'Enter a valid phone number, e.g. +1 555 123 4567.'; p.personal.phone = s(v); }, next: () => 'country' },
  country: { step: 0, type: 'choice', searchable: true, prompt: () => 'Which country do you live in?', help: 'Used to check whether jobs accept applicants from your country.', options: () => COUNTRIES.map((c) => ({ value: c.name, label: c.name })), value: (p) => p.personal.country,
    apply: (p, v) => { const c = findCountry(v); if (!c) return 'Choose your country from the list.'; p.personal.country = c.name; p.personal.location = [p.personal.city, c.name].filter(Boolean).join(', '); }, next: () => 'city' },
  city: { step: 0, type: 'text', optional: true, prompt: (p) => `Which city in ${p.personal.country || 'your country'}?`, value: (p) => p.personal.city, apply: (p, v) => { p.personal.city = s(v); p.personal.location = [s(v), p.personal.country].filter(Boolean).join(', '); }, next: () => 'linkedin' },
  linkedin: { step: 0, type: 'url', optional: true, prompt: () => 'Do you have a LinkedIn profile? Paste the link (or skip).', value: (p) => p.personal.linkedin, apply: (p, v) => { const u = url(v); if (u === null || (u && !/linkedin\.com/i.test(u))) return 'Paste a linkedin.com profile link, or skip.'; p.personal.linkedin = u; }, next: () => 'portfolio' },
  portfolio: { step: 0, type: 'url', optional: true, prompt: () => 'A portfolio or personal website? (skip if you have none)', value: (p) => p.personal.portfolio, apply: (p, v) => { const u = url(v); if (u === null) return 'That does not look like a link.'; p.personal.portfolio = u; }, next: () => 'github' },
  github: { step: 0, type: 'url', optional: true, prompt: () => 'A GitHub (or similar work-sample) profile? Skip if not relevant to your field.', value: (p) => p.personal.github, apply: (p, v) => { const u = url(v); if (u === null) return 'That does not look like a link.'; p.personal.github = u; }, next: () => 'edu_level' },

  // ---------------------------------------------------------------- 2. education (repeatable)
  edu_level: { step: 1, type: 'choice', prompt: (p, c) => (c.eduIdx ? 'What level was this other qualification?' : "Now your education. What's your highest (or current) level of education?"), options: () => [...EDU_LEVELS, 'No formal qualification yet'].map((x) => ({ value: x, label: x })), value: (p, c) => edu(p, c).level,
    apply: (p, v, c) => { if (!s(v)) return 'Choose one option.'; if (v === 'No formal qualification yet') { c.noEdu = true; return; } c.noEdu = false; setAt(p, 'education', c.eduIdx || 0, { level: s(v) }); },
    next: (p, v, c) => (c.noEdu ? 'certs' : 'edu_field') },
  edu_field: { step: 1, type: 'text', prompt: () => 'What did you study (field or major)?', placeholder: 'e.g. Accounting, Nursing, Computer Science, Graphic Design', value: (p, c) => edu(p, c).field, apply: (p, v, c) => { if (!s(v)) return 'Enter your field of study.'; setAt(p, 'education', c.eduIdx || 0, { field: s(v) }); }, next: () => 'edu_degree' },
  edu_degree: { step: 1, type: 'text', optional: true, prompt: () => 'What is the exact name of the degree or qualification?', placeholder: 'e.g. BSc, BA, Diploma in Nursing', help: 'Skip if you are not sure – it will be left blank rather than guessed.', value: (p, c) => edu(p, c).degree, apply: (p, v, c) => setAt(p, 'education', c.eduIdx || 0, { degree: s(v) }), next: () => 'edu_institution' },
  edu_institution: { step: 1, type: 'text', prompt: () => 'Which school, college or university?', value: (p, c) => edu(p, c).institution, apply: (p, v, c) => { if (!s(v)) return 'Enter the institution name.'; setAt(p, 'education', c.eduIdx || 0, { institution: s(v) }); }, next: () => 'edu_current' },
  edu_current: { step: 1, type: 'yesno', prompt: () => 'Are you currently studying there?', value: (p, c) => (edu(p, c).status ? edu(p, c).status === 'current' : undefined), apply: (p, v, c) => setAt(p, 'education', c.eduIdx || 0, { status: yes(v) ? 'current' : 'completed' }), next: () => 'edu_start' },
  edu_start: { step: 1, type: 'month', optional: true, prompt: () => 'When did you start?', value: (p, c) => edu(p, c).startDate, apply: (p, v, c) => setAt(p, 'education', c.eduIdx || 0, { startDate: month(v) }), next: () => 'edu_end' },
  edu_end: { step: 1, type: 'month', optional: true, prompt: (p, c) => (edu(p, c).status === 'current' ? 'When do you expect to graduate?' : 'When did you graduate?'), value: (p, c) => edu(p, c).endDate, apply: (p, v, c) => setAt(p, 'education', c.eduIdx || 0, { endDate: month(v) }), next: () => 'edu_more' },
  edu_more: { step: 1, type: 'yesno', prompt: () => 'Would you like to add another qualification?', value: () => undefined, apply: () => {}, next: (p, v, c) => { if (yes(v)) { c.eduIdx = (p.education || []).length; return 'edu_level'; } return 'certs'; } },
  certs: { step: 1, type: 'list', optional: true, prompt: () => 'Do you hold any certifications or licences? Add one per line as "Name – Issuer – Year" (skip if none).', placeholder: 'e.g. ACCA Applied Knowledge – ACCA – 2023', value: (p) => (p.certifications || []).map((x) => [x.name, x.issuer, x.date].filter(Boolean).join(' – ')).join('\n'),
    apply: (p, v) => { p.certifications = (Array.isArray(v) ? v : String(v || '').split('\n')).map(s).filter(Boolean).map((l) => { const [name, issuer = '', date = ''] = l.split(/\s+[–-]\s+/); return { id: newId(), name: s(name), issuer: s(issuer), date: s(date), url: '' }; }).filter((x) => x.name); }, next: () => 'stage' },

  // ---------------------------------------------------------------- 3. experience (repeatable; separate path without experience)
  stage: { step: 2, type: 'choice', prompt: () => 'Have you worked before? Every path is welcome here – internships, volunteering and part-time work count too.', options: () => STAGES, value: (p) => p.preferences.careerStage,
    apply: (p, v) => { if (!STAGES.some((x) => x.value === v)) return 'Choose one option.'; p.preferences.careerStage = v; },
    next: (p, v, c) => { if (['experienced', 'career_changer', 'returning'].includes(v)) { c.expIdx = 0; return 'exp_title'; } return 'noexp_add'; } },
  noexp_add: { step: 2, type: 'yesno', prompt: (p) => `No problem – many employers hire ${p.preferences.careerStage === 'student' ? 'students' : 'graduates'} based on education, projects and potential. Do you have any internship, volunteering, part-time, freelance or campus-leadership experience to add?`, value: () => undefined, apply: () => {},
    next: (p, v, c) => { if (yes(v)) { c.expIdx = (p.experience || []).length; return 'exp_title'; } return 'skills_technical'; } },
  exp_title: { step: 2, type: 'text', prompt: (p, c) => (c.expIdx ? "What was your job title in this role?" : 'What is (or was) your most recent job title?'), placeholder: 'e.g. Junior Accountant, Staff Nurse, Volunteer Teacher', value: (p, c) => exp(p, c).title, apply: (p, v, c) => { if (!s(v)) return 'Enter the job title.'; setAt(p, 'experience', c.expIdx || 0, { title: s(v) }); }, next: () => 'exp_company' },
  exp_company: { step: 2, type: 'text', prompt: () => 'Which company or organisation?', value: (p, c) => exp(p, c).company, apply: (p, v, c) => { if (!s(v)) return 'Enter the organisation name.'; setAt(p, 'experience', c.expIdx || 0, { company: s(v) }); }, next: () => 'exp_type' },
  exp_type: { step: 2, type: 'choice', prompt: () => 'What type of role was it?', options: () => EXP_TYPES.map((x) => ({ value: x, label: x })), value: (p, c) => exp(p, c).type, apply: (p, v, c) => setAt(p, 'experience', c.expIdx || 0, { type: s(v) }), next: () => 'exp_start' },
  exp_start: { step: 2, type: 'month', optional: true, prompt: () => 'When did you start?', value: (p, c) => exp(p, c).startDate, apply: (p, v, c) => setAt(p, 'experience', c.expIdx || 0, { startDate: month(v) }), next: () => 'exp_current' },
  exp_current: { step: 2, type: 'yesno', prompt: () => 'Do you still work there?', value: (p, c) => exp(p, c).current, apply: (p, v, c) => setAt(p, 'experience', c.expIdx || 0, { current: yes(v), ...(yes(v) ? { endDate: '' } : {}) }), next: (p, v) => (yes(v) ? 'exp_resp' : 'exp_end') },
  exp_end: { step: 2, type: 'month', optional: true, prompt: () => 'When did it end?', value: (p, c) => exp(p, c).endDate, apply: (p, v, c) => setAt(p, 'experience', c.expIdx || 0, { endDate: month(v) }), next: () => 'exp_resp' },
  exp_resp: { step: 2, type: 'longtext', prompt: (p, c) => `What were your main responsibilities as ${exp(p, c).title || 'this role'}? Write them in your own words, one per line.`, help: 'Describe only what you actually did. I can tidy the wording, but I will not add anything.', value: (p, c) => (exp(p, c).bullets || []).join('\n'),
    apply: async (p, v, c) => { const raw = lines(v); if (!raw.length) return 'Add at least one responsibility.'; setAt(p, 'experience', c.expIdx || 0, { bullets: await tidyBullets(raw, p), rawResponsibilities: s(v) }); }, next: () => 'exp_tools' },
  exp_tools: { step: 2, type: 'tags', optional: true, prompt: () => 'Which tools, software, methods or equipment did you use in this role?', suggestions: (p, c) => suggestSkills(`${exp(p, c).title} ${(exp(p, c).bullets || []).join(' ')}`, 16), value: (p, c) => exp(p, c).skills || [],
    apply: (p, v, c) => { const tools = list(v).map(canonicalSkill); setAt(p, 'experience', c.expIdx || 0, { skills: tools }); addSkills(p, tools, 'Tools'); }, next: () => 'exp_achievements' },
  exp_achievements: { step: 2, type: 'longtext', optional: true, prompt: () => 'Any achievements you are proud of in this role? One per line. Only include results you can stand behind – skip if none come to mind.', value: (p, c) => (exp(p, c).achievements || []).join('\n'),
    apply: (p, v, c) => {
      // achievements are the user's own words and become CV bullets (replacing earlier achievement answers)
      const e = exp(p, c); const ach = lines(v).map((b) => (/[.!?]$/.test(b) ? b : `${b}.`));
      setAt(p, 'experience', c.expIdx || 0, { achievements: ach, bullets: [...(e.bullets || []).filter((b) => !(e.achievements || []).includes(b)), ...ach] });
    }, next: () => 'exp_more' },
  exp_more: { step: 2, type: 'yesno', prompt: () => 'Would you like to add another role (including internships or volunteering)?', value: () => undefined, apply: () => {}, next: (p, v, c) => { if (yes(v)) { c.expIdx = (p.experience || []).length; return 'exp_title'; } return 'skills_technical'; } },

  // ---------------------------------------------------------------- 4. skills
  skills_technical: { step: 3, type: 'tags', prompt: () => 'Which technical or job-specific skills do you have? Pick from the suggestions or type your own.', help: 'Only add skills you genuinely have. Things you are still learning come later.', suggestions: (p) => suggestSkills(background(p), 30).filter((x) => !PROFESSIONAL_SKILLS.includes(x)),
    value: (p) => skillsByCategory(p, (c) => !PROF_CATS(c) && c !== 'Tools' && c !== 'Programming Languages'), apply: (p, v) => { if (!list(v).length) return 'Add at least one skill.'; addSkills(p, list(v), 'Technical Skills'); }, next: (p) => (isTechy(p) ? 'skills_programming' : 'skills_tools') },
  skills_programming: { step: 3, type: 'tags', optional: true, prompt: () => 'Which programming languages do you use? (skip if they are already listed)', suggestions: () => ['JavaScript', 'TypeScript', 'Python', 'Java', 'C#', 'C++', 'PHP', 'Go', 'Kotlin', 'Swift', 'Dart', 'SQL', 'R'], value: () => [], apply: (p, v) => addSkills(p, list(v), 'Programming Languages'), next: () => 'skills_tools' },
  skills_tools: { step: 3, type: 'tags', optional: true, prompt: () => 'Which software or tools are you comfortable with?', suggestions: (p) => ['Microsoft Excel', 'Microsoft Word', 'PowerPoint', 'Google Workspace', ...suggestSkills(background(p), 20)].filter((x, i, a) => a.indexOf(x) === i && !profileSkillSet(p).has(x)).slice(0, 20), value: () => [], apply: (p, v) => addSkills(p, list(v), 'Tools'), next: () => 'skills_professional' },
  skills_professional: { step: 3, type: 'tags', optional: true, prompt: () => 'Which professional skills describe you best?', suggestions: () => PROFESSIONAL_SKILLS, value: (p) => skillsByCategory(p, PROF_CATS), apply: (p, v) => addSkills(p, list(v), 'Professional Skills'), next: () => 'skills_levels' },
  skills_levels: { step: 3, type: 'ratings', optional: true, prompt: () => 'How would you rate yourself on your main skills? (optional – used to word things honestly)', options: () => PROFICIENCY.map((x) => ({ value: x, label: x })),
    items: (p) => Object.entries(p.skills || {}).filter(([c]) => !PROF_CATS(c)).flatMap(([, v]) => v).slice(0, 15), value: (p) => p.skillLevels || {},
    apply: (p, v) => { const out = {}; for (const [k, lv] of Object.entries(v && typeof v === 'object' ? v : {})) if (PROFICIENCY.includes(lv)) out[k] = lv; p.skillLevels = out; }, next: () => 'skills_learning' },
  skills_learning: { step: 3, type: 'tags', optional: true, prompt: () => 'Are you currently learning anything new? These are shown as "learning", never as skills you have.', value: (p) => p.learning || [], apply: (p, v) => { const mine = profileSkillSet(p); p.learning = list(v).map(canonicalSkill).filter((x) => !mine.has(x)); }, next: () => 'proj_any' },

  // ---------------------------------------------------------------- 5. projects (repeatable)
  proj_any: { step: 4, type: 'yesno', prompt: () => 'Do you have projects that show your abilities – academic, personal, work, volunteer or freelance?', value: () => undefined, apply: () => {}, next: (p, v, c) => { if (yes(v)) { c.projIdx = (p.projects || []).length; return 'proj_name'; } return 'pref_roles'; } },
  proj_name: { step: 4, type: 'text', prompt: () => "What is the project's name?", value: (p, c) => proj(p, c).name, apply: (p, v, c) => { if (!s(v)) return 'Enter a project name.'; setAt(p, 'projects', c.projIdx || 0, { name: s(v), screenshots: proj(p, c).screenshots || [] }); }, next: () => 'proj_problem' },
  proj_problem: { step: 4, type: 'longtext', prompt: () => 'What problem did it solve, or what was its goal?', value: (p, c) => proj(p, c).description, apply: (p, v, c) => { if (!s(v)) return 'A sentence or two is enough.'; setAt(p, 'projects', c.projIdx || 0, { description: s(v) }); }, next: () => 'proj_tech' },
  proj_tech: { step: 4, type: 'tags', optional: true, prompt: () => 'Which tools, technologies or methods did you use?', suggestions: (p, c) => suggestSkills(proj(p, c).description || '', 12), value: (p, c) => proj(p, c).technologies || [], apply: (p, v, c) => setAt(p, 'projects', c.projIdx || 0, { technologies: list(v).map(canonicalSkill) }), next: () => 'proj_role' },
  proj_role: { step: 4, type: 'longtext', prompt: () => 'What was your personal contribution? One point per line.', value: (p, c) => (proj(p, c).bullets || []).join('\n'), apply: async (p, v, c) => { const raw = lines(v); setAt(p, 'projects', c.projIdx || 0, { bullets: raw.length ? await tidyBullets(raw, p) : [], role: proj(p, c).role || '' }); }, next: () => 'proj_links' },
  proj_links: { step: 4, type: 'text', optional: true, prompt: () => 'Any links to it (repository, live site, document, case study)? Separate with commas.', value: (p, c) => [proj(p, c).githubUrl, proj(p, c).liveUrl].filter(Boolean).join(', '),
    apply: (p, v, c) => { const links = list(v).map(url); if (links.some((x) => x === null)) return 'One of those does not look like a link.'; const repo = links.find((x) => /github|gitlab|bitbucket/i.test(x)) || ''; setAt(p, 'projects', c.projIdx || 0, { githubUrl: repo, liveUrl: links.find((x) => x !== repo) || '' }); }, next: () => 'proj_images' },
  proj_images: { step: 4, type: 'images', optional: true, prompt: () => 'Would you like to add screenshots or images of the project? (optional)', projectId: (p, c) => proj(p, c).id, value: (p, c) => proj(p, c).screenshots || [], apply: () => {}, next: () => 'proj_more' },
  proj_more: { step: 4, type: 'yesno', prompt: () => 'Add another project?', value: () => undefined, apply: () => {}, next: (p, v, c) => { if (yes(v)) { c.projIdx = (p.projects || []).length; return 'proj_name'; } return 'pref_roles'; } },

  // ---------------------------------------------------------------- 6. preferences
  pref_roles: { step: 5, type: 'tags', prompt: () => 'Which roles are you looking for? Add as many as you like.', suggestions: (p) => roleSuggestions(p), value: (p) => p.preferences.targetRoles || [], apply: (p, v) => { if (!list(v).length) return 'Add at least one role.'; p.preferences.targetRoles = list(v); }, next: () => 'pref_modes' },
  pref_modes: { step: 5, type: 'multi', prompt: () => 'Which ways of working suit you?', options: () => [{ value: 'remote', label: 'Remote' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'onsite', label: 'On-site' }], value: (p) => p.preferences.workModes || [], apply: (p, v) => { const m = list(v).filter((x) => ['remote', 'hybrid', 'onsite'].includes(x)); if (!m.length) return 'Choose at least one.'; p.preferences.workModes = m; }, next: () => 'pref_countries' },
  pref_countries: { step: 5, type: 'tags', optional: true, prompt: () => 'Which countries would you like to work in (or for)? Leave empty if you are open to any.', suggestions: (p) => [p.personal.country, 'United States', 'United Kingdom', 'Germany', 'Canada', 'United Arab Emirates'].filter(Boolean), value: (p) => p.preferences.countries || [],
    apply: (p, v) => { const bad = list(v).filter((x) => !findCountry(x)); if (bad.length) return `Unknown country: ${bad[0]}`; p.preferences.countries = list(v).map((x) => findCountry(x).name); }, next: () => 'pref_levels' },
  pref_levels: { step: 5, type: 'multi', prompt: () => 'Which job levels are you targeting?', options: () => LEVELS, value: (p) => p.preferences.levels || [], apply: (p, v) => { const l = list(v).filter((x) => LEVELS.some((y) => y.value === x)); if (!l.length) return 'Choose at least one.'; p.preferences.levels = l; }, next: () => 'pref_salary' },
  pref_salary: { step: 5, type: 'text', optional: true, prompt: () => 'What salary are you expecting? Include the currency and period (skip if you prefer to answer per application).', placeholder: 'e.g. 1,200 USD per month', value: (p) => p.preferences.salaryExpectation,
    apply: (p, v) => { p.preferences.salaryExpectation = s(v); const m = s(v).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k)?/i); p.preferences.salaryMin = m ? Number(m[1]) * (m[2] ? 1000 : 1) : null; const cur = CURRENCIES.find((x) => new RegExp(`\\b${x}\\b`, 'i').test(s(v))) || (/\$/.test(s(v)) ? 'USD' : /€/.test(s(v)) ? 'EUR' : /£/.test(s(v)) ? 'GBP' : ''); p.preferences.salaryCurrency = cur; p.preferences.salaryPeriod = /month|mo\b/i.test(s(v)) ? 'month' : /hour|hr\b/i.test(s(v)) ? 'hour' : 'year'; },
    next: () => 'pref_currencies' },
  pref_currencies: { step: 5, type: 'multi', optional: true, prompt: () => 'Which currencies would you like to be paid in?', options: () => CURRENCIES.map((x) => ({ value: x, label: x })), value: (p) => p.preferences.currencies || [], apply: (p, v) => { p.preferences.currencies = list(v).filter((x) => CURRENCIES.includes(x)); }, next: () => 'pref_start' },
  pref_start: { step: 5, type: 'choice', prompt: () => 'When could you start a new job?', options: () => ['Immediately', 'Within 2 weeks', 'Within 1 month', 'Within 2–3 months', 'After I graduate'].map((x) => ({ value: x, label: x })), allowOther: true, value: (p) => p.preferences.availability, apply: (p, v) => { if (!s(v)) return 'Choose an option or type a date.'; p.preferences.availability = s(v); }, next: () => 'pref_relocate' },
  pref_relocate: { step: 5, type: 'choice', prompt: () => 'Would you relocate for the right job?', options: () => [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'maybe', label: 'Depends on the offer' }], value: (p) => (p.preferences.willingToRelocate === true ? 'yes' : p.preferences.willingToRelocate === false ? 'no' : p.preferences.relocationNote ? 'maybe' : undefined),
    apply: (p, v) => { p.preferences.willingToRelocate = v === 'yes' ? true : v === 'no' ? false : null; p.preferences.relocationNote = v === 'maybe' ? 'Depends on the offer' : ''; }, next: () => 'pref_visa' },
  pref_visa: { step: 5, type: 'choice', prompt: () => 'Would you need visa sponsorship to work in the countries you are targeting?', options: () => [{ value: 'no', label: 'No – I am already allowed to work there' }, { value: 'yes', label: 'Yes – I would need sponsorship' }, { value: 'depends', label: 'It depends on the country' }],
    value: (p) => (p.preferences.requiresSponsorship === true ? 'yes' : p.preferences.requiresSponsorship === false ? 'no' : undefined),
    apply: (p, v) => { p.preferences.requiresSponsorship = v === 'yes' ? true : v === 'no' ? false : null; p.preferences.workAuthorization = v === 'no' ? `Authorized to work in ${(p.preferences.countries || []).join(', ') || p.personal.country}` : v === 'yes' ? 'Requires visa sponsorship' : 'Depends on the country'; }, next: () => 'cv' },

  // ---------------------------------------------------------------- 7. optional CV
  cv: { step: 6, type: 'cv', optional: true, prompt: () => 'Optional: upload your existing CV (PDF, DOCX or TXT). I will compare it with your answers and show you anything new or conflicting – you choose what to keep.', value: () => undefined, apply: () => {}, next: () => 'review' },
};

function roleSuggestions(p) {
  const out = [...(p.experience || []).map((e) => e.title)];
  const f = (p.education || []).map((e) => e.field).join(' ').toLowerCase();
  const map = [
    [/account|finance/, ['Junior Accountant', 'Accounts Assistant', 'Financial Analyst', 'Audit Associate']],
    [/nurs|health|medic|pharm/, ['Staff Nurse', 'Clinical Officer', 'Healthcare Assistant', 'Pharmacy Technician']],
    [/design|art/, ['Graphic Designer', 'UI/UX Designer', 'Junior Product Designer']],
    [/comput|software|information|it\b/, ['Junior Software Developer', 'Frontend Developer', 'QA Engineer', 'IT Support Specialist']],
    [/market|communication|media/, ['Marketing Assistant', 'Content Writer', 'Social Media Coordinator']],
    [/business|management|economics/, ['Business Analyst', 'Operations Assistant', 'Project Coordinator']],
    [/educat|teach/, ['Teacher', 'Teaching Assistant', 'Tutor']],
    [/civil|mechanic|electric/, ['Graduate Engineer', 'Site Engineer', 'Junior Design Engineer']],
    [/law|legal/, ['Legal Assistant', 'Paralegal', 'Compliance Officer']],
    [/data|statistic/, ['Data Analyst', 'Junior Data Analyst', 'Research Assistant']],
  ];
  for (const [rx, roles] of map) if (rx.test(f)) out.push(...roles);
  return [...new Set(out.filter(Boolean))].slice(0, 12);
}

/** Tidy the user's own wording into CV bullets. AI may only rephrase: anything adding skills or numbers is dropped. */
async function tidyBullets(raw, profile) {
  const clean = raw.map((b) => b.charAt(0).toUpperCase() + b.slice(1)).map((b) => (/[.!?]$/.test(b) ? b : `${b}.`));
  if (!aiEnabled()) return clean;
  try {
    const out = await aiJson({
      system: `Rewrite each line as one concise CV bullet in the same language and the same meaning. Start with a verb where natural. Never add tools, numbers, outcomes, scope or responsibilities that are not in the line. Keep "helped"/"assisted"/"exposure" wording if present. Return exactly one bullet per input line, in order.\n${FACTS_RULES}`,
      schema: obj({ bullets: arr(str()) }),
      content: JSON.stringify(raw),
      maxTokens: 2000,
      effort: 'low',
    });
    const mine = profileSkillSet(profile);
    return clean.map((orig, i) => { const b = out.bullets?.[i]; return b && verifyBullet(b, raw[i], mine) ? b : orig; });
  } catch {
    return clean;
  }
}

// ---------------------------------------------------------------- public API
export const FIRST = 'name';

function ob(profile) {
  return { status: 'not_started', qid: null, ctx: {}, history: [], ...(profile.onboarding || {}) };
}

/** Serialisable description of the current question for the client. */
export function describe(profile) {
  const o = ob(profile);
  if (o.status === 'complete') return { status: 'complete', steps: STEPS };
  const qid = o.qid || FIRST;
  if (qid === 'review' || o.status === 'review') return { status: 'review', step: 7, steps: STEPS, missing: missingInfo(profile) };
  const q = Q[qid];
  const c = o.ctx || {};
  return {
    status: o.status === 'not_started' ? 'not_started' : 'in_progress',
    steps: STEPS,
    question: {
      id: qid, step: q.step, stepTitle: STEPS[q.step], type: q.type, prompt: q.prompt(profile, c), help: q.help || '', placeholder: q.placeholder || '',
      optional: !!q.optional, searchable: !!q.searchable, allowOther: !!q.allowOther,
      options: q.options ? q.options(profile, c) : undefined,
      suggestions: q.suggestions ? q.suggestions(profile, c) : undefined,
      items: q.items ? q.items(profile, c) : undefined,
      projectId: q.projectId ? q.projectId(profile, c) : undefined,
      value: q.value ? q.value(profile, c) : undefined,
    },
    canGoBack: (o.history || []).length > 0,
    transcript: (o.transcript || []).slice(-40),
  };
}

const display = (v) => (Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join(', ') : v === true ? 'Yes' : v === false ? 'No' : s(v));

/** Apply an answer to the current question. Returns { profile, error }. `skip` = optional question skipped. */
export async function answer(profile, { qid, value, skip = false }) {
  const o = ob(profile);
  const current = o.qid || FIRST;
  if (o.status === 'complete') return { error: 'Your profile is already confirmed. Edit it in My Career Profile.' };
  if (qid !== current) return { error: 'That question is no longer current – please answer the question shown.', stale: true };
  const q = Q[current];
  const c = { ...(o.ctx || {}) };
  const p = structuredClone(profile);
  p.personal = { ...(p.personal || {}) };
  p.preferences = { ...(p.preferences || {}) };
  if (skip && !q.optional) return { error: 'This question is needed to build your profile.' };
  if (!skip) {
    const err = await q.apply(p, value, c);
    if (err) return { error: err };
  }
  const nextId = skip && current.endsWith('_more') ? q.next(p, false, c) : q.next(p, skip ? undefined : value, c);
  const transcript = [...(o.transcript || []), { qid: current, q: q.prompt(profile, o.ctx || {}), a: skip ? '(skipped)' : display(value) }].slice(-200);
  p.onboarding = { status: nextId === 'review' ? 'review' : 'in_progress', qid: nextId, ctx: c, history: [...(o.history || []), { qid: current, ctx: o.ctx || {} }].slice(-300), transcript };
  return { profile: p };
}

export function back(profile) {
  const o = ob(profile);
  const hist = [...(o.history || [])];
  const prev = hist.pop();
  if (!prev) return profile;
  return { ...profile, onboarding: { ...o, status: 'in_progress', qid: prev.qid, ctx: prev.ctx || {}, history: hist, transcript: (o.transcript || []).slice(0, -1) } };
}

/** Jump straight to review (e.g. after uploading a CV). Required details are re-checked on confirm. */
export function skipToReview(profile) {
  const o = ob(profile);
  return { ...profile, onboarding: { ...o, status: 'review', qid: 'review', history: [...(o.history || []), { qid: o.qid || FIRST, ctx: o.ctx || {} }] } };
}

/** What is still missing for a useful profile, with the onboarding question that collects it. */
export function missingInfo(p) {
  const m = [];
  const pp = p.personal || {};
  const pref = p.preferences || {};
  if (!s(pp.fullName)) m.push({ key: 'name', label: 'Full name', required: true });
  if (!s(pp.email)) m.push({ key: 'email', label: 'Contact email', required: true });
  if (!findCountry(pp.country)) m.push({ key: 'country', label: 'Country', required: true });
  if (!(p.education || []).length && !(p.experience || []).length && !(p.projects || []).length) m.push({ key: 'background', label: 'At least one education, experience or project entry', required: true });
  if (!Object.values(p.skills || {}).flat().length) m.push({ key: 'skills', label: 'At least one skill', required: true });
  if (!(pref.targetRoles || []).length) m.push({ key: 'roles', label: 'Target roles', required: true });
  if (!s(pp.phone)) m.push({ key: 'phone', label: 'Phone number' });
  for (const e of p.education || []) if (!e.endDate) m.push({ key: `edu-${e.id}`, label: `${e.status === 'current' ? 'Expected graduation' : 'Graduation'} date – ${e.institution || e.field || 'education'}` });
  for (const e of p.experience || []) if (!e.startDate) m.push({ key: `exp-${e.id}`, label: `Start date – ${e.title || 'role'} at ${e.company || ''}` });
  if (!s(pref.salaryExpectation)) m.push({ key: 'salary', label: 'Salary expectation (asked per application if left empty)' });
  if (pref.requiresSponsorship === undefined || (pref.requiresSponsorship === null && !pref.workAuthorization)) m.push({ key: 'visa', label: 'Visa sponsorship answer' });
  return m;
}

// ---------------------------------------------------------------- summary (review step)
export function templateSummary(p) {
  const parts = [];
  const name = identityPhrase(p);
  const exps = p.experience || [];
  const allSkills = Object.entries(p.skills || {}).filter(([c]) => !PROF_CATS(c)).flatMap(([, v]) => v);
  const stage = p.preferences?.careerStage;
  parts.push(`${name.charAt(0).toUpperCase()}${name.slice(1)}${p.personal?.country ? ` based in ${[p.personal.city, p.personal.country].filter(Boolean).join(', ')}` : ''}.`);
  if (exps.length) {
    const roles = exps.slice(0, 2).map((e) => `${e.type && !/full-time/i.test(e.type) ? `${e.type.toLowerCase()} ` : ''}${e.title} at ${e.company}`).join(' and ');
    parts.push(`Experience includes ${roles}.`);
  } else if (['student', 'graduate'].includes(stage) && (p.projects || []).length) {
    parts.push(`Hands-on work includes ${(p.projects || []).slice(0, 2).map((x) => x.name).join(' and ')}.`);
  }
  if (allSkills.length) parts.push(`Skills include ${allSkills.slice(0, 6).join(', ')}.`);
  if ((p.learning || []).length) parts.push(`Currently learning ${p.learning.slice(0, 3).join(', ')}.`);
  if ((p.preferences?.targetRoles || []).length) parts.push(`Looking for ${p.preferences.targetRoles.slice(0, 3).join(', ')} roles.`);
  return parts.join(' ');
}

export async function generateSummary(p) {
  const base = templateSummary(p);
  if (!aiEnabled()) return { summary: base, method: 'template' };
  try {
    const { summary } = await aiJson({
      system: `Write a 2-4 sentence professional profile summary for this candidate's CV, in the first person omitted (CV style). Use only facts in the profile JSON.\n${FACTS_RULES}`,
      schema: obj({ summary: str() }),
      content: JSON.stringify({ personal: { country: p.personal?.country, city: p.personal?.city }, education: p.education, experience: p.experience, skills: p.skills, skillLevels: p.skillLevels, learning: p.learning, projects: (p.projects || []).map((x) => ({ name: x.name, description: x.description, technologies: x.technologies })), certifications: p.certifications, preferences: { careerStage: p.preferences?.careerStage, targetRoles: p.preferences?.targetRoles } }),
      maxTokens: 1500,
      effort: 'low',
    });
    const facts = JSON.stringify(p);
    const mine = profileSkillSet(p);
    if (summary && verifyBullet(summary, facts, mine) && !findSkillsInText(summary).some((x) => (p.learning || []).includes(x) && !mine.has(x))) return { summary, method: 'ai' };
    return { summary: base, method: 'template', note: 'The AI summary mentioned something not in your profile, so a factual template was used.' };
  } catch (e) {
    return { summary: base, method: 'template', note: e.message };
  }
}

export { Q as QUESTIONS };
