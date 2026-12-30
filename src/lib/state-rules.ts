// Monthly hour targets by state. The federal work/community-engagement rule
// for Medicaid expansion adults and the SNAP rule for most adults without
// dependents are both 80 hours a month (about 20 a week), so 80 is the default
// everywhere. If a state sets a different number, add it to STATE_OVERRIDES —
// never guess. Members are always told to confirm with their state.
import en from "@/locales/en.json";

export type StateCode = keyof typeof en.states;
export const STATE_CODES = Object.keys(en.states) as StateCode[];

export const DEFAULT_MONTHLY_TARGET = 80;
const STATE_OVERRIDES: Partial<Record<StateCode, number>> = {};

export function isStateCode(value: unknown): value is StateCode {
  return typeof value === "string" && (STATE_CODES as string[]).includes(value);
}

export function monthlyTargetFor(state: StateCode | null | undefined): number {
  return (state && STATE_OVERRIDES[state]) || DEFAULT_MONTHLY_TARGET;
}

/** Average weeks per month (52 / 12). */
export const WEEKS_PER_MONTH = 52 / 12;

/** What a usual week adds up to over a month, and the gap to the target. */
export function projectMonthly(weeklyHours: number, target: number) {
  const monthly = Math.round(weeklyHours * WEEKS_PER_MONTH);
  const short = Math.max(0, target - monthly);
  const perWeekMore = Math.ceil((short / WEEKS_PER_MONTH) * 2) / 2;
  return { monthly, short, perWeekMore };
}
