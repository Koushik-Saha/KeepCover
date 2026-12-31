import { test } from "node:test";
import assert from "node:assert/strict";
import { check, formObject, parseForm, schemas } from "../src/lib/schemas";
import { FILE_URL_TTL_SECONDS, fileUrl, parseKey, verifyFileUrl } from "../src/lib/storage";
import { ipFrom, LIMITS, rateLimit } from "../src/lib/rate-limit";

// Read lazily by the code under test.
process.env.NEXTAUTH_SECRET ??= "test-secret-test-secret-test-secret";

const fd = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
  return f;
};

// ---------- zod schemas ----------
test("settings: phone normalized, bad phone rejected, weekly hours range", () => {
  const ok = parseForm(schemas.settings, fd({ phone: "(512) 555-0100", language: "es", name: "  Ana  ", state: "TX", weeklyHours: "7,5" }));
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(ok.data, { phone: "5125550100", language: "es", name: "Ana", state: "TX", weeklyHours: 7.5, incomePath: false, renewalMonth: null });
  const badPhone = parseForm(schemas.settings, fd({ phone: "123" }));
  assert.deepEqual(badPhone.ok ? null : badPhone.field, "phone");
  const badWeekly = parseForm(schemas.settings, fd({ weeklyHours: "500" }));
  assert.deepEqual(badWeekly.ok ? null : badWeekly.field, "weeklyHours");
  const badState = parseForm(schemas.settings, fd({ state: "ZZ" }));
  assert.equal(badState.ok, false);
});

test("onboarding: state required, exemptions filtered to known types", () => {
  const r = parseForm(schemas.onboarding, fd({ state: "OH", weeklyHours: "20", exemptions: ["student", "hacker", "caregiving"] }), ["exemptions"]);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.data.exemptions, ["student", "caregiving"]);
  const noState = parseForm(schemas.onboarding, fd({ weeklyHours: "20" }), ["exemptions"]);
  assert.equal(noState.ok ? null : noState.field, "state");
  const noHours = parseForm(schemas.onboarding, fd({ state: "OH" }), ["exemptions"]);
  assert.equal(noHours.ok ? null : noHours.field, "weeklyHours");
});

test("ids must look like database ids", () => {
  assert.ok(check(schemas.idOnly, { id: "clx1y2z3a0000abcd1234efgh" }).ok);
  assert.ok(check(schemas.idOnly, { id: "demo_org_riverside" }).ok);
  for (const bad of ["", "x", "'; drop table", "../../etc", "A".repeat(50)]) assert.equal(check(schemas.idOnly, { id: bad }).ok, false, bad);
});

test("helper: consent box and email are required", () => {
  const base = { helperName: "Rosa", helperEmail: "rosa@example.org", memberLabel: "Ana", helperConsent: "on" };
  assert.ok(parseForm(schemas.addHelper, fd(base)).ok);
  const r1 = parseForm(schemas.addHelper, fd({ ...base, helperConsent: "" }));
  assert.equal(r1.ok ? null : r1.field, "helperConsent");
  const r2 = parseForm(schemas.addHelper, fd({ ...base, helperEmail: "nope" }));
  assert.equal(r2.ok ? null : r2.field, "helperEmail");
});

test("delete account needs the exact confirm value", () => {
  assert.ok(parseForm(schemas.deleteAccount, fd({ confirm: "DELETE" })).ok);
  assert.equal(parseForm(schemas.deleteAccount, fd({ confirm: "delete" })).ok, false);
  assert.equal(parseForm(schemas.deleteAccount, fd({})).ok, false);
});

test("entry boundary: lengths and clientId format", () => {
  assert.ok(parseForm(schemas.entry, fd({ date: "2026-12-01", hours: "2", category: "work", clientId: "abc_DEF-12345" })).ok);
  assert.equal(parseForm(schemas.entry, fd({ date: "2026-12-01", hours: "2", category: "work", clientId: "bad id!" })).ok, false);
  assert.equal(parseForm(schemas.entry, fd({ date: "2026-12-01".repeat(5), hours: "2", category: "work" })).ok, false);
  assert.equal(parseForm(schemas.entry, fd({ date: "2026-12-01", hours: "2", category: "work", note: "x".repeat(401) })).ok, false);
});

test("API queries: packet month/member, export type, cron, stop token", () => {
  assert.ok(check(schemas.packetQuery, { month: "2026-12" }).ok);
  assert.equal(check(schemas.packetQuery, { member: "../x" }).ok, false);
  assert.equal(check(schemas.exportQuery, { type: "everything" }).ok, false);
  assert.deepEqual((check(schemas.exportQuery, {}) as { data: unknown }).data, { type: "summary" });
  assert.ok(check(schemas.cronQuery, { dryRun: "1", now: "2026-12-24T15:00:00Z" }).ok);
  assert.equal(check(schemas.cronQuery, { now: "yesterday" }).ok, false);
  assert.equal(check(schemas.stopQuery, { k: "<script>" }).ok, false);
});

