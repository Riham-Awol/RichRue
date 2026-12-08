import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { config, SERVER_ROOT } from './config.js';
import { UPLOAD_LIMIT_MB } from './routes/helpers.js';
import { initDb, db } from './db.js';
import { requireAuth, requireRole, requireReady, HttpError } from './middleware/auth.js';
import { reqCtx } from './context.js';
import { aiStatus } from './services/ai.js';
import authRoutes, { ensureOwnerSetup } from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import jobRoutes from './routes/jobs.js';
import packageRoutes from './routes/packages.js';
import documentRoutes from './routes/documents.js';
import applicationRoutes from './routes/applications.js';
import answerRoutes from './routes/answers.js';
import automationRoutes from './routes/automation.js';
import discoveryRoutes from './routes/discovery.js';
import settingsRoutes from './routes/settings.js';
import fileRoutes from './routes/files.js';
import accountRoutes from './routes/account.js';
import supportRoutes from './routes/support.js';
import adminRoutes from './routes/admin.js';
import onboardingRoutes from './routes/onboarding.js';
import dashboardRoutes from './routes/dashboard.js';

/** Failed requests feed the admin error view (no request bodies or personal content are stored). */
function logEvent(req, err) {
  const status = err instanceof HttpError ? err.status : err.status || 500;
  if (status < 500 && status !== 429) return;
  const ctx = reqCtx();
  db.events.insert({
    type: status === 429 ? 'limit' : 'error', status, op: ctx.op || `${req.method} ${req.baseUrl}${req.path}`.replace(/[0-9a-f]{24}/g, ':id'),
    userId: req.userId || ctx.userId || null, code: err.details?.code || err.code || '', message: String(err.message || '').slice(0, 300),
  }).catch(() => {});
}

/** @param {{ before?: import('express').RequestHandler }} [opts] `before` runs ahead of everything (serverless start-up gate). */
export function createApp({ before } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  if (before) app.use(before);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"], // Ant Design injects CSS-in-JS
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // CSRF defence: state-changing API calls must carry a custom header (cannot be sent cross-site without CORS).
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('x-requested-with') !== 'ApplyMate') return res.status(403).json({ error: 'Missing request header' });
    next();
  });

  app.get('/api/health', (req, res) => res.json({ ok: true, ai: aiStatus().enabled }));
  app.use('/api/auth', authRoutes);
  // Every route below is scoped to the signed-in user (req.userId); records of other users are never read.
  app.use('/api/account', requireAuth, accountRoutes);
  app.use('/api/onboarding', requireAuth, onboardingRoutes);
  app.use('/api/profile', requireAuth, profileRoutes);
  app.use('/api/support', requireAuth, supportRoutes);
  app.use('/api/settings', requireAuth, settingsRoutes);
  app.use('/api/files', requireAuth, fileRoutes);
  app.use('/api/applications', requireAuth, applicationRoutes);
  app.use('/api/documents', requireAuth, documentRoutes);
  app.use('/api/answers', requireAuth, answerRoutes);
  app.use('/api/dashboard', requireAuth, dashboardRoutes);
  // AI / job features need a verified email (when enforced) and a confirmed career profile
  app.use('/api/jobs', requireAuth, requireReady, jobRoutes);
  app.use('/api/packages', requireAuth, requireReady, packageRoutes);
  app.use('/api/automation', requireAuth, requireReady, automationRoutes);
  app.use('/api/discover', requireAuth, requireReady, discoveryRoutes);
  // Platform administration: metadata and settings only – private content needs a user-granted support window
  app.use('/api/admin', requireAuth, requireRole('owner', 'admin'), adminRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built React app in production
  const dist = path.resolve(SERVER_ROOT, '..', 'client', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    logEvent(req, err);
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `File is too large (max ${UPLOAD_LIMIT_MB} MB).` : err.message });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.details || {}) });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: config.isProd ? 'Something went wrong on the server.' : err.message });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(SERVER_ROOT, 'src', 'index.js')) {
  const mode = await initDb();
  const setupToken = await ensureOwnerSetup();
  createApp().listen(config.port, () => {
    const ai = aiStatus();
    console.log(`ApplyMate AI server on http://localhost:${config.port}  (database: ${mode}, AI: ${ai.enabled ? ai.model : 'off – ' + ai.reason})`);
    if (setupToken) {
      const base = process.env.APP_URL || `http://localhost:${config.isProd ? config.port : 5173}`;
      console.log('\nNo owner account exists yet. Create it (one-time link, keep it private):');
      console.log(`  ${base.replace(/\/$/, '')}/setup-owner?token=${setupToken}\n`);
    }
  });
}
