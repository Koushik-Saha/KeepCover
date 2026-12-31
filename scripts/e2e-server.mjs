// Starts KeepCover for the end-to-end tests (used by playwright.config.ts).
// Uses its OWN database (E2E_DATABASE_URL), migrates + seeds it, and writes
// emails to .e2e/outbox instead of sending them. Needs `npm run build` first.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";

const db = process.env.E2E_DATABASE_URL;
if (!db) {
  console.error("Set E2E_DATABASE_URL to an EMPTY test database, e.g. postgresql://you@localhost:5432/keepcover_e2e");
  process.exit(1);
}
if (process.env.DATABASE_URL && db === process.env.DATABASE_URL) {
  console.error("E2E_DATABASE_URL must not be your main DATABASE_URL: the tests reseed it.");
  process.exit(1);
}
const distDir = process.env.NEXT_DIST_DIR || ".next";
if (!existsSync(`${distDir}/BUILD_ID`)) {
  console.error("No production build found. Run `npm run build` first.");
  process.exit(1);
}

const port = process.env.E2E_PORT || "3100";
rmSync(".e2e", { recursive: true, force: true });
const env = {
  ...process.env,
  DATABASE_URL: db,
  DIRECT_URL: db,
  NEXTAUTH_URL: `http://localhost:${port}`,
  NEXTAUTH_SECRET: process.env.E2E_NEXTAUTH_SECRET || "e2e-only-secret-not-for-production-use",
  CRON_SECRET: "e2e-cron-secret-0123456789",
  EMAIL_TRANSPORT: "file",
  EMAIL_OUTBOX_DIR: ".e2e/outbox",
  UPLOAD_DIR: ".e2e/uploads",
  SMS_PROVIDER: "log",
  E2E: "1",
  ADMIN_EMAILS: "boot.admin@example.com",
  PRISMA_HIDE_UPDATE_MESSAGE: "1",
};
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { env, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
// Apply migrations and (re)load the demo data. Nothing is dropped: tests use
// unique emails, so data from earlier runs doesn't matter. For a clean slate,
// recreate the test database yourself (dropdb/createdb).
run("npx", ["prisma", "migrate", "deploy"]);
run("npx", ["tsx", "prisma/seed.ts"]);
const server = spawn("npx", ["next", "start", "-p", port], { env, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
