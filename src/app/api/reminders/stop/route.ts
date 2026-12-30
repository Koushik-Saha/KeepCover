import { NextResponse } from "next/server";
import { applyStop } from "@/lib/reminders/stop";

export const dynamic = "force-dynamic";

/**
 * One-click unsubscribe (RFC 8058): mail apps POST here from the
 * List-Unsubscribe header. The /stop page's button posts here too. No sign-in
 * needed: the signed token is the permission, and it can only turn things off.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const k = url.searchParams.get("k");
  const kind = await applyStop(k);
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
