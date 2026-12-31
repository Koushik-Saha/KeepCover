# KeepCover

A free proof wallet for Medicaid and SNAP members. It helps people track the **80 hours a month** of work, school, volunteering, or caregiving that some states require, keep proof in one place, and avoid losing coverage over paperwork.

> KeepCover is not a government agency and does not decide eligibility. Always confirm requirements with your state.

**Contents:** [Architecture](#architecture) · [Deploy](#deploy-oracle-cloud--coolify) · [Backups](#backups-and-restore) · [Free-tier limits](#free-tier-limits-and-when-to-upgrade) · [Text messages (Twilio)](#turning-on-text-messages-twilio) · [Data deletion](#data-deletion-procedure) · [Security](#security) · [Tests](#tests) · [Local development](#local-development) · [Features](#what-it-does) · [Launch checklist](LAUNCH_CHECKLIST.md)

---

## Architecture

```
               members' phones / navigators' laptops (HTTPS)
                                 │
              ┌──────────────────▼──────────────────┐
              │ Coolify proxy (Traefik + Let's      │  one Oracle Cloud Always Free VM
              │ Encrypt certificate)                │  (Ampere A1, Ubuntu, Docker)
              └──────────────────┬──────────────────┘
                                 │ 127.0.0.1:3000
┌────────────────────────────────▼───────────────────────────────────────┐
│ app   Next.js 15 standalone (Node 20, non-root)                        │
│       pages + server actions + /api/*  ·  NextAuth magic links         │
│       PDF packets (pdf-lib) · CSP with per-request nonce · rate limits │
│       on start: prisma migrate deploy, ensure ADMIN_EMAILS admins      │
│       volume keepcover_uploads → /app/uploads (proof photos/PDFs)      │
├────────────────────────────────────────────────────────────────────────┤
│ db    Postgres 16 (no published port; app + jobs only)                 │
│       volume keepcover_pg                                              │
├────────────────────────────────────────────────────────────────────────┤
│ jobs  cron container (postgres:16-alpine + rclone + openssl)           │
│       03:00  pg_dump + uploads → AES-256 encrypted → S3 bucket,        │
│              30-day rotation, 7 days kept locally                      │
│       10:00  POST app:3000/api/cron/reminders (daily reminders)        │
└────────────────────────────────────────────────────────────────────────┘
        │ HTTPS API                     │ S3 API                │ HTTPS (only if a paying org)
   Resend (email)              Oracle Object Storage /     Twilio (SMS/WhatsApp)
                               Cloudflare R2 / B2 (backups)
   optional: Cloudflare Email Worker → /api/inbound/email (reply "8 work" to log hours)
   optional: self-hosted Plausible on public pages only
```

| Piece | Choice | Why |
|---|---|---|
| App | Next.js 15 (App Router, TypeScript, Server Actions), React 19 | One codebase, server-rendered pages that work on cheap phones |
| Styling | Tailwind CSS 3, system fonts | No font downloads; ~105 KB JS first load |
| Database | PostgreSQL 16 via Prisma 6 | In the same compose stack. Neon's free tier also works (set `DATABASE_URL`) |
| Auth | NextAuth v4, email magic link, database sessions | No passwords to forget or reset |
| Email | Resend HTTP API | Free tier, simple DNS verification |
| Files | Docker volume on the server | Never in public storage; every file link is signed and access-checked |
| Validation | zod 4 on every form, query and API body | `src/lib/schemas.ts` |
| PDF / QR | pdf-lib, qrcode | Built on the server, no external calls |
| Hosting | Docker Compose on Coolify (self-hosted, free) | Oracle Cloud Always Free VM |

**Code map:** `src/app` (pages, server actions, API routes), `src/lib` (all logic; pure modules such as `hours.ts`, `pace.ts`, `risk.ts`, `reminders/rules.ts` are unit-tested), `prisma/` (schema, migrations, seed), `docker/jobs/` (backup/restore/reminder scripts), `tests/` (unit) and `tests/e2e/` (Playwright). Details in [Project structure](#project-structure).

---

## Deploy (Oracle Cloud + Coolify)

Everything below is free. Plan about an hour the first time. Commands run on the server unless noted.

### 1. Server

1. Create an Oracle Cloud account and an **Always Free** VM: shape `VM.Standard.A1.Flex` (Ampere, arm64), **2 OCPU / 12 GB RAM** or more, Ubuntu 22.04/24.04, 50+ GB boot volume. KeepCover itself needs about 1 GB RAM; the rest is for Coolify and builds.
   - Tip: upgrade the account to **Pay As You Go** (you stay within the free allowance and pay $0). Oracle can reclaim idle Always Free instances on free-only accounts, and A1 capacity is easier to get.
2. In the VCN's security list (and in Ubuntu's firewall), open TCP **22, 80, 443**. Open **8000** only while you set up Coolify, then close it (use the Coolify domain instead).
3. Point DNS at the VM's public IP: an `A` record for `keepcover.your-domain.org` (and one for Coolify, e.g. `coolify.your-domain.org`).

### 2. Coolify

```bash
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | sudo bash
```

Open `http://<server-ip>:8000`, create the admin user, set the instance domain (Settings → `https://coolify.your-domain.org`), then close port 8000.

### 3. The app

1. Push this repo to GitHub/GitLab (private is fine; connect it in Coolify → Sources).
2. **New Resource → Application → your repo → Build pack: Docker Compose**, compose file `docker-compose.yml`.
3. In the resource, set the domain for the **app** service: `https://keepcover.your-domain.org:3000` (Coolify routes the domain to container port 3000 and gets a Let's Encrypt certificate). Leave `db` and `jobs` without domains.
4. **Environment Variables:** copy the `REQUIRED` block of [`.env.example`](.env.example) and fill it in. Make secrets with `openssl rand -hex 24`:
   - `NEXTAUTH_URL=https://keepcover.your-domain.org`
   - `NEXTAUTH_SECRET`, `POSTGRES_PASSWORD` (letters/numbers only), `CRON_SECRET`, `BACKUP_PASSPHRASE`
   - `ADMIN_EMAILS=you@your-domain.org`
   - `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `EMAIL_FROM` (see [Resend](#resend-email))
   - Backups: `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (see [Backups](#backups-and-restore))
   - `PUBLIC_CONTACT_EMAIL` (a monitored inbox), `APP_TIMEZONE`
5. **Deploy.** The first build takes about 5 minutes on 2 Ampere cores. On start the app applies database migrations and creates your admin account.
6. Check: `https://keepcover.your-domain.org/api/health` → `{"ok":true}`. Coolify shows all three services healthy (the image and compose file define health checks for app, db and jobs).
7. Sign in at `/login` with the `ADMIN_EMAILS` address → you land on **/admin**. Create your first organization and invite a navigator.

Redeploys (push → Deploy, or turn on auto-deploy) keep the three volumes: `keepcover_pg` (database), `keepcover_uploads` (proof files), `keepcover_backups` (local backup copies).

### Without Coolify (plain Docker)

```bash
git clone <your repo> keepcover && cd keepcover
cp .env.example .env        # fill in the REQUIRED block (+ S3 for backups)
docker compose up -d --build
curl -s http://127.0.0.1:3000/api/health
```

The app listens on `127.0.0.1:${APP_PORT:-3000}` only. Put Caddy or nginx in front for HTTPS, e.g. a Caddyfile with `keepcover.your-domain.org { reverse_proxy 127.0.0.1:3000 }`.

### Resend (email)

1. Free account at resend.com → **API Keys** → create one → `RESEND_API_KEY`.
2. **Domains → Add domain** (e.g. `mail.your-domain.org`) and add the SPF/DKIM DNS records it shows. Wait for "Verified".
3. `EMAIL_FROM="KeepCover <hello@mail.your-domain.org>"`.

Until the domain is verified, sign-in links can't reach members. The app logs a warning at start if `RESEND_API_KEY` is empty, and email failures appear in **Admin → Error log**.

### Updating

Push to the branch → Coolify redeploys. Migrations run automatically at start (`prisma migrate deploy`, retried while the database starts). To roll back, redeploy the previous commit; migrations in this repo only add things, so the older code keeps working on the newer schema.

---

## Backups and restore

The `jobs` container runs `docker/jobs/backup.sh` every night (`BACKUP_SCHEDULE`, default 03:00 in `APP_TIMEZONE`):

1. `pg_dump` (custom format), checked with `pg_restore --list`.
2. A tarball of the uploads volume (proof photos and PDFs).
3. Both packed into one file and **encrypted** with AES-256 (`openssl enc -pbkdf2`, key from `BACKUP_PASSPHRASE`). Backups contain personal data, so they are never stored unencrypted.
4. Uploaded to S3-compatible storage with rclone and size-checked. Remote backups older than **30 days** are deleted (`BACKUP_RETENTION_DAYS`); the last 7 days also stay on the server (`BACKUP_LOCAL_DAYS`).

The jobs container is "unhealthy" if no backup has succeeded for 26 hours, so Coolify shows it. Each run logs to `docker compose logs jobs`.

**Bucket (free options):**

| Provider | Free | `S3_ENDPOINT` | Notes |
|---|---|---|---|
| Oracle Object Storage | 20 GB | `https://<namespace>.compat.objectstorage.<region>.oraclecloud.com` | Same account as the VM. Create a **Customer Secret Key** (Profile → Customer secret keys) for the access key/secret. `S3_REGION` = your region, e.g. `us-ashburn-1` |
| Cloudflare R2 | 10 GB | `https://<account-id>.r2.cloudflarestorage.com` | `S3_REGION=auto`, `S3_PROVIDER=Cloudflare`. Create an API token with Object Read & Write on the bucket only |
| Backblaze B2 | 10 GB | `https://s3.<region>.backblazeb2.com` | Application key limited to the bucket |

Create the bucket yourself, keep it **private**, and give the key access to that bucket only.

**Store `BACKUP_PASSPHRASE` outside the server** (password manager). Without it, no backup can be restored.

**Commands** (in Coolify: the jobs service → Terminal, or with SSH and `docker compose exec jobs …`):

```bash
/jobs/entrypoint.sh backup                       # back up now
/jobs/entrypoint.sh restore --list               # list local + S3 backups
# Restore (REPLACES the database and uploads). Stop the app first.
/jobs/entrypoint.sh restore keepcover-2027-01-15T080000Z.tar.enc --yes
```

Then start the app again. Tested: the database schema was dropped and the uploads were wiped, the restore from S3 brought back every row and file, and the app came up healthy with "No pending migrations". **Do a restore drill once a quarter** (see the launch checklist).

---

## Free-tier limits and when to upgrade

Numbers are the providers' published free tiers at the time of writing (late 2026). Check their pricing pages before launch, since free tiers change.

| Service | Free allowance | KeepCover uses | Upgrade when… | Next step |
|---|---|---|---|---|
| **Oracle Cloud VM** (Always Free, Ampere A1) | 4 OCPU / 24 GB RAM total, 200 GB block storage, 10 TB/month egress | 1 VM, ~1 GB RAM for the stack | Pages get slow (p95 > 1 s), CPU stays > 70%, or you need more than one server. A single 2-core VM should serve thousands of members (most traffic is a few page views a week each) | Bigger A1 shape (still free up to 4 OCPU / 24 GB), then a paid shape |
| **Block storage** (uploads + database) | 200 GB total | Photos are shrunk to ~100–200 KB on the phone, so ~1 MB per member per month | ~100,000 member-months of proof, or the disk passes 80% (`df -h`) | Add a block volume, or move uploads to object storage (code change in `src/lib/storage.ts`) |
| **Oracle Object Storage** (backups) | 20 GB | Each backup ≈ DB dump + all uploads; × 30 days | 30 × backup size > 20 GB (e.g. uploads > ~600 MB) | Set `BACKUP_UPLOADS=false` and sync uploads incrementally, lower retention, or pay ~$0.03/GB-month |
| **Resend** (email) | 3,000 emails/month, **100/day** | Sign-in links + reminders + pilot notices. `REMINDER_MAX_PER_RUN=80` leaves 20/day for sign-ins | More than ~80 members need reminders on the same day, or sign-ins hit the cap (failures show in Admin → Error log, source "Email") | Resend Pro ($20/month: 50,000 emails, no daily cap). Raise `REMINDER_MAX_PER_RUN` after upgrading |
| **Coolify** (self-hosted) | Free, open source | Deploys, proxy, certificates | Never required | Optional Coolify Cloud |
| **Let's Encrypt** (via Coolify) | Free | HTTPS | — | — |
| **Cloudflare Email Workers** (optional reply-to-log) | 100,000 requests/day | One per reply | — | — |
| **Plausible** (optional, self-hosted CE) | Free | Public pages only | — | — |
| **Twilio** (texts) | **Not free** | Off by default (`SMS_PROVIDER=log`) | An organization pays for texting | See below |

**Single-server limits built into the code:** rate limits are in memory, and proof files live on one disk. Both are fine for one app container. Before running several app replicas, move rate limiting to a shared store (Postgres or Redis) and files to object storage.

---

## Turning on text messages (Twilio)

Texts are off by default: with `SMS_PROVIDER=log`, each text reminder is written to `ReminderLog` and the console, so pilots cost nothing. To send real texts for a paying organization:

1. **Twilio account** (paid; US texts cost about a cent each plus carrier fees). Buy a US phone number, or create a **Messaging Service**.
2. **Register for A2P 10DLC** (required by US carriers for app-to-person texts from a 10-digit number): Console → Messaging → Regulatory Compliance.
   - Register the organization as a **Standard** or **Low-Volume Standard** brand with its EIN (most nonprofits have one). Sole Proprietor registration is only for people without a business Tax ID.
   - Campaign use case: "Account notifications" / "Customer care". Sample messages: copy two from `src/locales/en.json` → `reminders.smsNudge`, `reminders.smsWeek7`. Opt-in description: "Members turn on text reminders themselves in KeepCover Settings and can reply STOP at any time."
   - Approval usually takes days to a few weeks. A **toll-free number** with toll-free verification is the alternative.
3. Set the environment variables and redeploy:
   ```
   SMS_PROVIDER=twilio
   TWILIO_ACCOUNT_SID=AC...
   TWILIO_AUTH_TOKEN=...
   TWILIO_FROM_NUMBER=+15551234567      # or TWILIO_MESSAGING_SERVICE_SID=MG...
   ```
   Twilio is used only when `SMS_PROVIDER=twilio` **and** the credentials are set; otherwise texts stay in log mode.
4. Test with one consenting member: Settings → turn on text reminders with their number, then as admin run the reminder job for them (`npm run reminders:run -- --email=<their email>` against the server, or wait for the daily run). Check **Admin → Overview** (reminders by channel) and **Error log** (source "Text").
5. **WhatsApp** (optional): needs Meta-approved message templates first. Then set `WHATSAPP_PROVIDER=twilio` and `TWILIO_WHATSAPP_FROM`.

What's already handled: messages never contain program names, IDs, health or exemption details (unit-tested); a 3-per-week cap; STOP replies and carrier error 21610 turn texts off for that member. **Not done yet:** the Twilio provider follows Twilio's REST API but hasn't been run against a live account, and inbound SMS replies aren't wired up (the reply parser is ready; it needs a Twilio webhook route that calls `processReply()`).

---

## Data deletion procedure

**What deleting an account removes, at once:** the user row and, through database cascades, sessions, hour entries, exemptions, deadlines, reminder logs, consent records, the trusted helper and inbound-message records, plus the member's proof-file folder on disk. Audit-log rows written by navigators about the member lose their link to the member (they say "a member" only). Navigators lose access at once because the consent rows are gone.

1. **The member does it themselves (preferred).** Settings → **Delete my account**, or the public page **/delete-data** → *Yes, delete everything now*. Two taps; no email or waiting.
2. **A request by email, phone, or through their organization.**
   1. Confirm the request came from the account's own email address (reply to that address and ask them to confirm). Don't delete on a navigator's word alone.
   2. Admin → **Users** → search the email → **Delete this account and all its data** → type the email address → **Delete account**. The admin action is in the audit log as "deleted an account", with no personal details.
   3. Reply to confirm, using the wording on the delete page: "Your account and all your data are gone. Copies in backups are removed within 30 days."
3. **Backups.** Encrypted backups keep deleted data for up to 30 days and then expire (`BACKUP_RETENTION_DAYS=30`; the nightly prune is set so nothing older than 30 days survives). **If you restore a backup**, accounts deleted after that backup was made come back: re-delete them. Keep a private list of deletions (date + email) for 30 days for exactly this.
4. **Logs.** Error-log entries are scrubbed of emails, phone numbers and long numbers before saving and expire after 30 days. Coolify/Docker container logs rotate. Don't paste member data into tickets.
5. **A navigator or organization leaving.** Admin → remove the navigator (signs them out at once). Members can stop sharing in Settings at any time; an organization's members can also be detached by an admin.

**Data export:** members can download everything as JSON (Settings → Download my data), so honor a request for a copy that way.

---

## Security

- **Minimum data:** email address only, optional name and phone. There are no fields for SSN, Medicaid/SNAP IDs, diagnoses or medical details.
- **Validation everywhere:** every server action, query string and API body is parsed with zod (`src/lib/schemas.ts`). Bad input gets a friendly error, never a stack trace.
- **Rate limits** (`src/lib/rate-limit.ts`): sign-in links (3 per address per 10 min, 20 per IP per hour), pilot form, trusted helper invites, hour entries, uploads, exemptions, packets, CSV exports, join codes, navigator and admin actions, inbound email, stop links, client error reports.
- **CSRF:** Next.js server actions check the `Origin` header against the host. The JSON/file API routes reject cross-site requests (`Sec-Fetch-Site`/`Origin` checks), auth uses NextAuth's CSRF token, and session cookies are `SameSite=Lax`, `HttpOnly`, and `Secure` over HTTPS.
- **Secure headers:** a strict Content-Security-Policy with a per-request nonce (`'strict-dynamic'`, no inline scripts, `frame-ancestors 'none'`), HSTS (2 years), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy`, and a Permissions-Policy that only allows the camera. API responses get `default-src 'none'`.
- **Uploads:** JPEG, PNG, WEBP or PDF only, checked from the file's bytes (not its name), max 5 MB (photos are shrunk on the phone first), stored under random names outside the web root.
- **Proof files are never public.** Every file link is signed for one viewer (HMAC, expires in 1 hour). The server also re-checks on each request that the viewer is the owner or a navigator the member is currently sharing with, and that the file is still attached to a record. A copied link doesn't work for anyone else, and links from before a member stops sharing stop working.
- **Secrets only via environment variables;** `.env` is git- and docker-ignored, and the compose file stops the deploy if a required secret is missing. The reminder endpoint refuses every request unless `CRON_SECRET` is set (16+ chars) and matches (constant-time compare).
- **Dependencies:** `npm audit` reports 0 vulnerabilities (with `overrides` in `package.json` for transitive fixes). Run `npm audit` before each release.
- **Containers:** the app runs as a non-root user, the database has no published port, and the app port is bound to localhost behind the proxy.
- **Error log:** server errors, browser errors (from the error page), failed emails/texts and job failures are grouped in **Admin → Error log**, scrubbed of personal data and kept 30 days.

To report a problem, see `/security` on the site.

---

## Tests

```bash
npm ci                   # install dependencies
npx prisma generate      # generate the Prisma client (required before tests/typecheck)
npm test                 # unit tests (node:test via tsx)
npm run test:e2e         # Playwright end-to-end journeys (needs E2E_DATABASE_URL + a build)
npm run test:all         # typecheck + lint + i18n + unit + build + e2e
```

**Unit tests** (`tests/*.test.ts`): hours totals and the 24-hour day cap (`hours.test.ts`), pace and risk rules over whole months (`pace.test.ts`, `risk.test.ts`), reminder rules for every day of a month (`reminder-rules.test.ts`), reminder message templates contain no sensitive words (`reminder-templates.test.ts`), the reply parser, the pilot form, PDF packet generation (a real PDF parsed back: totals, entries, Spanish, emoji, many pages, attached photos, no forbidden data), and the security layer (zod schemas, signed file links, rate limits, error scrubbing).

**End-to-end tests** (`tests/e2e/`, Playwright, Pixel 7 viewport):
- `member-journey.spec.ts`: landing → sign up by email link → 4-step onboarding → log hours with a proof photo → the 24-hour rule → history with signed proof link (unsigned = 404) → download and parse the PDF packet.
- `navigator-journey.spec.ts`: join link/QR + flyer → a new member signs up and shares → shows on the navigator dashboard → navigator logs hours for them → CSV exports → another organization gets 404 → member stops sharing → access ends at once.
- `admin.spec.ts`: `ADMIN_EMAILS` bootstrap → overview numbers → error log (scrubbed) → delete an account for an emailed request → sign-in on the same phone still works.

The e2e runner (`scripts/e2e-server.mjs`) uses its **own** database and refuses to run against `DATABASE_URL`. It migrates and seeds that database, writes emails to `.e2e/outbox` instead of sending them, and starts the production build on port 3100.

```bash
createdb keepcover_e2e
npm run build
E2E_DATABASE_URL=postgresql://you@localhost:5432/keepcover_e2e npm run test:e2e
# Uses Playwright's Chromium (npx playwright install chromium). To use installed Chrome: PW_CHANNEL=chrome
```

---

## Local development

**You need** Node.js 20 and PostgreSQL (local, Docker, or a free Neon branch).

```bash
npm install
cp .env.example .env
#   set DATABASE_URL and DIRECT_URL to your local database (bottom of the file)
#   NEXTAUTH_URL=http://localhost:3000, EMAIL_TRANSPORT=console
#   NEXTAUTH_SECRET / CRON_SECRET: openssl rand -hex 24
npx prisma migrate dev
npm run db:seed
npm run dev        # http://localhost:3000
```

With `EMAIL_TRANSPORT="console"`, the sign-in link prints in the terminal running the server (it starts with `[email:console]`).

### Demo accounts (from the seed)

Sign in as any of these. The seed creates hours for this month and last month based on today's date.

| Email | Role | Notes |
|---|---|---|
| `navigator@example.com` | Navigator | Riverside Community Clinic (Demo). Join link `/j/RVRSD7` |
| `navigator.eastside@example.com` | Navigator | Eastside Food Bank (Demo). Join link `/j/EASTF8`. A second org, used to check that orgs can't see each other |
| `carmen.demo@example.com`, `devon.demo@example.com` | Member | Eastside members (Spanish/behind, English/done), both sharing |
| `admin@example.com` | Admin | Manages orgs and roles |
| `maria.demo@example.com` | Member | Georgia, work shifts, on track, proof photo, sharing |
| `jose.demo@example.com` | Member | **Spanish**, volunteering, **behind pace** (the reminder demo): text reminders on (log mode), trusted helper Ana, sharing |
| `aisha.demo@example.com` | Member | School and work, over 80 hours, sharing |
| `tom.demo@example.com` | Member | Kentucky, caregiving, behind, exemption with an uploaded PDF letter, sharing |
| `linh.demo@example.com` | Member | In the org but **not** sharing (hidden from navigator) |

All demo members are already onboarded and have a name and a state. To see onboarding, sign in with any new email.

Re-running `npm run db:seed` resets these accounts. It doesn't touch any others.

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm run i18n:check` | Fails if `es.json` and `en.json` keys differ |
| `npm run db:migrate` / `npm run db:deploy` | Create a migration (dev) / apply migrations (prod) |
| `npm run db:seed` | Load demo data (resets only the demo accounts) |
| `npm test` / `npm run test:e2e` / `npm run test:all` | See [Tests](#tests) |
| `npm run reminders:run` | Run the daily reminder job now against the running server. `-- --dry-run` shows decisions only, `-- --email=…` targets one member |

### Environment variables

All settings and secrets come from the environment; [`.env.example`](.env.example) lists and explains every one. In Docker, `docker-compose.yml` builds `DATABASE_URL` from `POSTGRES_PASSWORD` and fails fast if a required value is missing.

| Variable | Required | Description |
|---|---|---|
| `NEXTAUTH_URL` | yes | Public URL, e.g. `https://keepcover.example.org` |
| `NEXTAUTH_SECRET` | yes | Signs sessions, sign-in links, stop links and file links |
| `POSTGRES_PASSWORD` | Docker | Password for the bundled Postgres |
| `DATABASE_URL`, `DIRECT_URL` | outside Docker | Postgres connection strings |
| `CRON_SECRET` | yes | Bearer token for `/api/cron/reminders` (16+ chars) |
| `BACKUP_PASSPHRASE` | Docker | Encrypts backups. Keep a copy off the server |
| `ADMIN_EMAILS` | first deploy | Comma-separated; these accounts get the admin role at start |
| `EMAIL_TRANSPORT` | no | `resend` (default), `console` (dev), `file` (tests) |
| `RESEND_API_KEY`, `EMAIL_FROM` | prod | Resend key and a sender on a verified domain |
| `APP_TIMEZONE` | no | What "today" means, and the job schedule time zone. Default `America/New_York` |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PREFIX`, `S3_PROVIDER` | backups | S3-compatible backup storage |
| `BACKUP_SCHEDULE`, `BACKUP_RETENTION_DAYS`, `BACKUP_LOCAL_DAYS`, `BACKUP_UPLOADS` | no | Defaults: 03:00 nightly, 30, 7, true |
| `REMINDERS_ENABLED`, `REMINDER_SCHEDULE`, `REMINDER_MAX_PER_RUN` | no | Defaults: true, 10:00 daily, 80 emails per run |
| `SMS_PROVIDER`, `WHATSAPP_PROVIDER`, `TWILIO_*` | no | See [Twilio](#turning-on-text-messages-twilio) |
| `REPLY_EMAIL_DOMAIN`, `INBOUND_EMAIL_SECRET` | no | Reply-to-log by email (Cloudflare Email Worker) |
| `PUBLIC_CONTACT_EMAIL` | launch | Contact on Privacy/Terms/Security/Delete pages |
| `ADMIN_NOTIFY_EMAIL` | no | Who gets pilot-request emails. Empty = all admins |
| `PLAUSIBLE_SRC`, `PLAUSIBLE_DOMAIN` | no | Self-hosted Plausible on public pages only. Empty = no analytics |
| `UPLOAD_DIR` | no | Proof file folder. `/app/uploads` in Docker |
| `APP_PORT` | no | Host port bound on 127.0.0.1. Default 3000 |

---

## What it does

**Members**
- **Sign in with an email link.** There is no password.
- **4-step onboarding** in plain language:
  1. Their state.
  2. A yes/no exemption checklist. It never asks for medical details.
  3. Their usual hours per week.

  KeepCover then sets a monthly target (80 by default) and shows a projection, for example "At 15 hours a week you'd get about 65, about 15 short."
- **Dashboard.** A large progress ring shows hours vs. target, with a plain status ("You're on track" / "You need 12 more hours by Jan 31") and the days left. There is one large **Add hours** button.
- **Add hours in about 5 taps.**
  - Date chips: Today, Yesterday, Other day.
  - A large number field with − / + buttons and quick picks (1, 2, 4, 8).
  - Icon tiles for the activity type.
  - An optional note.
  - An optional photo or PDF. Photos are **shrunk in the browser** (max 1600px, JPEG) before upload: a 500 KB photo became 123 KB in testing.
- **Works offline.** If the connection drops, the entry (including its photo) is saved in IndexedDB on the phone and uploads automatically once the phone is back online. Each entry carries a random ID made on the phone, so a re-sent entry is never counted twice. A small service worker lets Home, Add hours, and History open without a connection.
- **History** grouped by week (Sunday to Saturday), with weekly and monthly totals. Members can edit or delete their own entries, and the totals update.
- **Exemption wallet.** Each claim has a checklist: claim written down, paper uploaded, given to state. Members can upload or replace a photo of the paper at any time, and each type suggests which paper might help.
- **One-tap PDF proof packet.** One PDF for the month with:
  - the member's name, email, state, and month
  - totals and hours by type
  - a table of every entry
  - the exemption summary
  - a disclaimer page
  - the uploaded proof photos and PDFs attached at the end

  Every page carries the banner **"Member-prepared summary — not a government form."**
- A printable HTML report, data export (JSON), and account deletion.

**Navigators (organization dashboard).** Clinics, food banks, and libraries get this free during the pilot.
- **Members:** only members of the navigator's own organization who are sharing with it, sorted by risk:
  - **red:** under 7 days to the deadline and still short;
  - **yellow:** behind pace;
  - **green:** on track, done, or sent to the state.

  Navigators can search by name.
- **Member detail:** this month's progress, last activity, exemption status, and every entry, plus:
  - **Send reminder now.** It follows the same opt-out and 3-a-week rules as the daily job, and sends at most one a day.
  - **Log hours for the member.** The entry is marked "Entered by navigator" in the member's History and in the proof packet.
  - **Download the member's PDF packet.**
- **Invite:** the org's QR code and short link (`/j/CODE`), plus a printable one-page flyer in English and Spanish. A member who scans it signs up with their email and sees a plain-language consent screen with three choices: *Yes, join and share*, *Join but don't share*, or *No thanks*. Making a new link retires old flyers.
- **Stats:**
  - members enrolled and members sharing;
  - percent on track, and counts by color;
  - proof packets made;
  - estimated coverage-months protected;
  - members who joined by link;
  - hours entered by navigators.

  Both the summary and the member list can be exported as CSV.

**Admins** create organizations, assign roles, **invite navigators by email**, remove them (which signs them out at once), and read the audit log. Admins get no extra access to member data.

**Reminders.** A daily job sends:
- a nudge when a member is behind the expected pace;
- stronger alerts 7 days and 2 days before the deadline if they're still short;
- one "you reached 80 hours" confirmation.

No member gets more than 3 in any 7 days. Messages are in the member's language and always include the hours left and the deadline date. Members can turn reminders off in Settings, with the one-click link in every email, or by replying STOP, and it takes effect on the next send. They can also log hours by replying to a reminder (e.g. "8 work") and get a confirmation back. A member can add one **trusted helper** (a family member or friend), with explicit consent, who gets a copy of the "you're behind" alerts only. The member can remove the helper at any time, and the helper can stop the emails themselves.

### Roles and security (navigator side)
- **One organization per navigator.** Every navigator query is scoped to the organization the admin placed them in. Navigators and admins can't switch organizations from Settings or a join link.
- **Every request re-checks two things:** that the member is in the same organization, *and* that their consent is still active. This covers pages, server actions (log hours, send reminder), the packet download, proof files, and CSV export.
  - When a member clicks **Stop sharing**, the very next request is refused.
  - Another organization's member returns 404, so a navigator can't even tell that member exists.
  - The acceptance test forges a form with another organization's member id. It is refused, and nothing is written.
- **Audit log.** Every navigator view and action writes an `AuditLog` row: list, member, proof file, packet, log hours, reminder, CSV export, stats, flyer.
  - Members see "Who looked at your info" in Settings.
  - Admins see recent activity, with emails masked.
- **Admin invites can't turn a member account into a navigator.** This keeps member data and staff access apart.

## Privacy by design

- The only identifier collected is an email address. A phone number is optional and used only for text reminders the member turns on.
- There are **no fields** for SSN, Medicaid/SNAP IDs, diagnoses, or medical details, and the schema comment says not to add any. Notes are capped at 280 characters, and the form tells people not to enter health details.
- Proof files are stored on your own server's disk, never in public storage. `/api/files/...` checks every request: only the owner, or a navigator the owner is currently sharing with, can open a file. Everyone else gets a 404. File types are checked from the file's bytes, not its name.
- Consent is an append-only log (`ConsentRecord`). Leaving or switching organizations revokes it automatically.
- Server logs never include email bodies sent through Resend.

**Public site.** A landing page (headline, a plain-language explainer of the January 1, 2027 work requirement, 3 steps, who it's for, FAQ), a pilot-request form for clinics, food banks and libraries, and trust pages: Privacy (short + full), Terms, Security, and **Delete my data** (two taps). Every public page has a Spanish URL under `/es` (`/es`, `/es/pilot`, `/es/privacy`…), linked with hreflang. Pilot requests are saved to the `PilotRequest` table and emailed to the admin. Admins review them in **Admin → Pilot requests** and can turn one into an organization with one tap.

## How it works

### Onboarding and monthly target (`src/lib/state-rules.ts`)
- The Medicaid community-engagement rule for expansion adults and the SNAP rule for most adults without dependents are both 80 hours a month. **80 is the default for every state.**
- `STATE_OVERRIDES` is the one place to set a different number for a state, once that state publishes one. Don't guess. Members are always told to confirm with their state.
- Exemptions checked during onboarding become `claimed` exemptions in the wallet. They don't lower the target, because only the state decides.
- Members who existed before onboarding was added are marked as onboarded by the migration, so they skip it.

### Offline queue (`src/lib/offline-queue.ts`, `src/components/OfflineSync.tsx`, `public/sw.js`)
- Saving while offline, or when the request fails on the network, stores the entry in IndexedDB, tagged with the user's id, so a shared phone never uploads one person's hours to another person's account.
- Sync runs on load, on the browser's `online` event, and every 30 seconds. If the server rejects an entry (e.g. more than 24 hours on one day), the entry is shown with the reason and a **Remove it** button.
- `POST /api/entries` accepts a `clientId`, and a repeated `clientId` returns the existing entry. The API also rejects requests from other sites (cross-site POSTs).
- The service worker caches only `/dashboard`, `/hours/new`, and `/hours`, network-first, plus hashed static files. **Sign out** clears the page cache.

### Proof packet (`src/lib/packet.ts`, `GET /api/packet?month=YYYY-MM`)
- The PDF is built on the server, so cheap phones don't do the work. Members get their own packet. Navigators can add `&member=<id>`, but only for members currently sharing with them.
- The packet is written in the member's language. Characters the standard PDF fonts can't draw, such as emoji in a note, are dropped, so building the PDF never fails.
- JPEG, PNG, and PDF proofs are attached, up to 5 pages per PDF and 40 MB in total. Files that can't be attached (WEBP, encrypted PDFs) are listed as "could not be added".

### Reminders (`src/lib/reminders/`)
- **`rules.ts`** is pure: given today's date, hours, target, and past sends, it decides which reminder (if any) is due. The unit tests run it for every day of a month for several kinds of member.
  - **Nudge:** when behind pace, outside the first-week grace period and the last week, with at least 4 days between nudges.
  - **`deadline_7` / `deadline_2`:** once each per month, if still short.
  - **`goal_met`:** once per month.
  - **Cap:** 3 reminders in any 7 days. One reminder sent by email and by text counts once.
  - **None:** if the month is marked submitted.
- **`engine.ts`** runs daily:
  - It re-reads each member's settings just before sending, so an opt-out made a second earlier is respected.
  - It sends email, plus text if the member turned it on, plus the helper copy for at-risk alerts.
  - Every delivery is written to `ReminderLog`: masked address, subject, body, provider, and `sent` / `logged` / `failed`.
  - A failed send isn't counted, so it's retried the next day.
- **`providers.ts`:** one `MessageProvider` interface for every channel.
  - Email goes through Resend (or the console in development).
  - SMS defaults to a **log** provider, which is free for pilots.
  - A Twilio provider (SMS and WhatsApp) switches on only by environment variables. It follows Twilio's documented REST API but **has not been run against a live account**. If a number has replied STOP to the carrier (error 21610), text reminders are turned off for that member.
- **`templates.ts`:** every message in EN/ES, from the locale files.
  - Each one includes the hours left and the deadline.
  - None ever includes program names (Medicaid/SNAP), IDs, health or exemption details, or entry notes, because texts show on lock screens. A unit test checks for those words.
  - Helpers see only "needs N more hours by DATE" and the name the member chose, never logged hours or entries.
- **Opting out.** Every email has a signed one-click stop link (`/stop` page, plus a `List-Unsubscribe` one-click header). Link scanners' GET requests never unsubscribe anyone. Replies of STOP / PARAR / UNSUBSCRIBE work too, and START turns reminders back on.

### Reply to log hours (`src/lib/reply-parser.ts`, `src/lib/reminders/inbound.ts`, `POST /api/inbound/email`)
- **`parseReply()`** is pure and channel-agnostic, so SMS replies can reuse it.
  - Hours: `8`, `2.5`, `2,5`, `8h`, `8 hours`.
  - Activity words in EN/ES: work/trabajo, volunteer/voluntariado, school/class/escuela, care/cuidé…
  - Dates: today/yesterday/ayer, weekday names, `12/5` (month/day in English, day/month in Spanish).
  - Several entries per reply, and commands (STOP, START, HELP, STATUS).
  - It ignores quoted history and signatures.
- **`processReply()`** creates entries through the same validation as the app, so the 24-hours-a-day limit and the no-future-dates rule still apply. It's idempotent per message, answers with what was saved and the new total, and explains anything it couldn't save. The raw text is never stored; only the outcome goes into `InboundMessage`.
- **Inbound email arrives through a free Cloudflare Email Worker** (`integrations/cloudflare-email-worker/`) that posts signed JSON. A reply is accepted only with a valid signature, a known reply token, **and** a From address that matches the member. Auto-replies and anything else are dropped without an answer. To add SMS replies later: identify the member by phone number in a Twilio webhook, call `processReply()`, and send the reply lines as one text.

### Navigator dashboard (`src/lib/org.ts`, `src/lib/risk.ts`, `src/app/(app)/navigator/`)
- `riskOf()` is pure and unit-tested. `orgMemberRows()` builds the risk-sorted list from a few grouped queries, not one query per member.
- **Coverage-months protected (estimate):** the member-months in the last 12 where a sharing member reached their goal or marked the month as sent. The stats page labels this as an estimate, not a decision by any state.
- **"Packets made"** counts packet downloads by the org's members and navigators, taken from the audit log.
- **Join codes** are 6 characters with no 0/O/1/I/L, so they're easy to type from a flyer. `/j/CODE` is public and only shows the org's name. Sign-in returns to `/join/CODE`, and only that path is allowed as a post-login redirect.
- **QR codes** come from the `qrcode` package (MIT, offline). The flyer is drawn with pdf-lib.

### Public site and SEO (`src/app/page.tsx`, `src/app/pilot/`, `src/lib/seo.ts`)
- **Languages by URL.** `middleware.ts` rewrites `/es/<page>` to the same page rendered in Spanish, so search engines and people without cookies get Spanish. `?lang=en|es` switches language in place. Only public pages have `/es` versions: `/es/dashboard` is a 404.
- **Metadata.** Each public page sets its title, description, canonical, hreflang, Open Graph and Twitter tags through `publicMetadata()`. `htmlLimitedBots: /.*/` in `next.config.ts` keeps them in `<head>` for every visitor (link previews read the head only). Signed-in pages are `noindex`. `sitemap.xml` lists the English and Spanish URLs, and `robots.txt` blocks private paths.
- **Share image.** `opengraph-image.tsx` is a text-only card made at build time. No photos anywhere: the landing page is about 170 KB in total.
- **Pilot form.** It's validated by `validatePilot()` (pure, unit-tested) and has a hidden honeypot field and a limit of 5 requests per hour per IP. The requester gets no automatic email, so the form can't be used to send mail to strangers.
- **Delete my data.** Tap 1 shows what will be deleted. Tap 2 deletes the account, entries, files, exemptions, reminders and helper. Settings links straight to the confirm step. Admin accounts are removed by another admin.
- **Analytics.** None by default: the pages make no third-party requests. Plausible loads only if both env vars are set, and only on the landing, pilot and trust pages.

### Pace rules (`src/lib/pace.ts`)
- The requirement defaults to **80 hours per calendar month**, due the **last day of the month**. Both are stored per `Deadline` row, so they can change later.
- No one is marked "Behind" in the **first 7 days** of a month. After that, "Behind" means fewer hours than a steady pace would have by today.
- A past month that ended short is "Behind". A month the member marked as sent stays "Sent to state".
- KeepCover never applies exemptions automatically. It reminds the member to confirm with their state.

### Internationalization
- Every UI and email string lives in `src/locales/en.json` and `src/locales/es.json`.
- Translation keys are type-checked: `t("dashboard.title")` fails to compile if the key doesn't exist. `npm run i18n:check` makes sure both files have the same keys.
- Language is chosen in this order: the signed-in user's saved preference, then the `kc_lang` cookie, then the browser's `Accept-Language`, then English. The header button switches language and saves the choice.
- To add a language, add `xx.json`, register it in `src/lib/i18n/config.ts`, and add it to the `Language` enum in `prisma/schema.prisma`.

### Accessibility
- WCAG AA color contrast (palette in `tailwind.config.ts`), visible focus rings, a skip link, labelled inputs with hints and errors tied by `aria-describedby`, `role="alert"` errors, `aria-current` in the nav, and a labelled progress bar.
- Tap targets are at least 48px. Activity type uses large radio cards instead of a dropdown, and quick-pick buttons cover common hour amounts.
- Pages ship about 105 KB of JS on first load and use system fonts, for cheap Android phones on slow data.
- An automated axe-core scan (WCAG 2.0/2.1 A + AA) found no violations at 360px width on the landing, login, all 3 onboarding steps, dashboard, add-hours, history, report, wallet, settings, navigator, and admin pages.
- The Add hours button and the login button stay disabled until the page's JavaScript has loaded. On a slow phone, an early tap would otherwise do a plain form submit, which puts the email address in the URL and sends no link.

### Project structure

```
Dockerfile               multi-stage image: deps → build → small non-root runtime
docker-compose.yml       app + db + jobs, health checks, volumes
docker-entrypoint.sh     migrations (with retries) → node server.js
docker/jobs/             backup.sh restore.sh reminders.sh entrypoint.sh (cron)
prisma/
  schema.prisma          data model (+ NextAuth tables)
  migrations/            SQL migrations
  seed.ts                demo orgs, navigators, admin, members
scripts/e2e-server.mjs   isolated server for Playwright
tests/                   unit tests; tests/e2e/ Playwright journeys
integrations/cloudflare-email-worker/   optional inbound email forwarder
src/
  app/
    page.tsx             landing (EN at /, ES at /es)
    pilot/ privacy/ terms/ security/ delete-data/   public pages
    login/ onboarding/ j/[code] join/[code]
    (app)/               signed-in pages: dashboard/ hours/ exemptions/ report/ settings/ navigator/ admin/ (+ admin/errors)
    api/                 auth, entries, packet, files (signed), org/flyer, org/export, me/export,
                         cron/reminders, inbound/email, reminders/stop, client-error, health
  instrumentation.ts     admin bootstrap on start; server error capture
  middleware.ts          CSP nonce, /es rewrite, sign-in redirect
  lib/
    schemas.ts           zod schemas for every input
    rate-limit.ts        named limits
    storage.ts           upload checks, disk storage, signed file URLs
    error-log.ts error-scrub.ts   grouped, scrubbed error log
    admin-stats.ts bootstrap.ts   admin overview; ADMIN_EMAILS
    hours.ts pace.ts risk.ts deadlines.ts state-rules.ts   hour math and on-track logic (pure)
    entries.ts entry-validation.ts   hour entries (shared browser/server validation)
    packet.ts flyer.ts   PDFs
    reminders/           rules (pure), engine, providers, templates, deliver, inbound, tokens
    reply-parser.ts      "8 work" → entries
    auth.ts session.ts access.ts audit.ts org.ts csv.ts seo.ts pilot*.ts email.ts env.ts i18n/
  locales/en.json es.json
```

## Known limits and next steps

- **Real texts need a paid provider**, and the Twilio/WhatsApp providers haven't run against live accounts. Inbound SMS replies aren't wired up yet.
- **The inbound email worker hasn't been deployed**; the app endpoint is tested with signed requests.
- **Legal review.** The Privacy Policy and Terms are plain-language drafts. Have a lawyer review them before launch.
- **Rule facts can change.** The landing explainer follows the CMS interim final rule (June 2026). Recheck it when the final rule is published or your state announces details. Per-state hour counts and due dates are defaults (`STATE_OVERRIDES`).
- **One server.** In-memory rate limits and on-disk files assume one app container (see [Free-tier limits](#free-tier-limits-and-when-to-upgrade)).
- Hours are self-reported. The report says so, and KeepCover doesn't verify them.

See [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) for everything that still needs a person.
