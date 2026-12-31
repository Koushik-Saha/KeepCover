import "server-only";
// Daily reminder job. Call runReminders() once a day (Coolify scheduled task
// -> POST /api/cron/reminders, or `npm run reminders:run`).
import { prisma } from "@/lib/db";
import { monthOf, todayISO } from "@/lib/dates";
import { syncDeadline } from "@/lib/deadlines";
import { env } from "@/lib/env";
import { deliverEmail, deliverText, type DeliveryOutcome } from "./deliver";
import { AT_RISK_TYPES, WEEKLY_CAP, decideReminder, remindersInLastWeek, type ReminderKind } from "./rules";
import { helperAlert, memberReminder, type ReminderFacts } from "./templates";
import { maskEmail, newReplyToken, replyAddress, stopToken } from "./tokens";

// Resend free tier: 100 emails/day, ~2 requests/second. Leave room for sign-in links.
const MAX_EMAILS_PER_RUN = Number(process.env.REMINDER_MAX_PER_RUN || 80);
const SEND_GAP_MS = Number(process.env.REMINDER_SEND_GAP_MS ?? 600);
const HISTORY_DAYS = 45;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type RunOptions = {
  /** Pretend it is this moment (testing only; refused in production by the route). */
  now?: Date;
  /** Decide but do not send or log anything. */
  dryRun?: boolean;
  /** Only this member (by email). */
  email?: string;
};

export type RunItem = {
  member: string; // masked email
  language: string;
  type: ReminderKind | null;
  reason: string;
  remaining: number;
  daysUntilDue: number;
  remindersThisWeek: number;
  deliveries: DeliveryOutcome[];
};

export function stopLinks(kind: "m" | "h", id: string) {
  const k = stopToken(kind, id);
  return { page: `${env.appUrl}/stop?k=${k}`, oneClick: `${env.appUrl}/api/reminders/stop?k=${k}` };
}

async function processMember(userId: string, now: Date, today: string, month: string, dryRun: boolean): Promise<RunItem | null> {
  const [{ deadline, total }, history, info, exemptionCount] = await Promise.all([
    syncDeadline(userId, month),
    prisma.reminderLog.findMany({
      where: { userId, recipient: "member", status: { in: ["sent", "logged"] }, sentAt: { gte: new Date(now.getTime() - HISTORY_DAYS * 86_400_000) } },
      select: { type: true, month: true, eventKey: true, sentAt: true },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, preferredLanguage: true, incomePath: true } }),
    prisma.exemption.count({ where: { userId } }),
  ]);
  if (!info) return null;

  const decision = decideReminder({
    today,
    month,
    total,
    target: deadline.requiredHours,
    dueDate: deadline.dueDate.toISOString().slice(0, 10),
    submitted: deadline.status === "submitted",
    exempt: exemptionCount > 0,
    incomePath: info.incomePath,
    history,
    now,
  });
  const item: RunItem = {
    member: maskEmail(info.email),
    language: info.preferredLanguage,
    type: decision.type,
    reason: decision.reason,
    remaining: decision.remaining,
    daysUntilDue: decision.daysUntilDue,
    remindersThisWeek: decision.remindersThisWeek,
    deliveries: [],
  };
  if (!decision.type || dryRun) return item;

  // Re-read right before sending so an opt-out made a moment ago is respected.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      phone: true,
      preferredLanguage: true,
      remindersEnabled: true,
      smsRemindersEnabled: true,
      replyToken: true,
      helpers: { where: { revokedAt: null, helperOptedOutAt: null }, take: 1 },
    },
  });
  if (!user?.remindersEnabled) {
    item.type = null;
    item.reason = "opted_out";
    return item;
  }
  let replyToken = user.replyToken;
  if (!replyToken && replyAddress("x")) {
    replyToken = newReplyToken();
    await prisma.user.update({ where: { id: userId }, data: { replyToken } });
  }
  const reply = replyToken ? replyAddress(replyToken) : null;

  const type = decision.type;
  const eventKey = `${month}:${type}:${today}`;
  const meta = { userId, type, month, eventKey } as const;
  const facts: ReminderFacts = {
    locale: user.preferredLanguage,
    month,
    total,
    target: deadline.requiredHours,
    remaining: decision.remaining,
    perWeek: decision.perWeek,
    daysUntilDue: decision.daysUntilDue,
  };
  const stop = stopLinks("m", userId);
  const content = memberReminder(type, facts, { appUrl: env.appUrl, stopUrl: stop.page, repliesEnabled: !!reply });

  item.deliveries.push(
    await deliverEmail(meta, user.email, user.preferredLanguage, content.email, { replyTo: reply, oneClickStopUrl: stop.oneClick }),
  );
  if (user.smsRemindersEnabled && user.phone) {
    item.deliveries.push(await deliverText(meta, "sms", user.phone, content.sms));
  }

  const helper = user.helpers[0];
  if (helper && AT_RISK_TYPES.includes(type)) {
    const hStop = stopLinks("h", helper.id);
    const alert = helperAlert(helper.memberLabel, { ...facts, locale: helper.language }, { appUrl: env.appUrl, stopUrl: hStop.page });
    item.deliveries.push(
      await deliverEmail({ ...meta, recipient: "helper", helperId: helper.id }, helper.email, helper.language, alert, {
        oneClickStopUrl: hStop.oneClick,
      }),
    );
  }
  return item;
}

