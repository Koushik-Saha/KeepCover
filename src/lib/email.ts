import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Send an email through Resend's HTTP API (free tier: 100 emails/day).
 * With EMAIL_TRANSPORT=console the message is printed to the server log
 * instead — for local development only.
 */
export async function sendEmail(message: EmailMessage): Promise<{ transport: "resend" | "console" | "file"; id?: string }> {
  if (env.emailTransport === "file") {
    // Test runs only: each email becomes a JSON file the end-to-end tests read.
    if (process.env.NODE_ENV === "production" && !process.env.E2E) {
      console.warn("[email] EMAIL_TRANSPORT=file — emails are written to disk, NOT delivered.");
    }
    const dir = path.resolve(env.emailOutboxDir);
    await mkdir(dir, { recursive: true });
    const id = `${Date.now()}-${randomUUID()}`;
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ ...message, at: new Date().toISOString() }));
    return { transport: "file", id };
  }
  if (env.emailTransport === "console") {
    if (process.env.NODE_ENV === "production") {
      console.warn("[email] EMAIL_TRANSPORT=console in production — emails are NOT being delivered.");
    }
    const replyTo = message.replyTo ? `\nReply-To: ${message.replyTo}` : "";
    console.info(
      `\n[email:console] To: ${message.to}${replyTo}\nSubject: ${message.subject}\n\n${message.text}\n`,
    );
    return { transport: "console" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.emailFrom,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
    }),
  });

  if (!res.ok) {
    // Do not log the recipient address or body — keep logs free of personal data.
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend API error ${res.status}: ${detail.slice(0, 300)}`);
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { transport: "resend", id: data.id };
}

/** Minimal, accessible HTML email layout with one call-to-action button. */
export function renderEmail(opts: {
  lang: string;
  heading: string;
  paragraphs: string[];
  ctaLabel: string;
  ctaUrl: string;
  footer: string[];
}): { html: string; text: string } {
  const p = (s: string) =>
    `<p style="margin:0 0 16px;font-size:17px;line-height:1.5;color:#1a1f1d">${escapeHtml(s)}</p>`;
  const html = `<!doctype html>
<html lang="${opts.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.heading)}</title></head>
<body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">
    <p style="margin:0 0 8px;font-size:15px;font-weight:bold;color:#0b5642">KeepCover</p>
    <h1 style="margin:0 0 16px;font-size:22px;color:#1a1f1d">${escapeHtml(opts.heading)}</h1>
    ${opts.paragraphs.map(p).join("\n    ")}
    <p style="margin:24px 0"><a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#0b5642;color:#ffffff;text-decoration:none;font-size:18px;font-weight:bold;padding:14px 24px;border-radius:8px">${escapeHtml(opts.ctaLabel)}</a></p>
    ${opts.footer.map((f) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#4a5350">${escapeHtml(f)}</p>`).join("\n    ")}
  </div>
</body></html>`;
  const text = [opts.heading, "", ...opts.paragraphs, "", `${opts.ctaLabel}: ${opts.ctaUrl}`, "", ...opts.footer].join(
    "\n",
  );
  return { html, text };
}