test("inbound email payload shape", () => {
  assert.ok(check(schemas.inboundEmail, { from: "a@b.co", to: "log+t@x.co", messageId: "<1@x>", text: "8 work" }).ok);
  assert.equal(check(schemas.inboundEmail, { from: "a@b.co", to: "x", messageId: "1", text: 8 }).ok, false);
  assert.equal(check(schemas.inboundEmail, { from: "a@b.co", to: "x", messageId: "1", text: "x".repeat(70000) }).ok, false);
});

test("formObject ignores Next.js action fields and keeps arrays", () => {
  const o = formObject(fd({ $ACTION_ID_abc: "", a: ["1", "2"], b: "x" }), ["a", "c"]);
  assert.deepEqual(o, { a: ["1", "2"], b: "x", c: [] });
});

// ---------- signed file URLs ----------
const KEY = "clx1y2z3a0000abcd1234efgh/0b0e8f6e-7f0c-4e8e-9a6b-1a2b3c4d5e6f.jpg";

test("signed file URL works for its viewer only, until it expires", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const url = new URL(fileUrl(KEY, "viewerA", now), "http://x");
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  assert.equal(url.pathname, `/api/files/${KEY}`);
  assert.equal(verifyFileUrl(KEY, "viewerA", exp, sig, now), "ok");
  assert.equal(verifyFileUrl(KEY, "viewerB", exp, sig, now), "bad", "other viewer");
  assert.equal(verifyFileUrl(KEY.replace(".jpg", ".png"), "viewerA", exp, sig, now), "bad", "other file");
  assert.equal(verifyFileUrl(KEY, "viewerA", String(Number(exp) + 3600), sig, now), "bad", "extended expiry");
  assert.equal(verifyFileUrl(KEY, "viewerA", exp, null, now), "bad", "no signature");
  assert.equal(verifyFileUrl(KEY, "viewerA", exp, sig, now + (FILE_URL_TTL_SECONDS + 1) * 1000), "expired");
});

test("file keys: only owner-id/uuid.ext with allowed types", () => {
  assert.deepEqual(parseKey(KEY), { ownerId: "clx1y2z3a0000abcd1234efgh", contentType: "image/jpeg" });
  for (const bad of ["../../etc/passwd", "user/abc.jpg", `${KEY}.exe`, KEY.replace(".jpg", ".svg"), KEY.replace(".jpg", ".html")]) {
    assert.equal(parseKey(bad), null, bad);
  }
});

// ---------- rate limiting ----------
test("rate limit allows N then blocks, per key", () => {
  const key = `t:${Math.random()}`;
  for (let i = 0; i < 3; i++) assert.equal(rateLimit(key, 3, 60_000), true);
  assert.equal(rateLimit(key, 3, 60_000), false);
  assert.equal(rateLimit(`${key}:other`, 3, 60_000), true);
});

test("client IP is the proxy-added (last) forwarded address", () => {
  assert.equal(ipFrom(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" })), "203.0.113.9");
  assert.equal(ipFrom(new Headers({ "x-real-ip": "198.51.100.2" })), "198.51.100.2");
  assert.equal(ipFrom(new Headers()), "local");
});

test("sign-in limits stay strict", () => {
  assert.ok(LIMITS.magicLinkEmail.limit <= 3);
  assert.ok(LIMITS.pilotIp.limit <= 5);
});

test("file fields are optional and empty files count as none", () => {
  const none = parseForm(schemas.exemptionAdd, fd({ type: "student" }));
  assert.ok(none.ok && none.data.document === null);
  const f = new FormData();
  f.append("type", "student");
  f.append("document", new File([], "empty.jpg"));
  const empty = parseForm(schemas.exemptionAdd, f);
  assert.ok(empty.ok && empty.data.document === null);
  const g = new FormData();
  g.append("type", "student");
  g.append("document", new File([new Uint8Array([0xff, 0xd8, 0xff])], "a.jpg"));
  const real = parseForm(schemas.exemptionAdd, g);
  assert.ok(real.ok && real.data.document instanceof File);
});

// ---------- error log scrubbing ----------
import { fingerprint, scrub } from "../src/lib/error-scrub";

test("error messages are scrubbed of personal data", () => {
  const s = scrub("Failed for maria.demo@example.com (512) 555-0100 user clx1y2z3a0000abcd1234efgh at /api/x?token=abc123&k=zzz ref 123456789");
  assert.doesNotMatch(s, /maria|555-0100|clx1y2z3|abc123|zzz|123456789/);
  for (const tag of ["[email]", "[phone]", "[id]", "token=[x]", "[n]"]) assert.ok(s.includes(tag), `${tag} in ${s}`);
  assert.ok(scrub("x".repeat(900)).length <= 500);
});

test("same error shape groups together", () => {
  assert.equal(fingerprint("server", "GET /x", "timeout after 30s"), fingerprint("server", "GET /x", "timeout after 45s"));
  assert.notEqual(fingerprint("server", "GET /x", "timeout"), fingerprint("server", "GET /y", "timeout"));
});
