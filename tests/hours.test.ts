import { test } from "node:test";
import assert from "node:assert/strict";
import { exceedsDay, hoursByCategory, hoursRemaining, totalHours, totalsFromGroups } from "../src/lib/hours";
import { parseHours, validateEntry } from "../src/lib/entry-validation";
import { latestEntryDay } from "../src/lib/dates";
import { projectMonthly, monthlyTargetFor } from "../src/lib/state-rules";

const e = (hours: number, category: "work" | "volunteering" | "education" | "caregiving" | "other" = "work") => ({ hours, category });

test("total hours sums entries without float noise", () => {
  assert.equal(totalHours([]), 0);
  assert.equal(totalHours([e(0.1), e(0.2)]), 0.3);
  assert.equal(totalHours([e(8), e(4.5), e(0.25), e(0.25)]), 13);
});

test("hours by category keeps display order and drops empty types", () => {
  const r = hoursByCategory([e(3, "volunteering"), e(5), e(2, "volunteering"), e(1.5, "other")]);
  assert.deepEqual(r, [
    { category: "work", hours: 5 },
    { category: "volunteering", hours: 5 },
    { category: "other", hours: 1.5 },
  ]);
});

test("totals from a database groupBy", () => {
  const r = totalsFromGroups([
    { category: "work", _sum: { hours: 40.5 } },
    { category: "education", _sum: { hours: null } },
    { category: "caregiving", _sum: { hours: 10 } },
  ]);
  assert.equal(r.total, 50.5);
  assert.deepEqual(r.byCategory, { work: 40.5, education: 0, caregiving: 10 });
});

test("hours remaining never goes below zero", () => {
  assert.equal(hoursRemaining(30, 80), 50);
  assert.equal(hoursRemaining(92, 80), 0);
  assert.equal(hoursRemaining(79.75, 80), 0.25);
});

test("24 hours per day cap", () => {
  assert.equal(exceedsDay(20, 4), false);
  assert.equal(exceedsDay(20, 4.25), true);
  assert.equal(exceedsDay(23.75, 0.25), false);
});

test("entry rules: hours range, quarter steps, dates, categories", () => {
  const today = "2026-12-15";
  const ok = { date: "2026-12-14", hours: 2.5, category: "work", note: "" };
  assert.deepEqual(validateEntry(ok, today), {});
  assert.equal(validateEntry({ ...ok, hours: 0 }, today).hours, "hours");
  assert.equal(validateEntry({ ...ok, hours: 25 }, today).hours, "hours");
  assert.equal(validateEntry({ ...ok, hours: 2.3 }, today).hours, "hoursStep");
  assert.equal(validateEntry({ ...ok, date: "2026-12-16" }, today).date, "future");
  assert.equal(validateEntry({ ...ok, date: "2025-12-01" }, today).date, "tooOld");
  assert.equal(validateEntry({ ...ok, date: "2026-02-30" }, today).date, "date");
  assert.equal(validateEntry({ ...ok, category: "napping" }, today).category, "category");
  assert.equal(validateEntry({ ...ok, note: "x".repeat(281) }, today).note, "note");
});

test("hours typed with a comma (Spanish keyboards) parse", () => {
  assert.equal(parseHours("2,5"), 2.5);
  assert.equal(parseHours(" 8 "), 8);
  assert.ok(Number.isNaN(parseHours("ocho")));
});

test("monthly projection from usual weekly hours", () => {
  assert.equal(monthlyTargetFor("TX"), 80);
  const p = projectMonthly(20, 80);
  assert.ok(p.monthly > 80 && p.monthly < 90, JSON.stringify(p));
});

test("entry dates: phone time zones ahead of the server get one day of slack", () => {
  const e = { hours: 2, category: "work", note: "" };
  assert.equal(validateEntry({ ...e, date: "2027-01-01" }, "2026-12-31").date, "future");
  assert.equal(validateEntry({ ...e, date: "2027-01-01" }, "2026-12-31", "2027-01-01").date, undefined);
  assert.equal(validateEntry({ ...e, date: "2027-01-02" }, "2026-12-31", "2027-01-01").date, "future");
  // 11pm Dec 31 in New York is already Jan 1 in UTC; latest is Jan 1 (NY today + 1).
  assert.equal(latestEntryDay(new Date("2027-01-01T04:00:00Z")), "2027-01-01");
});