export async function runReminders(opts: RunOptions = {}) {
  const now = opts.now ?? new Date();
  const today = todayISO(now);
  const month = monthOf(today);
  const members = await prisma.user.findMany({
    where: {
      role: "member",
      remindersEnabled: true,
      onboardedAt: { not: null },
      emailVerified: { not: null },
      ...(opts.email ? { email: opts.email.trim().toLowerCase() } : {}),
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const items: RunItem[] = [];
  let emails = 0;
  let deferred = 0;
  for (const { id } of members) {
    if (emails >= MAX_EMAILS_PER_RUN) {
      deferred += 1; // picked up tomorrow; the rules still allow it then
      continue;
    }
    const item = await processMember(id, now, today, month, !!opts.dryRun);
    if (!item) continue;
    items.push(item);
    const sentEmails = item.deliveries.filter((d) => d.channel === "email" && d.status !== "off").length;
    emails += sentEmails;
    if (sentEmails > 0 && SEND_GAP_MS > 0) await sleep(SEND_GAP_MS);
  }

  const summary = {
    today,
    month,
    dryRun: !!opts.dryRun,
    checked: items.length,
    reminders: items.filter((i) => i.type).length,
    deliveries: items.reduce((n, i) => n + i.deliveries.length, 0),
    failed: items.reduce((n, i) => n + i.deliveries.filter((d) => d.status === "failed").length, 0),
    deferred,
  };
  console.info(`[reminders] ${JSON.stringify(summary)}`);
  return { ...summary, items };
}

export type ManualResult = "sent" | "opted_out" | "weekly_cap" | "already_today" | "submitted" | "exempt" | "failed";

/**
 * "Send reminder now" from a navigator. Same message, channels and logging as
 * the daily job, and the same limits: never to someone who opted out, never a
 * 4th reminder in 7 days, at most one manual reminder a day. Helpers are not
 * copied on manual reminders.
 */
export async function sendReminderNow(userId: string, now = new Date()): Promise<{ result: ManualResult; type?: ReminderKind }> {
  const today = todayISO(now);
  const month = monthOf(today);
  const [{ deadline, total, pace }, history, user, exemptionCount] = await Promise.all([
    syncDeadline(userId, month),
    prisma.reminderLog.findMany({
      where: { userId, recipient: "member", status: { in: ["sent", "logged"] }, sentAt: { gte: new Date(now.getTime() - 8 * 86_400_000) } },
      select: { type: true, month: true, eventKey: true, sentAt: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true, preferredLanguage: true, remindersEnabled: true, smsRemindersEnabled: true, replyToken: true, incomePath: true },
    }),
    prisma.exemption.count({ where: { userId } }),
  ]);
  if (!user?.remindersEnabled) return { result: "opted_out" };
  if (deadline.status === "submitted") return { result: "submitted" };
  if ((exemptionCount > 0 || user.incomePath) && total < deadline.requiredHours) return { result: "exempt" };
  if (history.some((h) => h.sentAt.toISOString().slice(0, 10) === today || h.eventKey?.endsWith(`${today}:n`))) {
    return { result: "already_today" };
  }
  if (remindersInLastWeek(history, now) >= WEEKLY_CAP) return { result: "weekly_cap" };

  const dueDay = deadline.dueDate.toISOString().slice(0, 10);
  const daysUntilDue = Math.round((Date.parse(`${dueDay}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const type: ReminderKind =
    total >= deadline.requiredHours ? "goal_met" : daysUntilDue <= 2 ? "deadline_2" : daysUntilDue <= 7 ? "deadline_7" : "nudge";
  const meta = { userId, type, month, eventKey: `${month}:${type}:${today}:n` } as const;
  const facts: ReminderFacts = {
    locale: user.preferredLanguage,
    month,
    total,
    target: deadline.requiredHours,
    remaining: pace.remaining,
    perWeek: pace.perWeek,
    daysUntilDue,
  };
  const reply = user.replyToken ? replyAddress(user.replyToken) : null;
  const stop = stopLinks("m", userId);
  const content = memberReminder(type, facts, { appUrl: env.appUrl, stopUrl: stop.page, repliesEnabled: !!reply });
  const outcomes = [
    await deliverEmail(meta, user.email, user.preferredLanguage, content.email, { replyTo: reply, oneClickStopUrl: stop.oneClick }),
  ];
  if (user.smsRemindersEnabled && user.phone) outcomes.push(await deliverText(meta, "sms", user.phone, content.sms));
  return { result: outcomes.some((o) => o.status === "sent" || o.status === "logged") ? "sent" : "failed", type };
}
