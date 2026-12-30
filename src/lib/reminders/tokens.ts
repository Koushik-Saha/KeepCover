// Signed, stateless links and addresses used by reminder messages.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type StopKind = "m" | "h"; // member | helper

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Missing required environment variable: NEXTAUTH_SECRET");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(`kc-stop:${payload}`).digest("base64url").slice(0, 32);
}

/** Token for the one-click "stop reminders" link. It never expires: stopping must always work. */
export function stopToken(kind: StopKind, id: string): string {
  return `${kind}.${id}.${sign(`${kind}.${id}`)}`;
}

export function verifyStopToken(token: string | null | undefined): { kind: StopKind; id: string } | null {
  const m = /^([mh])\.([a-z0-9]{10,40})\.([A-Za-z0-9_-]{32})$/.exec(token ?? "");
  if (!m) return null;
  const expected = Buffer.from(sign(`${m[1]}.${m[2]}`));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { kind: m[1] as StopKind, id: m[2] };
}

/** Random secret placed in the reply-to address: log+<token>@REPLY_EMAIL_DOMAIN. */
export function newReplyToken(): string {
  return randomBytes(12).toString("base64url").replace(/[-_]/g, "x").toLowerCase();
}

export function replyDomain(): string | null {
  const d = (process.env.REPLY_EMAIL_DOMAIN ?? "").trim().toLowerCase();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : null;
}

export function replyAddress(token: string): string | null {
  const domain = replyDomain();
  return domain ? `log+${token}@${domain}` : null;
}

/** "log+abc123@reply.example.org" -> "abc123" (only for our reply domain). */
export function tokenFromAddress(address: string): string | null {
  const domain = replyDomain();
  const m = /^log\+([a-z0-9]{8,32})@([a-z0-9.-]+)$/.exec(address.trim().toLowerCase().replace(/^.*<|>.*$/g, ""));
  if (!m || !domain || m[2] !== domain) return null;
  return m[1];
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`.slice(0, 80);
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `***-***-${digits.slice(-4)}`;
}
