// Interview preparation for one job, built only from the signed-in user's own profile.
import { aiEnabled, aiJson, obj, str, arr, en, bool, FACTS_RULES, AiError } from './ai.js';
import { slimProfile } from './matcher.js';
import { verifyBullet, identityPhrase, fmtRange } from './generator.js';
import { profileSkillSet } from './skills.js';
import { newId } from '../db.js';

const CATS = ['Introduction', 'Experience & skills', 'Behavioural', 'Role-specific', 'Gaps & growth', 'Motivation'];

export function templateInterviewPrep(profile, job, analysis) {
  const qs = [];
  const add = (category, question, why, outline, evidence = [], needsInput = false) => qs.push({ id: newId(), category, question, why, outline, evidence, needsInput });
  const exps = profile.experience || [];
  const relExp = (analysis?.relevantExperience || []).map((r) => exps.find((e) => e.id === r.id)).filter(Boolean);
  const relProj = (analysis?.relevantProjects || []).map((r) => (profile.projects || []).find((p) => p.id === r.id)).filter(Boolean);
  const evidenceFor = (skill) => [
    ...exps.filter((e) => (e.skills || []).includes(skill) || (e.bullets || []).some((b) => b.toLowerCase().includes(skill.toLowerCase()))).map((e) => `${e.title} at ${e.company}${e.startDate ? ` (${fmtRange(e.startDate, e.endDate, e.current)})` : ''}`),
    ...(profile.projects || []).filter((p) => (p.technologies || []).includes(skill)).map((p) => `Project: ${p.name}`),
  ].slice(0, 3);
  const role = job.title || 'this role';
  const company = job.company || 'the company';

  add('Introduction', 'Tell me about yourself.', 'Almost every interview opens with this; it sets the frame for the rest.', [
    `Start with who you are now: ${identityPhrase(profile)}.`,
    relExp.length ? `Pick 1–2 experiences most relevant to ${role}: ${relExp.slice(0, 2).map((e) => `${e.title} at ${e.company}`).join('; ')}.` : 'Mention the education, projects or volunteering most relevant to this role.',
    (analysis?.matchingSkills || []).length ? `Name the skills that match the posting: ${analysis.matchingSkills.slice(0, 4).join(', ')}.` : 'Name 2–3 skills from your profile that the posting asks for.',
    `Close with why you applied for ${role} at ${company} (keep it to one sentence).`,
  ], relExp.slice(0, 2).map((e) => `${e.title} at ${e.company}`));

  const evidencedEss = (analysis?.evidencedSkills || []).filter((x) => x.essential).map((x) => x.skill);
  for (const skill of [...(analysis?.matchingSkills || []).slice(0, 3), ...evidencedEss.slice(0, 1)]) {
    add('Experience & skills', `Can you walk me through an example of your work involving ${skill}?`, `${skill} is an essential requirement in the posting.`, [
      'Situation: where and when (job, internship, course or project).',
      `Task: what you needed to achieve with ${skill}.`,
      'Action: the specific steps you took yourself.',
      'Result: what changed – only state results you can back up.',
    ], evidenceFor(skill), !evidenceFor(skill).length);
  }
  for (const resp of (job.responsibilities || []).slice(0, 2)) {
    add('Role-specific', `How would you approach this part of the job: "${resp.replace(/\.$/, '')}"?`, 'Interviewers often turn listed responsibilities into scenario questions.', [
      'Explain how you would start (clarify goals, ask questions, gather information).',
      'Describe the steps you would take, using tools or methods from your profile.',
      'Mention how you would check quality and communicate progress.',
    ], []);
  }
  add('Behavioural', 'Tell me about a time you faced a difficult problem and how you solved it.', 'Tests problem-solving and ownership.', [
    'Choose one real example (work, study, project or volunteering).',
    'Use STAR: Situation, Task, Action, Result.',
    'Focus on what you did and what you learned.',
  ], relProj.slice(0, 1).map((p) => `Possible example: ${p.name}`), true);
  add('Behavioural', 'Describe a time you worked with someone who disagreed with you.', 'Tests teamwork and communication.', [
    'Briefly set the context and the disagreement.', 'Explain how you listened and found common ground.', 'Share the outcome and what you would repeat.',
  ], [], true);
  const gaps = [...(analysis?.missingSkills || []).map((x) => [x, true]), ...(analysis?.missingPreferred || []).map((x) => [x, false])].slice(0, 3);
  for (const [t, essential] of gaps) {
    const via = (analysis?.transferable || []).find((x) => x.skill === t);
    add('Gaps & growth', `This role uses ${t}. What is your experience with it?`, `${t} is listed as ${essential ? 'essential' : 'a plus'} and is not in your profile – be ready to answer honestly.`, [
      `Be honest: you have not used ${t} professionally yet.`,
      via ? `Bridge from related experience: ${via.via.join(', ')}.` : 'Mention the closest related skill or experience you do have.',
      (profile.learning || []).includes(t) ? `Say that you are currently learning ${t} and what you have covered so far.` : `Describe how you would learn it quickly (a concrete plan, not a promise of expertise).`,
    ], via ? via.via : []);
  }
  add('Motivation', `Why do you want to work at ${company}?`, 'Shows you researched the company.', [
    job.companyDescription ? `Connect to what the company does: ${job.companyDescription.slice(0, 160)}…` : 'Research the company’s product, customers and values before the interview.',
    'Link it to your own goals and experience.',
    'Avoid generic answers – one specific reason is enough.',
  ], [], true);
  if (profile.preferences?.salaryExpectation) {
    add('Motivation', 'What are your salary expectations?', 'Often asked early in screening calls.', [`Your saved expectation: ${profile.preferences.salaryExpectation}.`, job.salary?.text ? `The posting lists: ${job.salary.text}.` : 'Check typical ranges for this role and location.', 'Give a range and say it is negotiable if that is true for you.'], []);
  }

  return {
    overview: `Preparation for ${role} at ${company}. Questions are based on the posting's requirements and your own profile; examples marked "needs your story" require a real example from you.`,
    questions: qs,
    questionsToAsk: [
      `What does success look like in the first 90 days for the ${role}?`,
      'How is the team structured, and who would I work with most closely?',
      'What are the biggest challenges the team is facing right now?',
      'How do you support learning and development?',
      'What are the next steps in the hiring process?',
    ],
    checklist: [
      'Re-read the job posting and your tailored CV.',
      `Prepare one STAR example for each essential requirement${(job.essentialRequirements || []).length ? ` (${job.essentialRequirements.length} listed)` : ''}.`,
      `Research ${company}: product, customers, recent news.`,
      job.workplaceType === 'remote' ? 'Test your camera, microphone and internet connection; check the interview time zone.' : 'Plan your route and arrive 10 minutes early.',
      'Have links to your work ready (portfolio, repository or documents) if relevant.',
      'Prepare 2–3 questions to ask the interviewer.',
    ],
    method: 'template',
  };
}

