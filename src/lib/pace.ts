// Pure pace logic (no database), shared by the app and the seed script.
import type { DeadlineStatus } from "@prisma/client";
import { daysInMonth, todayISO, type MonthKey } from "./dates";

export const DEFAULT_REQUIRED_HOURS = 80;
/** Days at the start of a month before anyone is flagged as behind. */
const GRACE_DAYS = 7;

export type Pace = {
  status: Exclude<DeadlineStatus, "submitted">;
  remaining: number;
  daysLeft: number;
  /** Hours per week needed from today to finish on time (0 when done). */
  perWeek: number;
};

/**
 * Plain pace check. "Behind" means fewer hours than a steady pace would have
 * by today, after a one-week grace period. Past months are behind if short.
 */
export function computePace(opts: {
  hours: number;
  required: number;
  month: MonthKey;
  today?: string;
}): Pace {
  const today = opts.today ?? todayISO();
  const thisMonth = today.slice(0, 7);
  const dim = daysInMonth(opts.month);
  const remaining = Math.max(0, opts.required - opts.hours);

  if (remaining === 0) return { status: "on_track", remaining: 0, daysLeft: 0, perWeek: 0 };
  if (opts.month < thisMonth) return { status: "at_risk", remaining, daysLeft: 0, perWeek: 0 };
  if (opts.month > thisMonth) {
    return { status: "on_track", remaining, daysLeft: dim, perWeek: roundUpHalf(remaining / (dim / 7)) };
  }

  const day = Number(today.slice(8, 10));
  const daysLeft = dim - day + 1; // including today
  const expected = day <= GRACE_DAYS ? 0 : (opts.required * (day - GRACE_DAYS)) / (dim - GRACE_DAYS);
  const perWeek = roundUpHalf(remaining / Math.max(daysLeft / 7, 1));
  return { status: opts.hours < expected ? "at_risk" : "on_track", remaining, daysLeft, perWeek };
}

function roundUpHalf(n: number): number {
  return Math.ceil(n * 2) / 2;
}
