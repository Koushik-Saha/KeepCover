import "server-only";
import type { DeadlineStatus, HourCategory } from "@prisma/client";
import { prisma } from "@/lib/db";
import { currentMonth, lastDayOfMonth, monthRange, type MonthKey } from "@/lib/dates";
import { DEFAULT_REQUIRED_HOURS, computePace } from "@/lib/pace";

export { DEFAULT_REQUIRED_HOURS, computePace, type Pace } from "@/lib/pace";

export async function monthTotals(userId: string, month: MonthKey) {
  const { start, end } = monthRange(month);
  const groups = await prisma.hourEntry.groupBy({
    by: ["category"],
    where: { userId, date: { gte: start, lte: end } },
    _sum: { hours: true },
  });
  const byCategory = Object.fromEntries(groups.map((g) => [g.category, g._sum.hours ?? 0])) as Partial<
    Record<HourCategory, number>
  >;
  const total = groups.reduce((sum, g) => sum + (g._sum.hours ?? 0), 0);
  return { total, byCategory };
}

/**
 * Create or refresh the Deadline row for a month and return it with the
 * current total and pace. A month the member marked "submitted" stays so.
 */
export async function syncDeadline(userId: string, month: MonthKey = currentMonth()) {
  const [{ total, byCategory }, existing] = await Promise.all([
    monthTotals(userId, month),
    prisma.deadline.findUnique({ where: { userId_month: { userId, month } } }),
  ]);
  const required =
    existing?.requiredHours ??
    (await prisma.user.findUnique({ where: { id: userId }, select: { monthlyTarget: true } }))?.monthlyTarget ??
    DEFAULT_REQUIRED_HOURS;
  const pace = computePace({ hours: total, required, month });
  const status: DeadlineStatus = existing?.status === "submitted" ? "submitted" : pace.status;

  const deadline =
    existing && existing.status === status
      ? existing
      : await prisma.deadline.upsert({
          where: { userId_month: { userId, month } },
          create: { userId, month, requiredHours: required, dueDate: lastDayOfMonth(month), status },
          update: { status },
        });

  return { deadline, total, byCategory, pace };
}

export async function setSubmitted(userId: string, month: MonthKey, submitted: boolean) {
  await syncDeadline(userId, month);
  if (submitted) {
    await prisma.deadline.update({
      where: { userId_month: { userId, month } },
      data: { status: "submitted", submittedAt: new Date() },
    });
  } else {
    await prisma.deadline.update({
      where: { userId_month: { userId, month } },
      data: { status: "on_track", submittedAt: null },
    });
    await syncDeadline(userId, month);
  }
}
