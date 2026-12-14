<div align="center">

# ApplyMate AI

**AI job-application assistant: scores job fit, tailors CVs and cover letters, and tracks every application.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Visit_Site-2ea44f?style=for-the-badge&logo=googlechrome&logoColor=white)](https://richrue.vercel.app)

![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Ant Design](https://img.shields.io/badge/Ant_Design-0170FE?style=flat-square&logo=antdesign&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express-000000?style=flat-square&logo=express&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white) ![Claude AI](https://img.shields.io/badge/Claude_AI-D97757?style=flat-square&logo=anthropic&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

🔗 **Live:** [richrue.vercel.app](https://richrue.vercel.app)

</div>

---
An AI job-application assistant that anyone can sign up for. Each user builds a career profile through a short guided conversation. ApplyMate then:

- analyses job postings from any profession and scores the fit;
- writes a tailored CV, cover letter, answers and messages, using only that user's verified facts;
- prepares them for interviews;
- helps them apply (copy-and-paste, or a browser that fills the form and submits only after they confirm);
- tracks every application.

The platform owner (Riham Hassen) has a private owner account with her own profile and an admin dashboard. Her information is never used for, or shown to, anyone else.

## Quick start

Requirements: Node.js 20+.

```bash
npm install                      # installs the root tools, then server/ and client/ (each has its own lockfile)
npx playwright install chromium  # browser used for automatic applications and JavaScript-heavy job pages
cp server/.env.example server/.env

ant auth login                   # Claude sign-in (or put ANTHROPIC_API_KEY=... in server/.env)

npm run dev                      # API on :4000, app on http://localhost:5173
```

Production-style single process:

```bash
npm run build      # builds the React app into client/dist
npm start          # serves app + API on http://localhost:4000 (or APP_URL)
npm test           # 35 end-to-end and unit tests (no network or API key needed)
```

### Creating the owner account (one time)

On first start with no owner, the server prints a **one-time setup link** to its log:

```
No owner account exists yet. Create it (one-time link, keep it private):
  http://localhost:5173/setup-owner?token=…
```

- Open the link, then choose your name, sign-in email and password (12+ characters).
- **Preload my existing career profile** is ticked by default. It fills the owner profile with Riham's background:
  - EthSwitch and Tofi Technologies;
  - Hilcoe;
  - skills, projects and preferences.
- The code is random for each server and works only once. There are no default credentials.
- Anyone without the code gets *403*. After the owner exists, the link returns *409*.
- To fix the code yourself, set `OWNER_SETUP_TOKEN` (24+ characters).
- Upgrading from the earlier single-user version: an existing account created before roles existed becomes the owner automatically. Accounts created through public sign-up are never promoted.

The owner profile never becomes the default for new users. Every new account starts from an empty profile built from that person's own answers.

## How a new user gets started

1. **Sign up** with name, email, password, country and location. A CV isn't needed. "Continue with Google" appears when Google sign-in is configured.
2. **Verify the email** when email delivery is configured. Until then, AI features wait and a banner offers to resend the link.
3. **Guided onboarding.** One question at a time, saved after every answer, with Back, Skip and resume later:
   1. Personal details.
   2. Education: several records.
   3. Experience: several records, with a separate path for students, fresh graduates and career changers.
   4. Skills: suggestions follow the user's field, with self-ratings and a "currently learning" list.
   5. Projects: links and images.
   6. Job preferences: roles, work modes, countries, levels, salary, currencies, start date, relocation and visa sponsorship.
   7. Optional CV upload. New details become proposals; conflicts show both values for the user to choose.
   8. Review and confirm: summary, missing items, and editing of every section.
4. The profile becomes **active only after the user confirms it**. Until then, job analysis and document generation are locked.

## Features (every user)

- **Dashboard**:
  - welcome and profile completeness;
  - recommended live listings;
  - saved jobs, applications and interviews;
  - recent CVs and cover letters;
  - statistics and charts;
  - plan usage.
- **Analyze Job**: a job URL, up to 8 screenshots (Claude vision, or offline OCR) or pasted text. All three give the same structured, editable result.
- **Match analysis**:
  - 0–100 score with a breakdown;
  - essential vs preferred skills;
  - skills seen in the user's own experience but missing from their skills list. These get partial credit and are never claimed automatically.
  - transferable skills;
  - experience, education and location fit, plus whether the job accepts applicants from **the user's own country** (with a manual override);
  - reasons, risks and tips.
- **Application package**:
  - ATS-friendly CV and cover letter: editable, versioned, PDF/DOCX download;
  - application answers marked *ready*, *needs review* or *needs your input*;
  - outreach messages.
- **Interview preparation**:
  - likely questions per job: introduction, skills, role scenarios, behavioural, gaps and motivation;
  - answer outlines and evidence taken only from the user's profile; "needs your story" where a real example is required;
  - notes, practised tracking, questions to ask, a checklist and the interview date.
- **Apply**:
  - copy-and-paste kit;
  - or automatic form filling with a preview. It submits only after explicit confirmation.
- **My Applications**: statuses, notes, reminders, interview dates and manual entries.
- **Find Jobs**:
  - live public listings ranked by the user's roles, skills, country eligibility, work modes and levels;
  - stale and expired posts are hidden.
- **My Career Profile**:
  - every section with multiple records;
  - CV re-upload with conflict resolution;
  - the answer library: approved answers are reused but never change profile facts.
  - Updates affect future analyses only.
- **Account & Plan**: name, password, sign out everywhere, plan usage, data export (JSON) and account deletion (all data and files).
- **Help & Support**: requests to the platform team, with optional time-limited access to the user's data.

## Deploying on Vercel

The repository deploys as one Vercel project with two **services**, declared in `vercel.json`:

| Service | Folder | What it is |
|---|---|---|
| `web` | `client/` | The React app (Vite), served as static files. Unknown paths fall back to `index.html`. |
| `api` | `server/` | The Express app as a Vercel Function. The entry point is `server/server.js`. It runs the same code as `npm start`. |

Requests to `/api/*` go to `api`, and everything else goes to `web`. Each service installs its own dependencies with `npm ci` in its folder.

### Running it for free

You can run it at no cost:
- **Vercel Hobby**: free, for personal and non-commercial use. Services are included.
- **MongoDB Atlas M0**: free, with 512 MB of storage.

The only paid part is optional: a Claude API key (`ANTHROPIC_API_KEY`), billed per use by Anthropic. Without it, ApplyMate runs in rule-based mode. Job screenshots are still read with built-in OCR, and analysis, CVs, cover letters and interview preparation use templates built from the user's own profile.

### 1. Create a MongoDB database

Vercel has no permanent disk, so the built-in file database can't be used there. The free tier of MongoDB Atlas is enough to start:

1. Create a cluster and a database user.
2. Under **Network Access**, allow `0.0.0.0/0`. Vercel functions don't have fixed IP addresses.
3. Copy the connection string and add a database name before the `?`, for example:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/applymate?retryWrites=true&w=majority`

Uploaded files (CVs, screenshots, project images) are stored in the same database (GridFS).

### 2. Import the repository

In Vercel: **Add New → Project**, then import this GitHub repository.
- Keep the **Root Directory** as the repository root. Don't pick `client` or `server`.
- Vercel reads the `services` in `vercel.json`, and the framework preset shows **Services**. If it shows something else, choose **Services**.
- Leave the build and install commands empty. Each service has its own commands in `vercel.json`.

### 3. Set environment variables (Project → Settings → Environment Variables)

| Variable | Value |
|---|---|
| `MONGODB_URI` | The Atlas connection string from step 1 (required). |
| `JWT_SECRET` | A random string of 32+ characters (required), e.g. the output of `openssl rand -hex 32`. |
| `OWNER_SETUP_TOKEN` | A random code of 24+ characters for creating the owner account, e.g. `openssl rand -hex 24`. |
| `ANTHROPIC_API_KEY` | Claude API key. Without it the app runs in rule-based mode. |
| `APP_URL` | Optional. Your custom domain, e.g. `https://applymate.example.com`. Defaults to the Vercel production domain. |
| `SMTP_*`, `MAIL_FROM` | Optional. Email delivery for verification and password reset. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. Google sign-in. Add `https://<your-domain>/api/auth/google/callback` as an authorised redirect URI. |

If `MONGODB_URI` or `JWT_SECRET` is missing, every API call answers *503* with a message naming the missing setting, and the function log shows the same message.

### 4. Deploy and create the owner account

1. Deploy.
2. Open `https://<your-domain>/setup-owner?token=<OWNER_SETUP_TOKEN>` and create the owner account.
3. The code stops working once the owner exists, so you can then delete the variable.

### What is different on Vercel

- **Automatic form filling is turned off.** It needs a browser that stays open between steps. Users apply with the copy-and-paste kit, and the app hides the automatic option.
- **Job pages that only render with JavaScript** can't be read through a headless browser. Users get the usual suggestion to upload screenshots or paste the text instead.
- **Uploads are limited to 4 MB per request** (Vercel's limit is 4.5 MB). Screenshots and images are shrunk in the browser before upload, so this rarely matters. The data export embeds file contents up to about 3 MB and lists larger files with their download address.
- **Long AI requests:** the function may run for up to 300 seconds (`maxDuration` in `vercel.json`), which is the Hobby maximum.
- **Rate limits are per instance:** login and sign-up limits are kept in memory, so they're weaker on serverless. For a large public launch, add Vercel's firewall rate limiting as well.
- **Plan:** Vercel's Hobby plan is for non-commercial use. Selling Pro/Premium plans needs a Vercel Pro (or higher) plan.

## Plans and payments

- Three plans: **Free**, **Pro** and **Premium**, each with monthly limits on:
  - analyses, packages, regenerations, interview preparations;
  - discovery searches, form-filling sessions and AI requests.
- Usage is counted only after an operation succeeds.
- The owner can edit limits and features in **Admin → Plans & limits**.
- **Payments are not active.** No payment provider is connected, so paid plans can't be put on sale and the pricing page says "not available yet".
- The owner can still give individual users Pro or Premium manually.
- Connecting a provider (e.g. Stripe Checkout and webhooks) is the step needed before selling plans.

## Admin dashboard (owner and admins)

- **Overview**:
  - users, new and active users;
  - analyses, CVs and cover letters;
  - AI requests, tokens and estimated cost by feature;
  - errors, daily charts and system status.
- **Users**: search, change plan, suspend or reactivate, sign out, mark verified. Only the owner can grant the admin role.
- **Support**: reply to and close requests.
- **Plans & limits**, and **Platform settings**:
  - open or close registration;
  - email verification: automatic, always or never;
  - announcement banner;
  - AI on or off for users, and a monthly AI budget (above it, users get rule-based results);
  - model pricing for cost estimates.
- **Errors** and an **Audit log** of every admin action.

**Privacy boundary:** admins see account metadata and counts, never CVs, answers, profiles or documents.

- A user can grant access to their data for 48 hours from a support request.
- An admin may then open it only for that request, and only after entering a reason.
- Every access is logged and shown to the user, who can revoke it at any time.

## Security and isolation

- Every record and file is stored with its owner's user id. Every query is scoped to the signed-in user, and files are served only to their owner, never through public URLs.
- The AI uses only the signed-in user's own profile. Tests confirm another user's documents never contain the owner's details.
- Accounts and sessions:
  - bcrypt password hashes;
  - httpOnly SameSite session cookies (Secure in production);
  - "sign out everywhere" (session versioning);
  - suspension takes effect immediately.
- Request protection:
  - a CSRF header guard on every mutating request;
  - rate-limited login, registration and reset;
  - helmet CSP;
  - SSRF protection on fetched URLs.
- Verification and reset links are single-use, expire, and are built from `APP_URL` (never from the request's Host header in production).
- Google sign-in uses OAuth with PKCE and state. It requires a verified Google email, and errors are passed back as codes only.
- API keys live only in server environment variables.
- **Deploying publicly** (see *Deploying on Vercel* above for the serverless option):
  - run behind HTTPS (a reverse proxy such as Caddy or nginx);
  - set `APP_URL`, `JWT_SECRET` and SMTP;
  - use MongoDB for multi-instance deployments;
  - keep `server/data` and any uploads off public web roots.

## Truthfulness safeguards

- Documents are built only from the user's profile. AI-written bullets are checked, and any bullet that adds a skill or number not in the profile is dropped.
- Self-rated *Beginner/Intermediate* skills are never described as advanced or as core strengths.
- Missing skills appear as gaps or transferable skills, never on the CV.
- Salary, availability, notice period, sponsorship and relocation are never guessed. They stay **needs your input** until answered.
- During form filling:
  - demographic questions default to "decline";
  - consent boxes are left to the user;
  - CAPTCHAs, one-time codes and login walls pause automation for the user to complete;
  - LinkedIn is never automated.

## How AI is used (and what happens without it)

- **With Claude**:
  - job extraction from text, pages and screenshots;
  - narrative match analysis;
  - tailored documents, interview preparation and the profile summary.
  - The score itself is always computed deterministically.
- **Without Claude** (no credentials, `AI_DISABLED=true`, the admin switched AI off, the budget was reached, or an API error), everything still works on rules and templates. The UI says when a template was used.

## Configuration (`server/.env`)

Every option is described in `server/.env.example`.

| Variable | Purpose |
|---|---|
| `APP_URL` | Public address (e.g. `https://applymate.example.com`). Used in email links, the Google callback and the owner setup link. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `AI_DISABLED` | Claude credentials (optional with `ant auth login`), model (default `claude-opus-5-5`), rule-based mode. |
| `MONGODB_URI` | Use MongoDB. If empty, a built-in file database in `server/data/` is used. |
| `JWT_SECRET` | Session signing secret. Generated into `server/data/.jwt-secret` if empty. |
| `OWNER_SETUP_TOKEN` | Optional fixed one-time owner setup code (24+ characters). Otherwise a random one is printed. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email delivery for verification and password reset. Without SMTP, emails go to the server log and verification is off by default. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Enable "Continue with Google". Redirect URI: `{APP_URL}/api/auth/google/callback`. |
| `AUTOMATION_HEADLESS`, `CHROMIUM_PATH`, `AUTOMATION_DISABLED` | Browser automation settings. `AUTOMATION_DISABLED=true` turns automatic form filling off (always off on Vercel). |
| `ALLOW_PRIVATE_URLS`, `INSECURE_COOKIES`, `PORT` | Development options. |

## Architecture

```
vercel.json   Vercel services (web = client/, api = server/), routing, function limits, files the
              function needs at runtime (OCR data, PDF fonts and the PDF reader), security headers
client/   React 18 + Ant Design + Recharts (Vite). Talks only to /api.
  src/public/      landing, sign-up, sign-in, password reset, email verification, owner setup
  src/pages/       onboarding, dashboard, jobs, applications, CVs, letters, career profile, account, support, admin
server/   Express 5 (ESM). server.js is the Vercel entry point; src/index.js is used by npm start.
  src/routes/      auth, onboarding, profile, dashboard, jobs, packages, documents, applications, answers,
                   automation, discovery, settings, files, account, support, admin
  src/services/    onboarding (question flow), jobExtract, matcher, generator, interview, documents (pdfkit/docx),
                   cvParser, ocr, discovery, geo (country eligibility), automation (Playwright), ai, platform (plans/usage), mailer,
                   storage (uploads on disk, or in MongoDB GridFS)
  src/db.js        NeDB file store or MongoDB behind one adapter
  test/            node:test suites: multi-user isolation, onboarding, plans, admin boundaries, support grants,
                   extraction, matching, AI paths (mock Claude server) and automation (local fixture site)
```

## Known limitations

- Job sites that need a login or block bots can't be fetched. Use screenshots or pasted text instead.
- Automatic application works best on standard ATS forms such as Greenhouse and Lever. On a headless server, users can't solve CAPTCHAs inside the automated browser, so the copy-and-paste kit is the reliable path for hosted deployments.
- Payments aren't implemented; paid plans can only be assigned by an admin.
- Live job discovery depends on public job-board APIs being reachable from the server.

---

## 👩‍💻 Author

**Riham Awol**: Full-Stack Developer

[![GitHub](https://img.shields.io/badge/GitHub-Riham--Awol-181717?style=flat-square&logo=github)](https://github.com/Riham-Awol) [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-E11D48?style=flat-square&logo=googlechrome&logoColor=white)](https://portfolio-psi-five-pybfliaesh.vercel.app)
