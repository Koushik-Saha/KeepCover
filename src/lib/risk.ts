// Navigator risk colors. Pure, so it is unit-tested.
//   red    deadline in under 7 days and still short
//   yellow behind the expected pace (more than a week left)
//   green  on track, goal reached, or month marked submitted
import { computePace } from "./pace";

export type Risk = "red" | "yellow" | "green";
export const RISK_ORDER: Record<Risk, number> = { red: 0, yellow: 1, green: 2 };

export function daysUntil(today: string, dueDay: string): number {
  return Math.round((Date.parse(`${dueDay}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function riskOf(i: { total: number; target: number; month: string; today: string; dueDay: string; submitted: boolean }): {
  risk: Risk;
  remaining: number;
  daysLeft: number;
  done: boolean;
} {
  const remaining = Math.max(0, i.target - i.total);
  const daysLeft = daysUntil(i.today, i.dueDay);
  const done = i.submitted || remaining === 0;
  if (done) return { risk: "green", remaining, daysLeft, done };
  if (daysLeft < 7) return { risk: "red", remaining, daysLeft, done };
  const pace = computePace({ hours: i.total, required: i.target, month: i.month, today: i.today });
  return { risk: pace.status === "at_risk" ? "yellow" : "green", remaining, daysLeft, done };
}
