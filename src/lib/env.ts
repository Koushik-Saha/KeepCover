import "server-only";

function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  get appUrl() {
    return read("NEXTAUTH_URL", "http://localhost:3000").replace(/\/$/, "");
  },
  /** resend (real email) | console (print to log, dev) | file (JSON files in EMAIL_OUTBOX_DIR, tests). */
  get emailTransport(): "resend" | "console" | "file" {
    const t = process.env.EMAIL_TRANSPORT;
    return t === "console" || t === "file" ? t : "resend";
  },
  get emailOutboxDir(): string {
    return process.env.EMAIL_OUTBOX_DIR || ".e2e/outbox";
  },
  get resendApiKey() {
    return read("RESEND_API_KEY");
  },
  get emailFrom() {
    return read("EMAIL_FROM");
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? "";
  },
  get timeZone() {
    return process.env.APP_TIMEZONE || "America/New_York";
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR || "./uploads";
  },
  /** Public contact shown on the privacy/security/delete pages. Unset = "ask your organization". */
  get contactEmail(): string | null {
    const raw = process.env.PUBLIC_CONTACT_EMAIL ?? "";
    return /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(raw.trim()) ? raw.trim() : null;
  },
  /** Who gets pilot-request emails (comma-separated). Empty = every admin account. */
  get adminNotifyEmails(): string[] {
    return (process.env.ADMIN_NOTIFY_EMAIL ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  },
  /** Optional self-hosted Plausible: both must be set, script must be https. */
  get plausible(): { src: string; domain: string } | null {
    const src = process.env.PLAUSIBLE_SRC ?? "";
    const domain = process.env.PLAUSIBLE_DOMAIN ?? "";
    return /^https:\/\/[^\s"']+\.js$/.test(src) && /^[a-z0-9.-]+$/i.test(domain) ? { src, domain } : null;
  },
};
