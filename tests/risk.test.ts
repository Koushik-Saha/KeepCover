import { test } from "node:test";
import assert from "node:assert/strict";
import { riskOf } from "../src/lib/risk";

const base = { target: 80, month: "2026-12", dueDay: "2026-12-31", submitted: false };

test("red: under 7 days to the deadline and short", () => {
  assert.equal(riskOf({ ...base, total: 79, today: "2026-12-25" }).risk, "red"); // 6 days
  assert.equal(riskOf({ ...base, total: 10, today: "2026-12-31" }).risk, "red");
});
test("exactly 7 days left uses pace, not red", () => {
  assert.equal(riskOf({ ...base, total: 75, today: "2026-12-24" }).risk, "green");
  assert.equal(riskOf({ ...base, total: 20, today: "2026-12-24" }).risk, "yellow");
});
test("yellow: behind pace with time left; green in the grace week", () => {
  assert.equal(riskOf({ ...base, total: 5, today: "2026-12-15" }).risk, "yellow");
  assert.equal(riskOf({ ...base, total: 0, today: "2026-12-05" }).risk, "green");
  assert.equal(riskOf({ ...base, total: 40, today: "2026-12-15" }).risk, "green");
});
test("green: goal met or submitted, even at the deadline", () => {
  assert.deepEqual(riskOf({ ...base, total: 85, today: "2026-12-30" }).risk, "green");
  assert.equal(riskOf({ ...base, total: 10, today: "2026-12-30", submitted: true }).risk, "green");
});

import { csvCell, toCsv } from "../src/lib/csv";
test("csv escapes quotes/commas and neutralizes formulas", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-5"), "-5");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.ok(toCsv([["José", 1]]).startsWith("﻿José,1\r\n"));
});
