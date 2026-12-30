import "server-only";
// Replies from members ("8 work"). The channel adapters (email now, SMS later)
// identify the member, then call processReply(), then send the reply text back
// on their own channel.
import { createHash } from "node:crypto";
import type { ReminderChannel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { dayToDate, formatDay, formatHours, formatMonth, lastDayOfMonth, monthOf, todayISO } from "@/lib/dates";
import { monthTotals } from "@/lib/deadlines";
import { createEntry } from "@/lib/entries";
import { getMessages, intlLocale, type Locale } from "@/lib/i18n/config";
import { createTranslator, type MessageKey } from "@/lib/i18n/translate";
import { rateLimit } from "@/lib/rate-limit";
import { parseReply } from "@/lib/reply-parser";

export type ReplyText = { subject: string; heading: string; lines: string[] };
export type ProcessResult = {
  outcome: "entries_created" | "command" | "unreadable" | "rejected" | "duplicate";
  entriesCreated: number;
  reply: ReplyText | null;
};

export function inboundId(channel: ReminderChannel, providerId: string): string {
  return `${channel}:${createHash("sha256").update(providerId).digest("hex")}`;
}

/** Parse a member's reply, act on it, and say what to send back. Idempotent per externalId. */
export async function processReply(opts: {
  userId: string;
  channel: ReminderChannel;
  externalId: string;
  text: string;
  fromMasked?: string;
}): Promise<ProcessResult> {
  if (await prisma.inboundMessage.findUnique({ where: { externalId: opts.externalId } })) {
    return { outcome: "duplicate", entriesCreated: 0, reply: null };
  }
  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: { id: true, preferredLanguage: true, monthlyTarget: true },
  });
  if (!user) return { outcome: "rejected", entriesCreated: 0, reply: null };

  let result: ProcessResult;
  // Mail loops and floods: 20 replies an hour is far more than a person sends.
  if (!rateLimit(`inbound:${user.id}`, 20, 60 * 60 * 1000)) {
    result = { outcome: "rejected", entriesCreated: 0, reply: null };
  } else {
    result = await act(user, opts);
  }
  try {
    await prisma.inboundMessage.create({
      data: {
        userId: user.id,
        channel: opts.channel,
        externalId: opts.externalId,
        fromMasked: opts.fromMasked ?? null,
        outcome: result.outcome,
        entriesCreated: result.entriesCreated,
      },
    });
  } catch {
    // A concurrent retry of the same message already recorded it; entries are
    // deduplicated by clientId, so do not reply twice.
    return { outcome: "duplicate", entriesCreated: 0, reply: null };
  }
  return result;
}

async function act(
  user: { id: string; preferredLanguage: Locale; monthlyTarget: number },
  opts: { channel: ReminderChannel; externalId: string; text: string },
): Promise<ProcessResult> {
  const locale = user.preferredLanguage;
  const intl = intlLocale(locale);
  const t = createTranslator(getMessages(locale));
  const today = todayISO();
  const parsed = parseReply(opts.text, { today, locale });

  const statusLines = async () => {
    const month = monthOf(today);
    const [{ total }, deadline] = await Promise.all([
      monthTotals(user.id, month),
      prisma.deadline.findUnique({ where: { userId_month: { userId: user.id, month } } }),
    ]);
    const target = deadline?.requiredHours ?? user.monthlyTarget;
    const v = {
      total: formatHours(total, intl),
      target,
      month: formatMonth(month, intl),
      left: formatHours(Math.max(0, target - total), intl),
      date: formatDay(lastDayOfMonth(month), intl, { weekday: "long", month: "long" }),
    };
    return total >= target ? t("reminders.confirmTotalDone", v) : t("reminders.confirmTotal", v);
  };

  if (parsed.kind === "empty") return { outcome: "unreadable", entriesCreated: 0, reply: null };

  if (parsed.kind === "command") {
    switch (parsed.command) {
      case "stop":
        await prisma.user.update({ where: { id: user.id }, data: { remindersEnabled: false, smsRemindersEnabled: false } });
        return { outcome: "command", entriesCreated: 0, reply: { subject: t("reminders.stoppedSubject"), heading: t("reminders.stoppedSubject"), lines: [t("reminders.stoppedBody")] } };
      case "start":
        await prisma.user.update({ where: { id: user.id }, data: { remindersEnabled: true } });
        return { outcome: "command", entriesCreated: 0, reply: { subject: t("reminders.startedSubject"), heading: t("reminders.startedSubject"), lines: [t("reminders.startedBody")] } };
      case "help":
        return { outcome: "command", entriesCreated: 0, reply: { subject: t("reminders.helpSubject"), heading: t("reminders.helpSubject"), lines: [t("reminders.problemHow"), t("reminders.confirmFix")] } };
      case "status": {
        const month = monthOf(today);
        return { outcome: "command", entriesCreated: 0, reply: { subject: t("reminders.statusSubject", { month: formatMonth(month, intl) }), heading: t("reminders.statusSubject", { month: formatMonth(month, intl) }), lines: [await statusLines()] } };
      }
    }
  }

  const saved: string[] = [];
  const problems: string[] = [];
  const base = createHash("sha256").update(opts.externalId).digest("hex").slice(0, 40);
  for (const [i, e] of parsed.entries.entries()) {
    const form = new FormData();
    form.set("date", e.date);
    form.set("hours", String(e.hours));
    form.set("category", e.category);
    form.set("note", "");
    form.set("clientId", `reply-${base}-${i}`);
    const r = await createEntry(user.id, form);
    if (r.ok) {
      saved.push(
        t("reminders.confirmLine", {
          hours: formatHours(e.hours, intl),
          category: t(`categories.${e.category}` as MessageKey),
          date: formatDay(dayToDate(e.date), intl),
        }),
      );
    } else {
      const key = Object.values(r.errors)[0] ?? "hours";
      problems.push(t("reminders.problemLine", { text: e.source.slice(0, 60), reason: t(`hours.errors.${key}` as MessageKey) }));
    }
  }
  for (const line of parsed.unreadable) {
    problems.push(t("reminders.problemLine", { text: line.slice(0, 60), reason: t("reminders.problemUnreadable") }));
  }

  const lines: string[] = [...saved];
  if (saved.length) lines.push(await statusLines());
  if (problems.length) lines.push(...(saved.length ? [t("reminders.problemHeading")] : []), ...problems, t("reminders.problemHow"));
  if (saved.length) lines.push(t("reminders.confirmFix"));

  return {
    outcome: saved.length ? "entries_created" : "unreadable",
    entriesCreated: saved.length,
    reply: saved.length
      ? { subject: t("reminders.confirmSubject"), heading: t("reminders.confirmHeading"), lines }
      : { subject: t("reminders.problemSubject"), heading: t("reminders.problemHeading"), lines },
  };
}