const PREP_SCHEMA = obj({
  overview: str(),
  questions: arr(obj({ category: en(CATS), question: str(), why: str(), outline: arr(str(), 'Answer outline in bullet points, using only profile facts'), evidence: arr(str(), 'Profile items (job, project, course) to draw on; empty if none'), needsInput: bool('true when the candidate must supply a real story/example') })),
  questionsToAsk: arr(str()),
  checklist: arr(str()),
});

export async function generateInterviewPrep(profile, job, analysis) {
  const base = templateInterviewPrep(profile, job, analysis);
  if (!aiEnabled()) return base;
  try {
    const ai = await aiJson({
      system: `You are an interview coach. Prepare the candidate (whose profile is given; any profession) for an interview for this specific job. Produce 10-14 likely questions across categories, each with why it is likely, an answer outline that uses ONLY real profile facts, and the profile evidence to draw on. Where a real story is needed and the profile has none, set needsInput true and tell the candidate what kind of example to prepare – never invent one.\n${FACTS_RULES}`,
      schema: PREP_SCHEMA,
      content: `PROFILE:\n${JSON.stringify(slimProfile(profile))}\n\nJOB:\n${JSON.stringify({ title: job.title, company: job.company, companyDescription: job.companyDescription, responsibilities: job.responsibilities, essentialRequirements: job.essentialRequirements, requiredSkills: job.requiredSkills, preferredSkills: job.preferredSkills, workplaceType: job.workplaceType })}\n\nMATCH:\n${JSON.stringify({ matchingSkills: analysis?.matchingSkills, missingSkills: analysis?.missingSkills, transferable: analysis?.transferable })}`,
      maxTokens: 12000,
      effort: 'medium',
    });
    const mine = profileSkillSet(profile);
    const facts = JSON.stringify(slimProfile(profile)) + JSON.stringify(job);
    const questions = (ai.questions || []).map((q) => ({ id: newId(), ...q, outline: q.outline.filter((o) => verifyBullet(o, facts, mine)), evidence: q.evidence.filter((e) => verifyBullet(e, facts, mine)) })).filter((q) => q.question);
    if (!questions.length) return base;
    return { overview: ai.overview || base.overview, questions, questionsToAsk: ai.questionsToAsk.length ? ai.questionsToAsk : base.questionsToAsk, checklist: ai.checklist.length ? ai.checklist : base.checklist, method: 'ai' };
  } catch (e) {
    return { ...base, aiError: e instanceof AiError ? e.message : 'AI interview preparation failed' };
  }
}
