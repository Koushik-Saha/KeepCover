import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";

const OUTBOX = path.resolve(".e2e/outbox");

type Mail = { to: string; subject: string; text: string; at: string };

/** Emails the app "sent" to this address (file transport), oldest first. */
export function mailTo(email: string): Mail[] {
  let files: string[] = [];
  try {
    files = readdirSync(OUTBOX).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  return files.map((f) => JSON.parse(readFileSync(path.join(OUTBOX, f), "utf8")) as Mail).filter((m) => m.to === email);
}

/** Wait for a new sign-in email and return its magic link. */
export async function magicLink(email: string, seenBefore: number): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const mails = mailTo(email);
    if (mails.length > seenBefore) {
      const link = /https?:\/\/\S+\/api\/auth\/callback\/email\S+/.exec(mails.at(-1)!.text)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No sign-in email for ${email}`);
}

/** Sign in on the current /login page with a magic link. */
export async function signInHere(page: Page, email: string) {
  const before = mailTo(email).length;
  await page.getByLabel(/Your email|Su correo/).fill(email);
  await page.getByRole("button", { name: /Send me a link|Enviarme/ }).click();
  await page.waitForURL("**/login/check-email");
  await page.goto(await magicLink(email, before));
}

export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await signInHere(page, email);
}

/** Text drawn on the pages of a PDF made with pdf-lib (standard fonts → hex strings). */
export function pdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let s = m[1];
    try {
      s = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    } catch {
      /* not compressed */
    }
    for (const h of s.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) out.push(Buffer.from(h[1], "hex").toString("latin1"));
  }
  return out.join(" ");
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** A real 64×48 PNG (a green "pay stub") for proof uploads. */
export function testPng(w = 64, h = 48): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set([20, 120 + (y % 2) * 40, 80], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

export const unique = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;

export async function expectNoA11yBlockers(page: Page) {
  // Every form control has an accessible name.
  const unnamed = await page.locator("input:not([type=hidden]):visible, select:visible, textarea:visible").evaluateAll((els) =>
    els.filter((el) => !(el as HTMLInputElement).labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")).length,
  );
  expect(unnamed).toBe(0);
}
