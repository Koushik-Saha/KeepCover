import { test } from "node:test";
import assert from "node:assert/strict";
import { helperAlert, helperIntro, memberReminder, type ReminderFacts } from "../src/lib/reminders/templates";
import { REMINDER_TYPES } from "../src/lib/reminders/rules";

const links = { appUrl: "https://app.example.org", stopUrl: "https://app.example.org/stop?k=m.x.y", repliesEnabled: true };
const facts = (locale: "en" | "es", total = 22): ReminderFacts => ({
  locale, month: "2026-12", total, target: 80, remaining: Math.max(0, 80 - total), perWeek: 29, daysUntilDue: 2,
});
const FORBIDDEN = /medicaid|snap|ssn|social security|diagnos|pregnan|disab|medical|food stamp|cup[oó]n|seguro social/i;

const allText = (e: { subject: string; heading: string; paragraphs: string[]; footer: string[] }) =>
  [e.subject, e.heading, ...e.paragraphs, ...e.footer.slice(0, 1)].join("\n");

test("every member reminder has hours remaining and the deadline date, in both languages", () => {
  for (const type of REMINDER_TYPES) {
    const total = type === "goal_met" ? 82 : 22;
    const en = memberReminder(type, facts("en", total), links);
    const es = memberReminder(type, facts("es", total), links);
    const left = type === "goal_met" ? "0" : "58";
    for (const [lang, m, dateWord] of [["en", en, "December 31"], ["es", es, "31 de diciembre"]] as const) {
      const body = allText(m.email);
      assert.ok(body.includes(left), `${type}/${lang} email has remaining hours: ${body}`);
      assert.ok(body.includes(dateWord), `${type}/${lang} email has deadline: ${body}`);
      assert.ok(m.sms.includes(left), `${type}/${lang} sms has remaining: ${m.sms}`);
      assert.ok(/Dec 31|31 dic/.test(m.sms), `${type}/${lang} sms has deadline: ${m.sms}`);
      assert.ok(!FORBIDDEN.test(body + m.sms), `${type}/${lang} has no sensitive words`);
      assert.ok(m.sms.length <= 160 + 40, `${type}/${lang} sms short (${m.sms.length}): ${m.sms}`);
      assert.ok(m.sms.includes("STOP"));
    }
    assert.notEqual(en.email.subject, es.email.subject);
  }
});

test("Spanish reminders are in Spanish", () => {
  const m = memberReminder("deadline_2", facts("es"), links);
  assert.match(m.email.subject, /vence/);
  assert.match(m.email.paragraphs[0], /Todavía necesita 58 horas más para el jueves, 31 de diciembre/);
  assert.match(m.sms, /Responda STOP/);
});

test("reply hint only when replies are set up, never on the goal message", () => {
  assert.ok(memberReminder("nudge", facts("en"), links).email.paragraphs.some((p) => p.includes("reply to this email")));
  assert.ok(!memberReminder("nudge", facts("en"), { ...links, repliesEnabled: false }).email.paragraphs.some((p) => p.includes("reply")));
  assert.ok(!memberReminder("goal_met", facts("en", 85), links).email.paragraphs.some((p) => p.includes("reply")));
});

test("helper emails: only remaining hours + deadline, member label, own stop link", () => {
  const h = helperAlert("Rosa", facts("en"), { appUrl: links.appUrl, stopUrl: "https://app.example.org/stop?k=h.1.2" });
  const text = allText(h) + h.footer.join("\n");
  assert.match(text, /Rosa/);
  assert.match(text, /58 more hours by Thursday, December 31/);
  assert.ok(!text.includes("22"), "helper does not see logged hours");
  assert.ok(text.includes("k=h.1.2"));
  assert.ok(!FORBIDDEN.test(text));
  const intro = helperIntro("Mamá", "es", { appUrl: links.appUrl, stopUrl: "x" });
  assert.match(intro.subject, /Mamá le agregó/);
});
