import { test } from "node:test";
import assert from "node:assert/strict";
import { ENFORCING_STATES, NOT_REQUIRED_STATES, stateEnforcement, stateEnforcementKey } from "../src/lib/state-rules";

test("12 states enforce from Jan 1, 2027", () => {
  assert.equal(ENFORCING_STATES.length, 12);
  for (const s of ["AR", "ID", "IN", "IA", "MO", "MT", "NE", "ND", "OK", "SD", "TN", "UT"]) {
    assert.equal(stateEnforcement(s), "enforcing", s);
  }
});

test("California gets its specific grace message; other states stay generic", () => {
  assert.equal(stateEnforcement("CA"), "californiaGrace");
  assert.equal(stateEnforcement("GA"), "moreTime");
  assert.equal(stateEnforcement("NY"), "moreTime");
  assert.equal(stateEnforcement(null), "moreTime");
  assert.equal(stateEnforcement(undefined), "moreTime");
});

test("not-required states are labelled carefully", () => {
  assert.deepEqual([...NOT_REQUIRED_STATES], ["AL", "FL", "KS", "MS", "SC", "TX", "WY"]);
  for (const s of NOT_REQUIRED_STATES) assert.equal(stateEnforcement(s), "notRequired", s);
  assert.equal(stateEnforcementKey("TX"), "stateRules.notRequired");
  assert.equal(stateEnforcementKey("CA"), "stateRules.californiaGrace");
});
