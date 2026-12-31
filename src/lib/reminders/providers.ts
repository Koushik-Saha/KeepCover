import "server-only";
// Channel adapters. The engine only talks to MessageProvider, so adding a
// channel or vendor means adding a class here and a case in getProvider().
//
//   email     Resend (free tier) — or the console transport in development
//   sms       "log" (default, free): message is written to ReminderLog + console only
//             "twilio": real texts — only when SMS_PROVIDER=twilio AND the TWILIO_* vars are set
//   whatsapp  off by default; "log" or "twilio" the same way (WHATSAPP_PROVIDER).
//             Note: WhatsApp needs pre-approved templates for business-started
//             messages; wire those up before turning it on for real.
import type { ReminderChannel } from "@prisma/client";
import { sendEmail } from "@/lib/email";
import { maskEmail, maskPhone } from "./tokens";

export type OutboundMessage = {
  /** Email address, or a 10-digit US phone number for sms/whatsapp. */
  to: string;
  text: string;
  subject?: string;
  html?: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

export type DeliveryResult = { status: "sent" | "logged"; provider: string; providerId?: string };

export class DeliveryError extends Error {
  constructor(
    message: string,
    /** The recipient has opted out at the carrier/provider level: stop sending to them. */
    readonly recipientOptedOut = false,
  ) {
    super(message);
  }
}

export interface MessageProvider {
  readonly name: string;
  readonly channel: ReminderChannel;
  send(message: OutboundMessage): Promise<DeliveryResult>;
}

class EmailProvider implements MessageProvider {
  readonly channel = "email" as const;
  get name() {
    const t = process.env.EMAIL_TRANSPORT;
    return t === "console" || t === "file" ? t : "resend";
  }
  async send(m: OutboundMessage): Promise<DeliveryResult> {
    const r = await sendEmail({
      to: m.to,
      subject: m.subject ?? "KeepCover",
      text: m.text,
      html: m.html ?? m.text,
      replyTo: m.replyTo,
      headers: m.headers,
    });
    return r.transport !== "resend"
      ? { status: "logged", provider: r.transport }
      : { status: "sent", provider: "resend", providerId: r.id };
  }
}

/** Free pilot mode: nothing leaves the server. The engine stores the body in ReminderLog. */
class LogProvider implements MessageProvider {
  readonly name = "log";
  constructor(readonly channel: ReminderChannel) {}
  async send(m: OutboundMessage): Promise<DeliveryResult> {
    const to = this.channel === "email" ? maskEmail(m.to) : maskPhone(m.to);
    console.info(`[${this.channel}:log] to ${to}: ${m.text}`);
    return { status: "logged", provider: "log" };
  }
}

function twilioConfig() {
  const sid = process.env.TWILIO_ACCOUNT_SID ?? "";
  const token = process.env.TWILIO_AUTH_TOKEN ?? "";
  if (!/^AC[0-9a-f]{32}$/i.test(sid) || token.length < 16) return null;
  return {
    sid,
    token,
    smsFrom: process.env.TWILIO_FROM_NUMBER || "",
    messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID || "",
    whatsappFrom: process.env.TWILIO_WHATSAPP_FROM || "",
  };
}

/**
 * Twilio Programmable Messaging. Stub-level: implements the documented REST
 * call but has not been run against a live account. Only active when a paying
 * organization sets the env vars (see .env.example).
 */
class TwilioProvider implements MessageProvider {
  readonly name = "twilio";
  constructor(
    readonly channel: "sms" | "whatsapp",
    private readonly cfg: NonNullable<ReturnType<typeof twilioConfig>>,
  ) {}
  async send(m: OutboundMessage): Promise<DeliveryResult> {
    const e164 = `+1${m.to.replace(/\D/g, "").slice(-10)}`;
    const body = new URLSearchParams({ Body: m.text });
    if (this.channel === "whatsapp") {
      body.set("To", `whatsapp:${e164}`);
      body.set("From", this.cfg.whatsappFrom.startsWith("whatsapp:") ? this.cfg.whatsappFrom : `whatsapp:${this.cfg.whatsappFrom}`);
    } else {
      body.set("To", e164);
      if (this.cfg.messagingServiceSid) body.set("MessagingServiceSid", this.cfg.messagingServiceSid);
      else body.set("From", this.cfg.smsFrom);
    }
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.cfg.sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.cfg.sid}:${this.cfg.token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; code?: number; message?: string };
    if (!res.ok) {
      // 21610: the number replied STOP to us at the carrier level.
      throw new DeliveryError(`Twilio error ${data.code ?? res.status}: ${(data.message ?? "").slice(0, 200)}`, data.code === 21610);
    }
    return { status: "sent", provider: "twilio", providerId: data.sid };
  }
}

let warned = false;

/** The provider for a channel, or null when the channel is turned off. */
export function getProvider(channel: ReminderChannel): MessageProvider | null {
  if (channel === "email") return new EmailProvider();
  const setting = (channel === "sms" ? process.env.SMS_PROVIDER || "log" : process.env.WHATSAPP_PROVIDER || "off").toLowerCase();
  if (setting === "off") return null;
  if (setting === "twilio") {
    const cfg = twilioConfig();
    const hasFrom = channel === "whatsapp" ? !!cfg?.whatsappFrom : !!(cfg?.smsFrom || cfg?.messagingServiceSid);
    if (cfg && hasFrom) return new TwilioProvider(channel, cfg);
    if (!warned) {
      console.warn(`[reminders] ${channel.toUpperCase()}_PROVIDER=twilio but TWILIO_* variables are missing; using log mode.`);
      warned = true;
    }
  }
  return new LogProvider(channel);
}

/** True when texts actually reach phones (used to set expectations in Settings). */
export function smsIsLive(): boolean {
  return getProvider("sms")?.name === "twilio";
}
