// Which reminder (if any) a member should get today. Pure: no database, no
// clock — everything comes in as arguments so a whole month can be simulated
// in tests.
import { computePace } from "../pace";

export const REMINDER_TYPES = ["nudge", "deadline_7", "deadline_2", "goal_met"] as const;
export type ReminderKind = (typeof REMINDER_TYPES)[number];
/** Alerts a trusted helper may receive a copy of. */
export const AT_RISK_TYPES: readonly ReminderKind[] = ["nudge", "deadline_7", "deadline_2"];

export const WEEKLY_CAP = 3;
/** Minimum days between two "behind pace" nudges. */
export const NUDGE_GAP_DAYS = 4;
const DAY_MS = 86_400_000;

export type SentRecord = { type: string; month: string; eventKey: string | null; sentAt: Date };

export type DecisionInput = {
  today: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  total: number;
  target: number;
  dueDate: string; // YYYY-MM-DD
  submitted: boolean;
  /** Member has a claimed exemption: no deadline/nudge alerts (goal_met still ok). */
  exempt?: boolean;
  /** Member earns $580+/month: meets the rule by income, so no at-risk alerts. */
  incomePath?: boolean;
  /** This member's own successful reminder deliveries (any channel), recent first or not. */
  history: SentRecord[];
  now: Date;
};

export type Decision = {
  type: ReminderKind | null;
  reason: string;
  daysUntilDue: number;
  remaining: number;
  perWeek: number;
  remindersThisWeek: number;
};

export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);
}

/** Distinct reminder events in the 7 days before `now` (helper copies and replies excluded by the caller). */
export function remindersInLastWeek(history: SentRecord[], now: Date): number {
  const since = now.getTime() - 7 * DAY_MS;
  const keys = new Set(
    history
      .filter(
        (h) =>
          (REMINDER_TYPES as readonly string[]).includes(h.type) &&
          h.sentAt.getTime() > since &&
          h.sentAt.getTime() <= now.getTime(),
      )
      .map((h) => h.eventKey ?? `${h.month}:${h.type}:${h.sentAt.toISOString().slice(0, 10)}`),
  );
  return keys.size;
}

export function decideReminder(i: DecisionInput): Decision {
  const pace = computePace({ hours: i.total, required: i.target, month: i.month, today: i.today });
  const daysUntilDue = daysBetween(i.today, i.dueDate);
  const remindersThisWeek = remindersInLastWeek(i.history, i.now);
  const base = { daysUntilDue, remaining: pace.remaining, perWeek: pace.perWeek, remindersThisWeek };
  const sentThisMonth = (type: ReminderKind) => i.history.some((h) => h.type === type && h.month === i.month);

  if (i.submitted) return { ...base, type: null, reason: "month_submitted" };
  // Exempt / income-path members must not be nagged about the deadline.
  if ((i.exempt || i.incomePath) && i.total < i.target) {
    return { ...base, type: null, reason: i.exempt ? "exempt_claimed" : "income_path" };
  }
  if (daysUntilDue < 0) return { ...base, type: null, reason: "past_deadline" };

  let candidate: ReminderKind | null = null;
  let reason = "nothing_due";

  if (i.total >= i.target) {
    if (!sentThisMonth("goal_met")) candidate = "goal_met";
    else reason = "goal_already_confirmed";
  } else if (daysUntilDue <= 2) {
    if (!sentThisMonth("deadline_2")) candidate = "deadline_2";
    else reason = "deadline_2_already_sent";
  } else if (daysUntilDue <= 7) {
    if (!sentThisMonth("deadline_7")) candidate = "deadline_7";
    else reason = "deadline_7_already_sent";
  } else if (pace.status === "at_risk") {
    const lastNudge = Math.max(
      0,
      ...i.history.filter((h) => h.type === "nudge" && h.month === i.month).map((h) => h.sentAt.getTime()),
    );
    if (i.now.getTime() - lastNudge >= NUDGE_GAP_DAYS * DAY_MS - 60 * 60 * 1000) candidate = "nudge";
    else reason = "nudged_recently";
  } else {
    reason = "on_pace";
  }

  if (!candidate) return { ...base, type: null, reason };
  if (remindersThisWeek >= WEEKLY_CAP) return { ...base, type: null, reason: "weekly_cap" };
  return { ...base, type: candidate, reason: "send" };
}
