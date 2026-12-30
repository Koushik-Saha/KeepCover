# KeepCover

A free proof wallet for Medicaid and SNAP members. It helps people track the **80 hours a month** of work, school, volunteering, or caregiving that some states require, keep proof in one place, and avoid losing coverage over paperwork.

> KeepCover is not a government agency and does not decide eligibility. Always confirm requirements with your state.

## What it does

**Members**
- **Sign in with an email link.** There is no password.
- **3-step onboarding** in plain language:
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

**Navigators** see members of their organization *only* while those members are sharing with them. The view is read-only.

**Admins** create organizations, assign roles, and link people to organizations. Admins get no extra access to member data.

**Reminders.** A daily job sends:
- a nudge when a member is behind the expected pace;
- stronger alerts 7 days and 2 days before the deadline if they're still short;
- one "you reached 80 hours" confirmation.

No member gets more than 3 in any 7 days. Messages are in the member's language and always include the hours left and the deadline date. Members can turn reminders off in Settings, with the one-click link in every email, or by replying STOP, and it takes effect on the next send. They can also log hours by replying to a reminder (e.g. "8 work") and get a confirmation back. A member can add one **trusted helper** (a family member or friend), with explicit consent, who gets a copy of the "you're behind" alerts only. The member can remove the helper at any time, and the helper can stop the emails themselves.

## Privacy by design

- The only identifier collected is an email address. Phone is optional and not used yet.
- There are **no fields** for SSN, Medicaid/SNAP IDs, diagnoses, or medical details, and the schema comment says not to add any. Notes are capped at 280 characters, and the form tells people not to enter health details.
- Proof files are stored on your own server's disk, never in public storage. `/api/files/...` checks every request: only the owner, or a navigator the owner is currently sharing with, can open a file. Everyone else gets a 404. File types are checked from the file's bytes, not its name.
- Consent is an append-only log (`ConsentRecord`). Leaving or switching organizations revokes it automatically.
- Server logs never include email bodies sent through Resend.

## Stack (free tiers only)

| Piece | Choice |
|---|---|
| App | Next.js 15 (App Router, TypeScript, Server Actions) |
| Styling | Tailwind CSS 3, system fonts (no font downloads) |
| Database | PostgreSQL on Neon free tier, via Prisma 6 |
| Auth | NextAuth v4, email magic link, database sessions |
| Email | Resend free tier (HTTP API, 100 emails/day) |
| Files | Local disk / Docker volume (no third-party storage account needed) |
| PDF | pdf-lib (built on the server; standard fonts, nothing to download) |
| Hosting | Docker on your own server (Coolify) |

---

## Local setup

**You need** Node.js 18.18+ (20 recommended) and a PostgreSQL database. A local Postgres works, or a free Neon branch.

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env
#   - set DATABASE_URL and DIRECT_URL (both the same for a local Postgres)
#   - set NEXTAUTH_SECRET:   openssl rand -base64 32
#   - set CRON_SECRET:       openssl rand -hex 32
#   - for local dev, set EMAIL_TRANSPORT="console" (no Resend key needed)

# 3. Create tables and load demo data
npx prisma migrate dev
npm run db:seed

# 4. Run
npm run dev        # http://localhost:3000
```

With `EMAIL_TRANSPORT="console"`, the sign-in link prints in the terminal running the server. It starts with `[email:console]`. Open that link to sign in.

### Demo accounts (from the seed)

Sign in as any of these. The seed creates hours for this month and last month based on today's date.

| Email | Role | Notes |
|---|---|---|
| `navigator@example.com` | Navigator | Riverside Community Clinic (Demo) |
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
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run i18n:check` | Fails if `es.json` and `en.json` keys differ |
| `npm run db:migrate` | Create/apply a migration in dev |
| `npm run db:deploy` | Apply migrations (production) |
| `npm run db:seed` | Load demo data |
| `npm test` | Unit tests (reminder rules, reply parser, message templates) |
| `npm run reminders:run` | Run the daily reminder job now against the running server. Add `-- --dry-run` to see decisions only, `-- --email=…` for one member |

---

## Environment variables

