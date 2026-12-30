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
  get emailTransport(): "resend" | "console" {
    return process.env.EMAIL_TRANSPORT === "console" ? "console" : "resend";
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
};
