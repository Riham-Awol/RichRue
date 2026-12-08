import multer from 'multer';
import { db } from '../db.js';
import { HttpError } from '../middleware/auth.js';
import { emptyProfile } from '../seed/profile.js';
import { config } from '../config.js';

// Serverless hosts cap a whole request at about 4.5 MB (Vercel); the browser also shrinks images before upload.
export const UPLOAD_LIMIT_MB = config.serverless ? 4 : 10;

/** The signed-in user's own profile. A missing profile is created EMPTY from the user's own account data. */
export async function getProfile(userId) {
  let p = await db.profiles.findOne({ userId });
  if (!p) {
    const u = await db.users.findOne({ _id: userId });
    p = await db.profiles.insert({ userId, ...emptyProfile({ name: u?.name, email: u?.email, country: u?.country, location: u?.location }) });
  }
  return p;
}

export async function owned(collection, id, userId, what = 'Item') {
  const doc = await db[collection].findOne({ _id: id, userId });
  if (!doc) throw new HttpError(404, `${what} not found`);
  return doc;
}

const IMAGE = /^image\/(png|jpe?g|webp|gif)$/;
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMIT_MB * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => (IMAGE.test(file.mimetype) ? cb(null, true) : cb(new HttpError(400, 'Only PNG, JPG, WEBP or GIF images are supported.'))),
});
export const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMIT_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => (/\.(pdf|docx|txt|md)$/i.test(file.originalname) ? cb(null, true) : cb(new HttpError(400, 'Upload a PDF, DOCX or TXT file.'))),
});

export const STATUSES = ['Saved', 'Preparing', 'Ready to Apply', 'Applied', 'Assessment', 'Interview', 'Rejected', 'Offer', 'Withdrawn'];

export function profileCompleteness(p) {
  const checks = [];
  const add = (ok, key, label, tab, weight = 1) => checks.push({ ok: !!ok, key, label, tab, weight });
  const pp = p.personal || {};
  const pref = p.preferences || {};
  const student = ['student', 'graduate', 'career_changer'].includes(pref.careerStage);
  add(pp.fullName, 'name', 'Full name', 'personal', 2);
  add(pp.email, 'email', 'Email address', 'personal', 2);
  add(pp.phone, 'phone', 'Phone number', 'personal');
  add(pp.country, 'country', 'Country', 'personal', 2);
  add(pp.city || pp.location, 'city', 'City', 'personal');
  add(pp.linkedin, 'linkedin', 'LinkedIn profile URL', 'personal');
  add((p.education || []).length, 'education', 'Education', 'education', 2);
  for (const e of p.education || []) {
    if (!e.degree && !e.level) add(false, `edu-deg-${e.id}`, `Degree or qualification at ${e.institution || 'your institution'}`, 'education');
    if (!e.endDate) add(false, `edu-end-${e.id}`, `${e.status === 'current' ? 'Expected graduation' : 'Graduation'} date at ${e.institution || 'your institution'}`, 'education');
  }
  add((p.experience || []).length || student, 'experience', 'Work experience (or internships/volunteering)', 'experience', 2);
  for (const e of p.experience || []) {
    if (!e.startDate) add(false, `exp-${e.id}`, `Start date for ${e.title} at ${e.company}`, 'experience');
    if (!(e.bullets || []).length) add(false, `exp-b-${e.id}`, `Responsibilities for ${e.title} at ${e.company}`, 'experience');
  }
  add(Object.values(p.skills || {}).flat().length >= 3, 'skills', 'At least 3 skills', 'skills', 2);
  for (const pr of p.projects || []) if (pr.needsDetails || (!pr.description && !(pr.technologies || []).length)) add(false, `proj-${pr.id}`, `Description or tools for ${pr.name}`, 'projects');
  add((pref.targetRoles || []).length, 'roles', 'Target roles', 'preferences', 2);
  add(pref.salaryExpectation, 'salary', 'Salary expectation', 'preferences');
  add(pref.availability, 'availability', 'Availability / start date', 'preferences');
  add(pref.requiresSponsorship !== null && pref.requiresSponsorship !== undefined, 'sponsorship', 'Visa sponsorship requirement', 'preferences');
  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.filter((c) => c.ok).reduce((s, c) => s + c.weight, 0);
  return { missing: checks.filter((c) => !c.ok).map(({ key, label, tab }) => ({ key, label, tab })), percent: total ? Math.round((got / total) * 100) : 0 };
}
