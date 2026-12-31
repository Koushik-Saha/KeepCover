import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { limit } from "@/lib/rate-limit";
import { notCrossSite } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Everything KeepCover stores about the signed-in user, as JSON. */
export async function GET(req: Request) {
  if (!notCrossSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!limit("export", user.id)) return NextResponse.json({ error: "too many requests" }, { status: 429 });

  const data = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      email: true,
      name: true,
      phone: true,
      state: true,
      usualWeeklyHours: true,
      monthlyTarget: true,
      incomePath: true,
      renewalMonth: true,
      onboardedAt: true,
      preferredLanguage: true,
      role: true,
      remindersEnabled: true,
      smsRemindersEnabled: true,
      createdAt: true,
      membership: { select: { createdAt: true, organization: { select: { name: true, type: true } } } },
      hourEntries: {
        select: { date: true, hours: true, category: true, note: true, proofFileUrl: true, createdAt: true },
        orderBy: { date: "asc" },
      },
      exemptions: { select: { type: true, status: true, note: true, documentUrl: true, sentToStateAt: true, createdAt: true } },
      deadlines: { select: { month: true, requiredHours: true, dueDate: true, status: true, submittedAt: true } },
      reminders: { select: { channel: true, type: true, recipient: true, status: true, month: true, subject: true, body: true, sentAt: true } },
      helpers: { select: { name: true, email: true, language: true, memberLabel: true, consentGivenAt: true, revokedAt: true, helperOptedOutAt: true } },
      inbound: { select: { channel: true, outcome: true, entriesCreated: true, receivedAt: true } },
      consents: {
        select: {
          navigatorAccessGranted: true,
          grantedAt: true,
          revokedAt: true,
          organization: { select: { name: true } },
        },
      },
    },
  });

  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="keepcover-my-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
