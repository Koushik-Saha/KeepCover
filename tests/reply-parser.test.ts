import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReply, stripQuoted, type ParseOptions } from "../src/lib/reply-parser";

const en: ParseOptions = { today: "2026-12-29", locale: "en" }; // a Tuesday
const es: ParseOptions = { today: "2026-12-29", locale: "es" };

function entries(text: string, opts: ParseOptions = en) {
  const r = parseReply(text, opts);
  assert.equal(r.kind, "entries", `expected entries for ${JSON.stringify(text)}, got ${JSON.stringify(r)}`);
  return r.kind === "entries" ? r : { entries: [], unreadable: [] };
}

test("basic '8 work'", () => {
  const r = entries("8 work");
  assert.deepEqual(r.entries.map((e) => [e.hours, e.category, e.date]), [[8, "work", "2026-12-29"]]);
});

test("unit words, decimals, comma decimals, Spanish", () => {
  assert.deepEqual(entries("8 hours of work").entries[0].hours, 8);
  assert.deepEqual(entries("8h work").entries[0].hours, 8);
  assert.deepEqual(entries("2.5 volunteering").entries[0], { hours: 2.5, category: "volunteering", date: "2026-12-29", source: "2.5 volunteering" });
  const e = entries("2,5 horas de escuela ayer", es).entries[0];
  assert.deepEqual([e.hours, e.category, e.date], [2.5, "education", "2026-12-28"]);
  assert.equal(entries("4 cuidé a mi mamá", es).entries[0].category, "caregiving");
  assert.equal(entries("6 trabajé", es).entries[0].category, "work");
  assert.equal(entries("3 voluntariado", es).entries[0].category, "volunteering");
});

test("category before number, several entries", () => {
  assert.deepEqual(entries("work 8").entries.map((e) => [e.hours, e.category]), [[8, "work"]]);
  assert.deepEqual(entries("8 work 4 school").entries.map((e) => [e.hours, e.category]), [[8, "work"], [4, "education"]]);
  assert.deepEqual(entries("8 work, 2 school").entries.length, 2);
  assert.deepEqual(entries("8 work\n3 care yesterday").entries.map((e) => e.date), ["2026-12-29", "2026-12-28"]);
  assert.deepEqual(entries("8 work; 2 class").entries.length, 2);
});

test("dates: weekday names, M/D in English, D/M in Spanish, past year rollover", () => {
  assert.equal(entries("4 work monday").entries[0].date, "2026-12-28");
  assert.equal(entries("4 work sunday").entries[0].date, "2026-12-27");
  assert.equal(entries("4 work tuesday").entries[0].date, "2026-12-29");
  assert.equal(entries("4 work lunes", es).entries[0].date, "2026-12-28");
  assert.equal(entries("4 work 12/5").entries[0].date, "2026-12-05");
  assert.equal(entries("4 trabajo 5/12", es).entries[0].date, "2026-12-05");
  assert.equal(entries("4 work 27/12").entries[0].date, "2026-12-27"); // only fits D/M
  const jan = { today: "2027-01-02", locale: "en" as const };
  assert.equal(parseReply("4 work 12/30", jan).kind === "entries" && (parseReply("4 work 12/30", jan) as { entries: { date: string }[] }).entries[0].date, "2026-12-30");
});

test("commands", () => {
  for (const [text, cmd] of [["STOP", "stop"], ["stop.", "stop"], ["Parar", "stop"], ["unsubscribe", "stop"], ["START", "start"], ["ayuda", "help"], ["HELP", "help"], ["status", "status"], ["estado", "status"]] as const) {
    const r = parseReply(text, en);
    assert.deepEqual(r, { kind: "command", command: cmd }, text);
  }
  // A real entry that happens to contain "stop" is not a command.
  assert.equal(parseReply("4 work at the bus stop", en).kind, "entries");
});

test("chit-chat is ignored, entries kept", () => {
  const r = entries("8 work\nthanks!");
  assert.equal(r.entries.length, 1);
  assert.deepEqual(r.unreadable, []); // chit-chat with no number or activity is ignored
});

test("missing category or hours is unreadable", () => {
  const r = parseReply("8", en);
  assert.equal(r.kind, "entries");
  if (r.kind === "entries") {
    assert.equal(r.entries.length, 0);
    assert.deepEqual(r.unreadable, ["8"]);
  }
  const r2 = parseReply("work", en);
  assert.equal(r2.kind === "entries" && r2.unreadable.length, 1);
});

test("quoted email history and signatures are ignored", () => {
  const body = "6 work\n\nOn Tue, Dec 29, 2026 at 9:00 AM KeepCover <hello@x.org> wrote:\n> You have 12 of 80 hours\n> 68 hours left";
  assert.equal(stripQuoted(body), "6 work");
  const r = entries(body);
  assert.equal(r.entries.length, 1);
  const es2 = "3 escuela\n\nEl mar, 29 dic 2026 a las 9:00, KeepCover escribió:\n> Tiene 12 de 80 horas";
  assert.equal(entries(es2, es).entries.length, 1);
  assert.equal(entries("5 work\n-- \nMaria\nSent from my phone").entries.length, 1);
});

test("empty replies", () => {
  assert.deepEqual(parseReply("   \n> quoted only", en), { kind: "empty" });
});
