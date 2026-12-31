import { NextResponse } from "next/server";
import { canNavigatorView } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { syncDeadline } from "@/lib/deadlines";
import { currentMonth, dayToDate, isMonthKey, monthRange, todayISO } from "@/lib/dates";
import { getMessages, intlLocale } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { createTranslator, type MessageKey } from "@/lib/i18n/translate";
import { buildPacket, packetFileName } from "@/lib/packet";
import { limit } from "@/lib/rate-limit";
import { check, queryObject, schemas } from "@/lib/schemas";
import { notCrossSite } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/packet?month=YYYY-MM[&member=<id>]
 * Members get their own packet. Navigators may pass ?member= for someone who
 * is currently sharing with them.
 */
export async function GET(req: Request) {
  if (!notCrossSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const viewer = await getCurrentUser();
  if (!viewer) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const q = check(schemas.packetQuery, queryObject(req.url));
  if (!q.ok) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!limit("packet", viewer.id)) return NextResponse.json({ error: "too many requests" }, { status: 429 });
  const thisMonth = currentMonth();
  const m = q.data.month ?? null;
  const month = isMonthKey(m) && m <= thisMonth ? m : thisMonth;
  const memberId = q.data.member || viewer.id;
  if (memberId !== viewer.id && !(await canNavigatorView(viewer, memberId))) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const member = await prisma.user.findUnique({ where: { id: memberId } });
  if (!member) return NextResponse.json({ error: "not found" }, { status: 404 });

  // A member's packet is written in the member's language; a navigator's
  // download of someone else's packet uses the navigator's language.
  const locale = memberId === viewer.id ? member.preferredLanguage : (await getI18n()).locale;
  const t = createTranslator(getMessages(locale));
  const { start, end } = monthRange(month);
  const [{ deadline }, entries, exemptions] = await Promise.all([
    syncDeadline(member.id, month),
    prisma.hourEntry.findMany({
      where: { userId: member.id, date: { gte: start, lte: end } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.exemption.findMany({ where: { userId: member.id }, orderBy: { createdAt: "asc" } }),
  ]);

  const bytes = await buildPacket({
    t,
    intl: intlLocale(locale),
    month,
    name: member.name,
    email: member.email,
    stateName: member.state ? t(`states.${member.state}` as MessageKey) : null,
    target: deadline.requiredHours,
    statusLabel: t(`status.${deadline.status}`),
    entries,
    exemptions,
    incomePath: member.incomePath,
    preparedOn: dayToDate(todayISO()),
  });

  const own = memberId === viewer.id;
  await audit({
    actorId: viewer.id,
    action: "download_packet",
    memberId: member.id,
    organizationId: own
      ? ((await prisma.membership.findUnique({ where: { userId: member.id } }))?.organizationId ?? null)
      : viewer.membership?.organizationId,
    detail: month,
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${packetFileName(month)}"`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
    },
  });
}
