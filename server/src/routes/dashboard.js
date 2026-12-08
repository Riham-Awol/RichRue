import { Router } from 'express';
import { db } from '../db.js';
import { getProfile, profileCompleteness } from './helpers.js';
import { planFor, usageFor, METRICS } from '../services/platform.js';

const r = Router();

/** Everything the signed-in user's dashboard needs, from their own records only. */
r.get('/', async (req, res) => {
  const q = { userId: req.userId };
  const [profile, apps, docs, preps, plan, usage] = await Promise.all([
    getProfile(req.userId),
    db.applications.find(q, { sort: { updatedAt: -1 } }),
    db.documents.find(q, { sort: { createdAt: -1 }, limit: 60 }),
    db.interviewPreps.find(q, { sort: { createdAt: -1 }, limit: 20 }),
    planFor(req.user),
    usageFor(req.userId),
  ]);
  const now = Date.now();
  const strip = ({ content, ...d }) => d;
  const upcoming = apps.filter((a) => a.interviewAt && new Date(a.interviewAt).getTime() > now - 3600000)
    .sort((a, b) => new Date(a.interviewAt) - new Date(b.interviewAt)).slice(0, 6)
    .map((a) => ({ id: a._id, company: a.company, position: a.position, interviewAt: a.interviewAt, jobId: a.jobId, hasPrep: preps.some((p) => p.jobId && p.jobId === a.jobId) }));
  res.json({
    name: profile.personal?.fullName || req.user.name || '',
    profileStatus: profile.profileStatus,
    completeness: profileCompleteness(profile),
    savedJobs: apps.filter((a) => a.status === 'Saved').slice(0, 6).map((a) => ({ id: a._id, company: a.company, position: a.position, jobUrl: a.jobUrl, location: a.location, createdAt: a.createdAt })),
    upcomingInterviews: upcoming,
    recentCvs: docs.filter((d) => d.type === 'cv').slice(0, 5).map(strip),
    recentCoverLetters: docs.filter((d) => d.type === 'cover_letter').slice(0, 5).map(strip),
    plan: { id: plan.id, name: plan.name, limits: plan.limits },
    usage,
    metrics: METRICS,
  });
});

export default r;
