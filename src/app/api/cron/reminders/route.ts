import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runReminders, type RunOptions } from "@/lib/reminders/engine";
import { check, queryObject, schemas } from "@/lib/schemas";
import { logError, pruneErrors } from "@/lib/error-log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header = req.headers.get("authorization") ?? "";
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Daily reminder job. Call once a day:
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/reminders
 * Optional query: ?dryRun=1 (decide only), ?email=someone@example.org (one member),
 * ?now=2026-12-24T15:00:00Z (pretend date; ignored in production).
 */
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = check(schemas.cronQuery, queryObject(req.url));
  if (!q.ok) return NextResponse.json({ error: `bad ${q.field}` }, { status: 400 });
  const opts: RunOptions = { dryRun: q.data.dryRun, email: q.data.email };
  const now = q.data.now;
  if (now) {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_REMINDER_TIME_TRAVEL !== "1") {
      return NextResponse.json({ error: "now is not allowed in production" }, { status: 400 });
    }
    const d = new Date(now);
    if (Number.isNaN(d.getTime())) return NextResponse.json({ error: "bad now" }, { status: 400 });
    opts.now = d;
  }
  try {
    const result = await runReminders(opts);
    await pruneErrors();
    return NextResponse.json(result);
  } catch (err) {
    await logError({ source: "cron", where: "reminders", error: err });
    return NextResponse.json({ error: "reminder run failed" }, { status: 500 });
  }
}
