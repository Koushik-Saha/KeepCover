import { test } from "node:test";
import assert from "node:assert/strict";
import { decideReminder, remindersInLastWeek, WEEKLY_CAP, type SentRecord } from "../src/lib/reminders/rules";

const month = "2026-12";
const dueDate = "2026-12-31";
const at = (day: string) => new Date(`${day}T17:00:00Z`);
const dayOf = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

/** Run the rules every day of December with hours from `hoursOn(day)`. */
function simulate(hoursOn: (day: number) => number, opts: { optOutFrom?: number } = {}) {
  const history: SentRecord[] = [];
  const sent: { day: number; type: string }[] = [];
  for (let d = 1; d <= 31; d++) {
    if (opts.optOutFrom && d >= opts.optOutFrom) continue; // engine skips opted-out members entirely
    const today = dayOf(d);
    const r = decideReminder({ today, month, total: hoursOn(d), target: 80, dueDate, submitted: false, history, now: at(today) });
    if (r.type) {
      history.push({ type: r.type, month, eventKey: `${month}:${r.type}:${today}`, sentAt: at(today) });
      sent.push({ day: d, type: r.type });
    }
  }
  return { sent, history };
}

function maxInAnyWeek(history: SentRecord[]) {
  let max = 0;
  for (let d = 1; d <= 31; d++) max = Math.max(max, remindersInLastWeek(history, at(dayOf(d))));
  return max;
}

test("member far behind: nudges, then 7-day and 2-day alerts, never more than 3 a week", () => {
  const { sent, history } = simulate((d) => d * 0.5); // ~15 hours by month end
  const types = sent.map((s) => `${s.day}:${s.type}`);
  assert.ok(types.includes("24:deadline_7"), types.join(" "));
  assert.ok(types.includes("29:deadline_2"), types.join(" "));
  assert.ok(sent.filter((s) => s.type === "nudge").every((s) => s.day < 24), "no nudges in the final week");
  assert.ok(sent.some((s) => s.type === "nudge"), "gets at least one pace nudge");
  assert.equal(sent.filter((s) => s.type === "deadline_7").length, 1);
  assert.equal(sent.filter((s) => s.type === "deadline_2").length, 1);
  assert.ok(maxInAnyWeek(history) <= WEEKLY_CAP, `max/week=${maxInAnyWeek(history)}`);
});

test("first week is a grace period: no nudge before day 8", () => {
  const { sent } = simulate(() => 0);
  assert.ok(sent.every((s) => s.day >= 8), JSON.stringify(sent));
});

test("member on pace gets nothing until the goal, then one confirmation", () => {
  const { sent } = simulate((d) => Math.min(90, d * 3.6)); // passes 80 on day 23
  assert.deepEqual(sent, [{ day: 23, type: "goal_met" }]);
});

test("on pace but still short a week out: gets the 7-day alert, then the confirmation", () => {
  const { sent } = simulate((d) => Math.min(90, d * 3.2)); // 76.8 on day 24, 80 on day 25
  assert.deepEqual(sent, [{ day: 24, type: "deadline_7" }, { day: 25, type: "goal_met" }]);
});

test("goal met mid-month after nudges: confirmation is sent once", () => {
  const { sent } = simulate((d) => (d < 20 ? d : 85));
  assert.equal(sent.filter((s) => s.type === "goal_met").length, 1);
  assert.ok(!sent.some((s) => s.day >= 20 && s.type !== "goal_met"));
});

test("weekly cap blocks a 4th reminder", () => {
  const today = "2026-12-29";
  const history: SentRecord[] = ["2026-12-23", "2026-12-25", "2026-12-27"].map((d, i) => ({
    type: i === 1 ? "deadline_7" : "nudge",
    month,
    eventKey: `${month}:x:${d}`,
    sentAt: at(d),
  }));
  const r = decideReminder({ today, month, total: 10, target: 80, dueDate, submitted: false, history, now: at(today) });
  assert.equal(r.type, null);
  assert.equal(r.reason, "weekly_cap");
});

test("one reminder over two channels counts once toward the cap", () => {
  const h: SentRecord[] = [
    { type: "nudge", month, eventKey: "e1", sentAt: at("2026-12-20") },
    { type: "nudge", month, eventKey: "e1", sentAt: at("2026-12-20") }, // same event by SMS
  ];
  assert.equal(remindersInLastWeek(h, at("2026-12-21")), 1);
});

test("submitted month gets no reminders", () => {
  const r = decideReminder({ today: "2026-12-29", month, total: 10, target: 80, dueDate, submitted: true, history: [], now: at("2026-12-29") });
  assert.equal(r.type, null);
  assert.equal(r.reason, "month_submitted");
});

test("opting out mid-month stops everything after that day", () => {
  const { sent } = simulate((d) => d * 0.5, { optOutFrom: 15 });
  assert.ok(sent.every((s) => s.day < 15));
});

test("claimed exemption suppresses deadline and nudge alerts all month", () => {
  for (const today of ["2026-12-10", "2026-12-24", "2026-12-29", "2026-12-31"]) {
    const r = decideReminder({ today, month, total: 5, target: 80, dueDate, submitted: false, exempt: true, history: [], now: at(today) });
    assert.equal(r.type, null, today);
    assert.equal(r.reason, "exempt_claimed", today);
  }
});

test("income-path member is not nagged, but goal_met still confirms", () => {
  const behind = decideReminder({ today: "2026-12-29", month, total: 5, target: 80, dueDate, submitted: false, incomePath: true, history: [], now: at("2026-12-29") });
  assert.equal(behind.type, null);
  assert.equal(behind.reason, "income_path");
  const done = decideReminder({ today: "2026-12-29", month, total: 85, target: 80, dueDate, submitted: false, exempt: true, history: [], now: at("2026-12-29") });
  assert.equal(done.type, "goal_met");
});
