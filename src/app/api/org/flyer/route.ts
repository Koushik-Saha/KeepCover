import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { buildFlyer } from "@/lib/flyer";
import { getMessages, type Locale } from "@/lib/i18n/config";
import { createTranslator } from "@/lib/i18n/translate";
import { ensureJoinCode, joinLink } from "@/lib/org";
import { limit } from "@/lib/rate-limit";
import { check, queryObject, schemas } from "@/lib/schemas";
import { notCrossSite } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** GET /api/org/flyer?lang=en|es — the navigator's own org only. */
export async function GET(req: Request) {
  if (!notCrossSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const viewer = await getCurrentUser();
  const org = viewer?.membership?.organization;
  if (!viewer || (viewer.role !== "navigator" && viewer.role !== "admin") || !org) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const q = check(schemas.flyerQuery, queryObject(req.url));
  if (!q.ok) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!limit("export", viewer.id)) return NextResponse.json({ error: "too many requests" }, { status: 429 });
  const lang: Locale = (q.data.lang as Locale) || "en";
  const bytes = await buildFlyer({ t: createTranslator(getMessages(lang)), orgName: org.name, link: joinLink(await ensureJoinCode(org.id)), lang });
  await audit({ actorId: viewer.id, action: "download_flyer", organizationId: org.id, detail: lang });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="keepcover-flyer-${lang}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
