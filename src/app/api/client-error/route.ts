import { NextResponse } from "next/server";
import { logError } from "@/lib/error-log";
import { ipFrom, limit } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/same-origin";
import { check, schemas } from "@/lib/schemas";

export const dynamic = "force-dynamic";

/** Browser-side crashes reported by the error page (same origin only, rate limited). */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  if (!limit("clientErrorIp", ipFrom(req.headers))) return new NextResponse(null, { status: 429 });
  const body = await req.text();
  if (body.length > 2000) return new NextResponse(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const r = check(schemas.clientError, json);
  if (!r.ok) return new NextResponse(null, { status: 400 });
  await logError({ source: "client", where: r.data.path ?? "browser", error: r.data.message, digest: r.data.digest });
  return new NextResponse(null, { status: 204 });
}
