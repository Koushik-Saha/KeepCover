import { test } from "node:test";
import assert from "node:assert/strict";
import { computePace } from "../src/lib/pace";
import { daysUntil, riskOf } from "../src/lib/risk";

const DEC = "2026-12"; // 31 days

test("first 7 days of a month: nobody is behind yet", () => {
  for (const day of ["01", "04", "07"]) {
    const p = computePace({ hours: 0, required: 80, month: DEC, today: `2026-12-${day}` });
    assert.equal(p.status, "on_track", day);
  }
});

test("after the grace week, behind means below a steady pace", () => {
  // Day 19: expected = 80 * (19-7)/(31-7) = 40
  assert.equal(computePace({ hours: 39.75, required: 80, month: DEC, today: "2026-12-19" }).status, "at_risk");
  assert.equal(computePace({ hours: 40, required: 80, month: DEC, today: "2026-12-19" }).status, "on_track");
});

test("last day: anything short is behind", () => {
  assert.equal(computePace({ hours: 79.75, required: 80, month: DEC, today: "2026-12-31" }).status, "at_risk");
});

test("goal met is always on track with nothing left", () => {
  assert.deepEqual(computePace({ hours: 85, required: 80, month: DEC, today: "2026-12-10" }), { status: "on_track", remaining: 0, daysLeft: 0, perWeek: 0 });
});

test("remaining, days left (including today) and hours per week", () => {
  const p = computePace({ hours: 30, required: 80, month: DEC, today: "2026-12-18" });
  assert.equal(p.remaining, 50);
  assert.equal(p.daysLeft, 14);
  assert.equal(p.perWeek, 25); // 50 / (14/7) = 25
});

test("per-week need rounds up to the half hour", () => {
  const p = computePace({ hours: 0, required: 80, month: DEC, today: "2026-12-03" });
  // 80 / (29/7) = 19.31 → 19.5
  assert.equal(p.perWeek, 19.5);
});

test("past months: short = behind; future months: on track", () => {
  assert.equal(computePace({ hours: 60, required: 80, month: "2026-11", today: "2026-12-05" }).status, "at_risk");
  assert.equal(computePace({ hours: 0, required: 80, month: "2027-01", today: "2026-12-05" }).status, "on_track");
});

test("custom state targets are respected", () => {
  assert.equal(computePace({ hours: 30, required: 30, month: DEC, today: "2026-12-20" }).remaining, 0);
});

test("risk: red only in the last week while short; submitted is green", () => {
  const base = { target: 80, month: DEC, dueDay: "2026-12-31" };
  assert.equal(riskOf({ ...base, total: 70, today: "2026-12-26", submitted: false }).risk, "red");
  assert.equal(riskOf({ ...base, total: 20, today: "2026-12-20", submitted: false }).risk, "yellow");
  assert.equal(riskOf({ ...base, total: 60, today: "2026-12-20", submitted: false }).risk, "green");
  assert.equal(riskOf({ ...base, total: 10, today: "2026-12-30", submitted: true }).risk, "green");
  assert.equal(riskOf({ ...base, total: 80, today: "2026-12-30", submitted: false }).done, true);
});

test("days until the due date", () => {
  assert.equal(daysUntil("2026-12-24", "2026-12-31"), 7);
  assert.equal(daysUntil("2026-12-31", "2026-12-31"), 0);
});
