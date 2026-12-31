import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePilot, type PilotValues } from "../src/lib/pilot";

const good: PilotValues = {
  orgName: "  Westside   Library ",
  orgType: "library",
  city: "Dayton",
  state: "OH",
  contactName: "Pat Lee",
  contactEmail: "Pat@Library.ORG",
  contactPhone: "(937) 555-0100",
  membersServed: "100-499",
  message: "",
};

test("valid request is cleaned up", () => {
  const r = validatePilot(good);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.data.orgName, "Westside Library");
    assert.equal(r.data.contactEmail, "pat@library.org");
    assert.equal(r.data.contactPhone, "9375550100");
    assert.equal(r.data.message, null);
  }
});

test("each bad field is reported", () => {
  const r = validatePilot({ ...good, orgName: "", orgType: "bank", state: "ZZ", contactEmail: "nope", contactPhone: "123", membersServed: "lots", message: "x".repeat(1001) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["contactEmail", "contactPhone", "membersServed", "message", "orgName", "orgType", "state"]);
});

test("phone is optional", () => {
  assert.ok(validatePilot({ ...good, contactPhone: "" }).ok);
});
