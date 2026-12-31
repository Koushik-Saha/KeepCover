import "server-only";
import { logError } from "@/lib/error-log";
import type { ReminderChannel, ReminderRecipient, ReminderType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { renderEmail } from "@/lib/email";
import { DeliveryError, getProvider } from "./providers";
import type { EmailContent } from "./templates";
import { maskEmail, maskPhone } from "./tokens";

export type DeliveryMeta = {
  userId: string;
  type: ReminderType;
  month: string;
  eventKey: string;
  recipient?: ReminderRecipient;
  helperId?: string | null;
};

export type DeliveryOutcome = { channel: ReminderChannel; recipient: ReminderRecipient; status: "sent" | "logged" | "failed" | "off" };

/** Send one email and write the ReminderLog row (success or failure). */
export async function deliverEmail(
  meta: DeliveryMeta,
  to: string,
  lang: string,
  content: EmailContent,
  opts: { replyTo?: string | null; oneClickStopUrl?: string; inReplyTo?: string } = {},
): Promise<DeliveryOutcome> {
  const recipient = meta.recipient ?? "member";
  const { html, text } = renderEmail({ lang, ...content });
  const headers: Record<string, string> = {};
  if (opts.oneClickStopUrl) {
    headers["List-Unsubscribe"] = `<${opts.oneClickStopUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  if (opts.inReplyTo) {
    headers["In-Reply-To"] = opts.inReplyTo;
    headers["References"] = opts.inReplyTo;
  }
  const provider = getProvider("email")!;
  const base = {
    userId: meta.userId,
    channel: "email" as const,
    type: meta.type,
    month: meta.month,
    eventKey: meta.eventKey,
    recipient,
    helperId: meta.helperId ?? null,
    provider: provider.name,
    toMasked: maskEmail(to),
    subject: content.subject.slice(0, 200),
    body: text,
  };
  try {
    const r = await provider.send({ to, subject: content.subject, text, html, replyTo: opts.replyTo ?? undefined, headers });
    await prisma.reminderLog.create({ data: { ...base, status: r.status, provider: r.provider } });
    return { channel: "email", recipient, status: r.status };
  } catch (err) {
    const error = (err as Error).message.slice(0, 300);
    await logError({ source: "email", where: `reminder ${meta.type}`, error: err });
    await prisma.reminderLog.create({ data: { ...base, status: "failed", error } });
    return { channel: "email", recipient, status: "failed" };
  }
}

/** Send one text message (SMS or WhatsApp) and log it. */
export async function deliverText(
  meta: DeliveryMeta,
  channel: "sms" | "whatsapp",
  phone: string,
  text: string,
): Promise<DeliveryOutcome> {
  const recipient = meta.recipient ?? "member";
  const provider = getProvider(channel);
  if (!provider) return { channel, recipient, status: "off" };
  const base = {
    userId: meta.userId,
    channel,
    type: meta.type,
    month: meta.month,
    eventKey: meta.eventKey,
    recipient,
    helperId: meta.helperId ?? null,
    provider: provider.name,
    toMasked: maskPhone(phone),
    body: text,
  };
  try {
    const r = await provider.send({ to: phone, text });
    await prisma.reminderLog.create({ data: { ...base, status: r.status, provider: r.provider } });
    return { channel, recipient, status: r.status };
  } catch (err) {
    const error = (err as Error).message.slice(0, 300);
    await logError({ source: "sms", where: `${channel} ${meta.type}`, error: err });
    await prisma.reminderLog.create({ data: { ...base, status: "failed", error } });
    if (err instanceof DeliveryError && err.recipientOptedOut && channel === "sms") {
      // They texted STOP to the carrier: respect it here too.
      await prisma.user.update({ where: { id: meta.userId }, data: { smsRemindersEnabled: false } });
    }
    return { channel, recipient, status: "failed" };
  }
}
