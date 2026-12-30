import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { deliverEmail } from "@/lib/reminders/deliver";
import { inboundId, processReply } from "@/lib/reminders/inbound";
import { stopLinks } from "@/lib/reminders/engine";
import { maskEmail, replyAddress, tokenFromAddress } from "@/lib/reminders/tokens";
import { env } from "@/lib/env";
import { getMessages } from "@/lib/i18n/config";
import { createTranslator } from "@/lib/i18n/translate";
import { monthOf, todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;
const MAX_SKEW_MS = 10 * 60 * 1000;

type InboundEmail = {
  from: string;
  to: string;
  messageId: string;
  text: string;
  /** True for auto-replies (Auto-Submitted / out-of-office): never answered. */
  autoSubmitted?: boolean;
};

function verify(raw: string, timestamp: string | null, signature: string | null): boolean {
  const secret = process.env.INBOUND_EMAIL_SECRET ?? "";
  if (secret.length < 16 || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts * 1000) > MAX_SKEW_MS) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex"));
  const given = Buffer.from(signature.replace(/^sha256=/, ""));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const bare = (addr: string) => addr.trim().toLowerCase().replace(/^.*<|>.*$/g, "");

/**
 * Email replies to reminders. A mail relay (see integrations/cloudflare-email-worker)
 * POSTs JSON { from, to, messageId, text, autoSubmitted } signed with
 * INBOUND_EMAIL_SECRET:  X-KeepCover-Timestamp: <unix seconds>
 *                        X-KeepCover-Signature: hex(HMAC-SHA256(secret, "<timestamp>.<body>"))
 * The member is found by the secret token in the To address AND the From
 * address must be that member's email. Anything else is dropped without reply.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (!verify(raw, req.headers.get("x-keepcover-timestamp"), req.headers.get("x-keepcover-signature"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  let msg: InboundEmail;
  try {
    msg = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (typeof msg.from !== "string" || typeof msg.to !== "string" || typeof msg.messageId !== "string" || typeof msg.text !== "string") {
    return NextResponse.json({ error: "bad payload" }, { status: 400 });
  }

  const externalId = inboundId("email", msg.messageId);
  const token = tokenFromAddress(msg.to);
  const user = token
    ? await prisma.user.findUnique({ where: { replyToken: token }, select: { id: true, email: true, preferredLanguage: true, replyToken: true } })
    : null;

  // Wrong token, someone else's address, or an auto-reply: record and drop silently.
  if (!user || bare(msg.from) !== user.email.toLowerCase() || msg.autoSubmitted) {
    await prisma.inboundMessage
      .create({ data: { userId: user?.id ?? null, channel: "email", externalId, fromMasked: maskEmail(bare(msg.from)), outcome: "rejected" } })
      .catch(() => undefined);
    return NextResponse.json({ outcome: "rejected" });
  }

  const result = await processReply({ userId: user.id, channel: "email", externalId, text: msg.text.slice(0, 4000), fromMasked: maskEmail(user.email) });
  if (result.reply) {
    const t = createTranslator(getMessages(user.preferredLanguage));
    const stop = stopLinks("m", user.id);
    const today = todayISO();
    await deliverEmail(
      { userId: user.id, type: "reply_confirmation", month: monthOf(today), eventKey: `reply:${today}` },
      user.email,
      user.preferredLanguage,
      {
        subject: result.reply.subject,
        heading: result.reply.heading,
        paragraphs: result.reply.lines,
        ctaLabel: t("reminders.cta"),
        ctaUrl: `${env.appUrl}/hours`,
        footer: [t("footer.disclaimer")],
      },
      { replyTo: user.replyToken ? replyAddress(user.replyToken) : null, oneClickStopUrl: stop.oneClick, inReplyTo: msg.messageId.replace(/[\r\n]/g, "").slice(0, 300) },
    );
  }
  return NextResponse.json({ outcome: result.outcome, entriesCreated: result.entriesCreated });
}
