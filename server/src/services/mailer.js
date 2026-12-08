// Transactional email. Uses SMTP when configured; otherwise messages are written to the server log
// (for local use) – never shown in the web UI, because they contain sign-in links.
import nodemailer from 'nodemailer';

let transport = null;
export const outbox = []; // last messages, for automated tests only

export function mailConfigured() {
  return !!process.env.SMTP_HOST;
}

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

export async function sendMail({ to, subject, text }) {
  const msg = { from: process.env.MAIL_FROM || 'ApplyMate AI <no-reply@localhost>', to, subject, text };
  outbox.push({ ...msg, at: new Date() });
  if (outbox.length > 50) outbox.shift();
  if (!mailConfigured()) {
    if (process.env.NODE_ENV !== 'test') console.log(`\n[mail – SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return { delivered: false };
  }
  await getTransport().sendMail(msg);
  return { delivered: true };
}

/** Base URL for links in emails. Production never trusts the request's Host header (reset-link poisoning). */
export function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  // Vercel provides the production domain; preview deployments use their own URL.
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  if (process.env.NODE_ENV === 'production') return `http://localhost:${process.env.PORT || 4000}`;
  return `${req.protocol}://${req.get('host')}`;
}
