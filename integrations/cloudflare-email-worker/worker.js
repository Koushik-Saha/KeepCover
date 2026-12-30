// Cloudflare Email Worker (free): receives replies to KeepCover reminder
// emails and forwards the plain text to the app, signed with a shared secret.
// Setup steps: see README.md in this folder.
import PostalMime from "postal-mime";

const enc = new TextEncoder();

async function sign(secret, timestamp, body) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${body}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const worker = {
  async email(message, env) {
    if (message.rawSize > 256 * 1024) {
      message.setReject("Message too large");
      return;
    }
    const parsed = await PostalMime.parse(message.raw);
    const auto = (message.headers.get("auto-submitted") || "no").toLowerCase() !== "no"
      || /^(bulk|junk|list)$/i.test(message.headers.get("precedence") || "")
      || message.headers.has("x-autoreply") || message.headers.has("x-autorespond");
    let text = parsed.text || "";
    if (!text && parsed.html) text = parsed.html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "");

    const body = JSON.stringify({
      from: message.from,
      to: message.to,
      messageId: parsed.messageId || message.headers.get("message-id") || `${message.from}-${Date.now()}`,
      text: text.slice(0, 4000),
      autoSubmitted: auto,
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const res = await fetch(`${env.KEEPCOVER_URL.replace(/\/$/, "")}/api/inbound/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-KeepCover-Timestamp": timestamp,
        "X-KeepCover-Signature": await sign(env.INBOUND_EMAIL_SECRET, timestamp, body),
      },
      body,
    });
    // 5xx: throw so Cloudflare retries later. 4xx: drop (bad signature/payload won't fix itself).
    if (res.status >= 500) throw new Error(`KeepCover returned ${res.status}`);
  },
};

export default worker;
