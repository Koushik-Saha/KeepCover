import { NextResponse } from "next/server";
import { ipFrom, limit } from "@/lib/rate-limit";
import { applyStop } from "@/lib/reminders/stop";
import { check, schemas } from "@/lib/schemas";

export const dynamic = "force-dynamic";

/**
 * One-click unsubscribe (RFC 8058): mail apps POST here from the
 * List-Unsubscribe header. The /stop page's button posts here too. No sign-in
 * needed: the signed token is the permission, and it can only turn things off.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!limit("stopIp", ipFrom(req.headers))) return new NextResponse("too many requests", { status: 429 });
  const parsed = check(schemas.stopQuery, { k: url.searchParams.get("k") ?? "" });
  const k = parsed.ok ? parsed.data.k : null;
  const kind = k ? await applyStop(k) : null;
  const fromPage = (await req.formData().catch(() => null))?.get("from") === "page";
  if (fromPage) {
    return NextResponse.redirect(new URL(`/stop?done=${kind ? 1 : 0}&k=${encodeURIComponent(k ?? "")}`, url), 303);
  }
  return new NextResponse(kind ? "ok" : "invalid", { status: kind ? 200 : 400 });
}

// Link scanners and prefetchers use GET: never unsubscribe on GET, just show the page.
export function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/stop?k=${encodeURIComponent(url.searchParams.get("k") ?? "")}`, url), 303);
}
