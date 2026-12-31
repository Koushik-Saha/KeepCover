# KeepCover launch checklist

Everything here needs a person: accounts, DNS, legal, or a judgment call. The code, tests, Docker setup and backups are done (see README). Tick items as you go.

## 1. Accounts and domain (day 1)

- [ ] **Domain.** Register or choose one (e.g. `keepcover.org`). Decide the app hostname (`keepcover.your-domain.org` or the bare domain).
- [ ] **Oracle Cloud account**, Always Free Ampere A1 VM (2+ OCPU / 12+ GB). Consider upgrading to Pay As You Go ($0 within free limits) so the VM isn't reclaimed when idle.
- [ ] **Firewall:** VCN security list + Ubuntu firewall allow 22, 80, 443 only (8000 only during Coolify setup).
- [ ] **SSH:** key-only login, no password login; `sudo apt install unattended-upgrades` for security updates.
- [ ] **DNS:** `A` record for the app host (and the Coolify host) → the VM's public IP.
- [ ] **Coolify** installed, admin account with a strong password + 2FA, instance domain set, port 8000 closed afterwards.

## 2. Email (Resend), day 1–2

- [ ] Resend account; API key → `RESEND_API_KEY`.
- [ ] **Verify the sending domain in Resend** (add the SPF and DKIM records; DMARC recommended: `v=DMARC1; p=none; rua=mailto:…`). Wait for "Verified".
- [ ] `EMAIL_FROM` on that domain, e.g. `KeepCover <hello@mail.your-domain.org>`.
- [ ] Send yourself a sign-in link and check it lands in the inbox, not spam (Gmail and Outlook).
- [ ] Decide what happens past 100 emails/day (Resend free cap): keep `REMINDER_MAX_PER_RUN=80`, or plan Resend Pro when an org's member count needs it.

## 3. Backups, day 2

- [ ] **Bucket:** private bucket on Oracle Object Storage (or R2/B2), a key limited to that bucket → `S3_*` variables.
- [ ] `BACKUP_PASSPHRASE` generated and **saved in a password manager** (and with a second trusted person). Without it, backups are useless.
- [ ] After the first deploy: run `/jobs/entrypoint.sh backup` in the jobs container, then `restore --list` shows it in the bucket.
- [ ] **Restore drill** on a scratch server or a copy of the stack before launch, then every 3 months (put it in a calendar).
- [ ] Optional: bucket lifecycle rule that deletes objects after 31 days, as a second guard for the 30-day promise.

## 4. Deploy and configure

- [ ] Coolify resource from the repo (Docker Compose build pack), domain on the `app` service, all REQUIRED variables set (see `.env.example`).
- [ ] `ADMIN_EMAILS` = your address; sign in and confirm you land on `/admin`.
- [ ] `PUBLIC_CONTACT_EMAIL` = a **monitored** inbox (shown on Privacy, Terms, Security, Delete pages). Someone must answer it, including deletion requests.
- [ ] `ADMIN_NOTIFY_EMAIL` for pilot requests (or leave empty = all admins).
- [ ] `APP_TIMEZONE` set to where most members live (it decides "today" and when jobs run).
- [ ] `/api/health` returns `{"ok":true}`; Coolify shows app, db and jobs healthy.
- [ ] Check the security headers once on the live domain (e.g. securityheaders.com) and that `http://` redirects to `https://`.
- [ ] Check the jobs log the morning after: one `[backup] … done` and one `[reminders] …` line.
- [ ] Optional: an uptime monitor on `/api/health` (UptimeRobot or Uptime Kuma free) that emails you.

## 5. Legal and content (before any real member)

- [ ] **Lawyer review of the Privacy Policy** (`/privacy`) and **Terms** (`/terms`). They are plain-language drafts. Ask specifically about: whether KeepCover is a HIPAA business associate for partner clinics (it is designed to hold no health information, but a clinic partnership agreement may still require terms); state privacy laws where you operate; the 30-day backup retention wording; children (the service is for adults); the trusted-helper consent; the governing law/contact details in the Terms.
- [ ] Spanish versions reviewed by a native speaker (ideally someone from the member community), especially the consent screen, delete page and reminders.
- [ ] **Medicaid rule facts:** reread the landing explainer and FAQ against the latest CMS guidance and each pilot state's announcements (start date, 80 hours, exemptions, look-back months). Set `STATE_OVERRIDES` in `src/lib/state-rules.ts` only from official state sources.
- [ ] Organization agreement for pilots (a one-page MOU): navigators see only sharing members, every view is audit-logged, the org doesn't export member data elsewhere, and who to contact for deletion.
- [ ] Decide who handles a security report sent to the contact address, and how fast.

## 6. Pilot readiness

- [ ] Create the first organization in Admin (or approve its pilot request), invite its navigators, print the QR flyer (EN/ES) from Navigator → Invite.
- [ ] Test the full flow on a cheap Android phone on mobile data: QR → sign in → onboarding → add hours with a photo → packet PDF opens.
- [ ] Training note for navigators: how consent works, that members can stop sharing at any time, how to log hours for a member, how to read the colors.
- [ ] Decide the reminder send time (`REMINDER_SCHEDULE`, default 10:00) with the pilot org.

## 7. Later / only if needed

- [ ] **Text messages (paid):** only when an organization pays. Twilio account, A2P 10DLC brand + campaign registration (takes days to weeks), then `SMS_PROVIDER=twilio` + `TWILIO_*`. Test with one consenting member. Not yet tested against a live Twilio account.
- [ ] **Reply-to-log by email:** deploy `integrations/cloudflare-email-worker`, set up Cloudflare Email Routing for `REPLY_EMAIL_DOMAIN`, set `INBOUND_EMAIL_SECRET` on both sides, and send a test reply. Not yet run live.
- [ ] **Analytics:** none by default. If wanted, self-host Plausible CE and set `PLAUSIBLE_SRC` / `PLAUSIBLE_DOMAIN` (public pages only), and mention it in the Privacy Policy.
- [ ] Before more than one app container: move rate limits to a shared store and proof files to object storage.

## Recurring

- [ ] Monthly: `npm audit`, update dependencies, redeploy. Look at Admin → Error log.
- [ ] Monthly: check disk use on the VM (`df -h`) and bucket size against the free limits (README → Free-tier limits).
- [ ] Every 3 months: restore drill.
- [ ] Keep a private list of deletion requests (date + email) for 30 days. If you ever restore a backup, re-delete those accounts.
