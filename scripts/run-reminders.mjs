// Run the daily reminder job by hand against a running server.
//   npm run reminders:run                      # real run
//   npm run reminders:run -- --dry-run         # decide only, send nothing
//   npm run reminders:run -- --email=jose.demo@example.com --now=2026-12-24T15:00:00Z
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "1"];
  }),
);
const base = (process.env.REMINDER_RUN_URL || process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET is not set (put it in .env).");
  process.exit(1);
}
const url = new URL(`${base}/api/cron/reminders`);
if (args["dry-run"]) url.searchParams.set("dryRun", "1");
if (args.email) url.searchParams.set("email", args.email);
if (args.now) url.searchParams.set("now", args.now);

const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`HTTP ${res.status}`, body);
  process.exit(1);
}
const { items = [], ...summary } = body;
console.log(summary);
for (const i of items) {
  const what = i.type ? `${i.type} -> ${i.deliveries.map((d) => `${d.recipient}/${d.channel}:${d.status}`).join(", ")}` : `skip (${i.reason})`;
  console.log(`  ${i.member.padEnd(22)} ${i.language}  ${String(i.remaining).padStart(5)} hrs left  ${what}`);
}
