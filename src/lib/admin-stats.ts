import "server-only";
import { prisma } from "@/lib/db";
import { monthRange, type MonthKey } from "@/lib/dates";

const DAY = 24 * 60 * 60 * 1000;

/** Counts for the admin overview. No member details, only totals. */
export async function adminOverview(now: Date, month: MonthKey) {
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d30 = new Date(now.getTime() - 30 * DAY);
  const d1 = new Date(now.getTime() - DAY);
  const { start, end } = monthRange(month);

  const [
    members,
    onboarded,
    newMembers7,
    remindersOff,
    activeGroups,
    sharing,
    orgs,
    navigators,
    pilots,
    reminders7,
    reminders30,
    entriesMonth,
    packets30,
    errorGroups24,
    errorTotal,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "member" } }),
    prisma.user.count({ where: { role: "member", onboardedAt: { not: null } } }),
    prisma.user.count({ where: { role: "member", createdAt: { gte: d7 } } }),
    prisma.user.count({ where: { role: "member", remindersEnabled: false } }),
    prisma.hourEntry.groupBy({ by: ["userId"], where: { createdAt: { gte: d30 } } }),
    prisma.consentRecord.count({ where: { navigatorAccessGranted: true, revokedAt: null } }),
    prisma.organization.count(),
    prisma.user.count({ where: { role: "navigator" } }),
    prisma.pilotRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.reminderLog.groupBy({ by: ["channel", "status"], where: { sentAt: { gte: d7 } }, _count: { _all: true } }),
    prisma.reminderLog.groupBy({ by: ["channel", "status"], where: { sentAt: { gte: d30 } }, _count: { _all: true } }),
    prisma.hourEntry.aggregate({ where: { date: { gte: start, lte: end } }, _count: { _all: true }, _sum: { hours: true } }),
    prisma.auditLog.count({ where: { action: "download_packet", createdAt: { gte: d30 } } }),
    prisma.errorLog.count({ where: { lastSeenAt: { gte: d1 } } }),
    prisma.errorLog.count(),
  ]);

  const pilotBy = Object.fromEntries(pilots.map((p) => [p.status, p._count._all])) as Record<string, number>;
  const sum = (rows: { channel: string; status: string; _count: { _all: number } }[], f: (r: { channel: string; status: string }) => boolean) =>
    rows.filter(f).reduce((s, r) => s + r._count._all, 0);
  const reminderSummary = (rows: typeof reminders7) => ({
    total: sum(rows, () => true),
    email: sum(rows, (r) => r.channel === "email"),
    text: sum(rows, (r) => r.channel !== "email"),
    failed: sum(rows, (r) => r.status === "failed"),
  });

  return {
    members,
    onboarded,
    newMembers7,
    active30: activeGroups.length,
    remindersOff,
    sharing,
    orgs,
    navigators,
    pilots: { total: pilots.reduce((s, p) => s + p._count._all, 0), new: pilotBy.new ?? 0, approved: pilotBy.approved ?? 0 },
    reminders7: reminderSummary(reminders7),
    reminders30: reminderSummary(reminders30),
    entriesMonth: entriesMonth._count._all,
    hoursMonth: Math.round((entriesMonth._sum.hours ?? 0) * 100) / 100,
    packets30,
    errors24: errorGroups24,
    errorGroups: errorTotal,
  };
}
