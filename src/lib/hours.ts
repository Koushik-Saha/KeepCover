// Pure hour math, shared by the dashboard, history, report, PDF packet and
// the database totals. Hours are stored in quarter-hour steps; sums are
// rounded to 2 decimals so floating-point noise (0.1 + 0.2) never shows.
import type { HourCategory } from "@prisma/client";

export const CATEGORY_ORDER: HourCategory[] = ["work", "volunteering", "education", "caregiving", "other"];

export type HoursLike = { hours: number; category: HourCategory };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Total hours of a list of entries. */
export function totalHours(entries: { hours: number }[]): number {
  return round2(entries.reduce((s, e) => s + e.hours, 0));
}

/** Hours per activity type, in display order, leaving out types with no hours. */
export function hoursByCategory(entries: HoursLike[]): { category: HourCategory; hours: number }[] {
  return CATEGORY_ORDER.map((category) => ({ category, hours: totalHours(entries.filter((e) => e.category === category)) })).filter(
    (r) => r.hours > 0,
  );
}

/** Same totals from a database groupBy (`_sum.hours` per category). */
export function totalsFromGroups(groups: { category: HourCategory; _sum: { hours: number | null } }[]) {
  const byCategory = Object.fromEntries(groups.map((g) => [g.category, round2(g._sum.hours ?? 0)])) as Partial<Record<HourCategory, number>>;
  return { total: round2(groups.reduce((s, g) => s + (g._sum.hours ?? 0), 0)), byCategory };
}

/** Hours still needed to reach the target (never below 0). */
export function hoursRemaining(total: number, target: number): number {
  return round2(Math.max(0, target - total));
}

/** Whether one more entry would push a day over 24 hours. */
export function exceedsDay(existingDayTotal: number, adding: number): boolean {
  return round2(existingDayTotal + adding) > 24;
}
