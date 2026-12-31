// Pure helpers for the error log (no database), so they can be unit-tested.
import { createHash } from "node:crypto";

/**
 * Remove personal data from an error message before it is stored: email
 * addresses, phone numbers, long numbers, tokens in URLs, and anything that
 * looks like a database id. Then cut it to 500 characters.
 */
export function scrub(message: string): string {
  return message
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi, "[email]")
    .replace(/([?&](?:token|k|sig|exp|code|email|callbackUrl)=)[^&\s"']+/gi, "$1[x]")
    .replace(/\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[phone]")
    .replace(/\b\d{6,}\b/g, "[n]")
    .replace(/\bc[a-z0-9]{20,30}\b/g, "[id]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

/** Same kind of error in the same place → same fingerprint (numbers ignored). */
export function fingerprint(source: string, where: string, message: string): string {
  const shape = message.replace(/\d+/g, "#").slice(0, 200);
  return createHash("sha256").update(`${source}|${where}|${shape}`).digest("hex").slice(0, 64);
}
