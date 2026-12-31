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

/**
 * How the hours rule is being enforced in each state (research brief,
 * Dec 2026). Rules change and states announce their own dates, so the copy
 * shown to members always says to confirm with their state — never present
 * this as a guarantee.
 * - enforcing: denials for not meeting the rule start Jan 1, 2027.
 * - californiaGrace: California specifically — no denials through Jun 30, 2027.
 * - notRequired: these states may not require the hours at all.
 * - moreTime: every other state — generic "your state has more time" wording;
 *   we do not claim a specific date we have not verified for that state.
 */
export type StateEnforcement = "enforcing" | "californiaGrace" | "notRequired" | "moreTime";

export const ENFORCING_STATES: readonly StateCode[] = ["AR", "ID", "IN", "IA", "MO", "MT", "NE", "ND", "OK", "SD", "TN", "UT"];
export const NOT_REQUIRED_STATES: readonly StateCode[] = ["AL", "FL", "KS", "MS", "SC", "TX", "WY"];

export function stateEnforcement(state: StateCode | string | null | undefined): StateEnforcement {
  if (state === "CA") return "californiaGrace";
  if (state && (ENFORCING_STATES as readonly string[]).includes(state)) return "enforcing";
  if (state && (NOT_REQUIRED_STATES as readonly string[]).includes(state)) return "notRequired";
  return "moreTime";
}

/** Locale key for the member-facing message about a state's enforcement. */
export function stateEnforcementKey(state: StateCode | string | null | undefined) {
  return `stateRules.${stateEnforcement(state)}` as const;
}

/** Earning at least this much a month from work can meet the rule on its own. */
export const INCOME_PATH_MONTHLY = 580;