All secrets come from the environment. See `.env.example`.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string (Neon **pooled** URL) |
| `DIRECT_URL` | yes | Postgres direct URL, used for migrations (Neon **direct** URL) |
| `NEXTAUTH_URL` | yes | Public URL of the app, e.g. `https://keepcover.example.org` |
| `NEXTAUTH_SECRET` | yes | Random secret for sessions and tokens |
| `EMAIL_TRANSPORT` | no | `resend` (default) or `console` (dev only) |
| `RESEND_API_KEY` | prod | Resend API key |
| `EMAIL_FROM` | prod | Sender, e.g. `KeepCover <hello@your-domain.org>` (domain verified in Resend) |
| `CRON_SECRET` | prod | Bearer token for `/api/cron/reminders` (16+ chars) |
| `APP_TIMEZONE` | no | Decides what "today" means. Default `America/New_York` |
| `UPLOAD_DIR` | no | Where proof files are saved. Default `./uploads` (`/app/uploads` in Docker) |
| `REMINDER_MAX_PER_RUN` | no | Cap on reminder emails per run. Default 80, to stay under Resend's free daily limit. Members over the cap are picked up the next day |
| `SMS_PROVIDER` | no | `log` (default, free: the text is written to ReminderLog and the console only) or `twilio` |
| `WHATSAPP_PROVIDER` | no | `off` (default), `log`, or `twilio` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID`, `TWILIO_WHATSAPP_FROM` | no | Only for a paying org. Twilio is used only if the provider is set to `twilio` **and** these are set |
| `REPLY_EMAIL_DOMAIN` | no | Turns on "reply to log hours". Reminders get `Reply-To: log+<token>@<domain>` |
| `INBOUND_EMAIL_SECRET` | with reply | Shared secret that signs inbound email posts (`openssl rand -hex 32`) |

## Free services setup

**Neon (database)**
1. Create a free project at neon.tech.
2. Copy the *pooled* connection string into `DATABASE_URL` and the *direct* one into `DIRECT_URL`. Both need `?sslmode=require`.

**Resend (email)**
1. Create a free account at resend.com and add an API key → `RESEND_API_KEY`.
2. Verify your sending domain (add the DNS records Resend shows you). Then set `EMAIL_FROM` to an address on it.
3. For a quick test before verifying a domain, `onboarding@resend.dev` works, but it only delivers to your own Resend account email.

## Deploy with Coolify (Docker)

The `Dockerfile` builds a small Next.js standalone image. On start, it runs `prisma migrate deploy`, then starts the server.

1. Push this repo to GitHub, GitLab, or any Git host Coolify can reach.
2. In Coolify: **New Resource → Application → your repo**, build pack **Dockerfile**, port **3000**.
3. Add all environment variables from the table above. Set `NEXTAUTH_URL` to your real domain and `EMAIL_TRANSPORT=resend`.
4. Add a **persistent storage** volume mounted at `/app/uploads`. Proof files live here, so back it up.
5. Health check path: `/api/health`.
6. Deploy. To load demo data on a staging server, run it once from your machine against that database: `DATABASE_URL=... npm run db:seed`.

**Daily reminders.** In Coolify, open the app → **Scheduled Tasks**, and add a daily task (e.g. `0 15 * * *`):

```sh
node -e "fetch('http://127.0.0.1:3000/api/cron/reminders',{method:'POST',headers:{Authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>r.text()).then(console.log)"
```

Any external cron works too:
`curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/reminders`

**Docker Compose.** `docker compose up --build` runs the app with an uploads volume. `docker compose --profile localdb up` also starts a local Postgres. Point `DATABASE_URL` at `postgresql://keepcover:keepcover@db:5432/keepcover` for that.

**Making the first admin.** Sign in once with your email, then run:
```sql
UPDATE "User" SET role = 'admin' WHERE email = 'you@example.org';
```

---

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
prisma/
  schema.prisma          data model (+ NextAuth tables)
  migrations/            SQL migrations
  seed.ts                demo org, navigator, admin, 5 members
src/
  app/
    page.tsx             landing
    login/               magic-link sign-in + "check your email"
    (app)/               signed-in pages (bottom nav)
      dashboard/ hours/ exemptions/ report/ settings/ navigator/ admin/
    onboarding/          3-step setup (outside the bottom-nav layout)
    api/
      auth/[...nextauth] NextAuth
      entries/           create/update/delete hour entries (used by the offline queue)
      packet             PDF proof packet
      files/[...key]     access-checked proof files
      cron/reminders     daily reminder job
      inbound/email      signed webhook for email replies
      reminders/stop     one-click unsubscribe (POST)
      me/export          "download my data"
      health             health check
  components/            UI pieces (Field, ProgressBar, MonthReport, BottomNav…)
  lib/
    auth.ts session.ts   NextAuth config, requireUser/requireRole
    access.ts            consent + navigator access rules
    deadlines.ts pace.ts monthly totals and on-track logic
    reminders/           rules (pure), engine, providers, templates, deliver, inbound, tokens
    reply-parser.ts      "8 work" -> entries (pure, shared by email/SMS)
    email.ts             Resend HTTP API + email layout
    storage.ts           upload validation and disk storage
    entries.ts           hour-entry create/update/delete with idempotent clientId
    entry-validation.ts  shared browser/server validation
    offline-queue.ts     IndexedDB queue (browser)
    compress-image.ts    in-browser photo shrinking
    packet.ts            PDF proof packet
    state-rules.ts       monthly target by state + projection
    i18n/                locale config, typed translator, server/client helpers
  locales/en.json es.json
  middleware.ts          sends signed-out visitors to /login
```

## Known limits and next steps

- **Real texts need a paid provider.** SMS runs in free log mode until a paying org sets the Twilio variables. The Twilio and WhatsApp providers have not been tested against live accounts. WhatsApp also needs Meta-approved templates. Inbound SMS replies aren't wired up yet, though the parser is ready.
- **The inbound email worker has not been deployed.** The app endpoint is tested with signed requests, but the Cloudflare worker itself hasn't been run.
- **State rules vary.** The due date and hour count are general defaults. A state-rules table could set them per member.
- **Rate limiting is in memory** (3 sign-in emails per address per 10 minutes). That's fine for one container. Use a shared store if you run several replicas.
- **Proof files sit on one server's disk.** Back up the `/app/uploads` volume, and the database.
- Hours are self-reported. The report says so, and KeepCover doesn't verify them.
