import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import type { Exemption, HourEntry } from "@prisma/client";
import { buildPacket, packetFileName } from "../src/lib/packet";
import { getMessages } from "../src/lib/i18n/config";
import { createTranslator } from "../src/lib/i18n/translate";

// Proof files are read from UPLOAD_DIR (read lazily by storage.ts).
const UPLOADS = mkdtempSync(path.join(tmpdir(), "kc-packet-"));
process.env.UPLOAD_DIR = UPLOADS;
const OWNER = "clx1y2z3a0000abcd1234efgh";
const PNG_KEY = `${OWNER}/0b0e8f6e-7f0c-4e8e-9a6b-1a2b3c4d5e6f.png`;
// 1x1 green PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
mkdirSync(path.join(UPLOADS, OWNER), { recursive: true });
writeFileSync(path.join(UPLOADS, PNG_KEY), PNG);

let n = 0;
const entry = (day: number, hours: number, category: HourEntry["category"], note: string | null = null, proofFileUrl: string | null = null): HourEntry => ({
  id: `e${++n}`,
  userId: OWNER,
  date: new Date(Date.UTC(2026, 11, day)),
  hours,
  category,
  note,
  proofFileUrl,
  clientId: null,
  enteredById: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

/** All text drawn on the pages (pdf-lib writes standard-font text as hex strings). */
function pdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  const chunks: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let m; (m = re.exec(raw)); ) {
    const data = Buffer.from(m[1], "latin1");
    let s: string;
    try {
      s = inflateSync(data).toString("latin1");
    } catch {
      s = m[1];
    }
    for (const h of s.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) chunks.push(Buffer.from(h[1], "hex").toString("latin1"));
  }
  return chunks.join(" ");
}

async function packet(lang: "en" | "es", entries: HourEntry[], exemptions: Exemption[] = []) {
  const t = createTranslator(getMessages(lang));
  return buildPacket({
    t,
    intl: lang === "es" ? "es-US" : "en-US",
    month: "2026-12",
    name: "Maria Lopez",
    email: "maria.demo@example.com",
    stateName: "Texas",
    target: 80,
    statusLabel: lang === "es" ? "Al día" : "On track",
    entries,
    exemptions,
    preparedOn: new Date(Date.UTC(2026, 11, 30)),
  });
}

test("packet is a valid PDF with totals, categories and every entry", async () => {
  const bytes = await packet("en", [entry(1, 8, "work", "Shift at store"), entry(2, 4.5, "volunteering"), entry(3, 2.25, "education")]);
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 1);
  assert.match(doc.getTitle() ?? "", /December 2026/);
  const text = pdfText(bytes);
  for (const s of ["Maria Lopez", "Texas", "14.75", "Shift at store", "On track"]) assert.ok(text.includes(s), `missing "${s}"`);
});

test("packet never includes data we don't collect", async () => {
  const text = pdfText(await packet("en", [entry(1, 8, "work")]));
  assert.doesNotMatch(text, /Social Security|SSN|Medicaid ID|diagnos/i);
});

test("packet in Spanish", async () => {
  const bytes = await packet("es", [entry(5, 6, "caregiving")]);
  const doc = await PDFDocument.load(bytes);
  assert.match(doc.getTitle() ?? "", /diciembre/i);
  assert.ok(pdfText(bytes).includes("Al d"), "Spanish status label");
});

test("emoji and other characters the PDF fonts can't draw don't break it", async () => {
  const bytes = await packet("en", [entry(4, 3, "other", "Helped at church 🙏 — très bien ✓")]);
  assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 1);
  assert.ok(pdfText(bytes).includes("Helped at church"));
});

test("many entries flow onto more pages", async () => {
  const many = Array.from({ length: 90 }, (_, i) => entry((i % 28) + 1, 1, "work", `Entry number ${i + 1}`));
  const bytes = await packet("en", many);
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 2, `pages: ${doc.getPageCount()}`);
  const text = pdfText(bytes);
  assert.ok(text.includes("Entry number 1 ") || text.includes("Entry number 1"), "first entry");
  assert.ok(text.includes("Entry number 90"), "last entry");
});

test("proof photos are attached as appendix pages", async () => {
  const without = await PDFDocument.load(await packet("en", [entry(1, 8, "work")]));
  const withProof = await PDFDocument.load(await packet("en", [entry(1, 8, "work", null, PNG_KEY)]));
  assert.ok(withProof.getPageCount() > without.getPageCount(), `${withProof.getPageCount()} vs ${without.getPageCount()}`);
});

test("a missing proof file is skipped, not fatal", async () => {
  const gone = `${OWNER}/11111111-2222-3333-4444-555555555555.jpg`;
  const bytes = await packet("en", [entry(1, 8, "work", null, gone)]);
  assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 1);
});

test("file name", () => {
  assert.match(packetFileName("2026-12"), /2026-12.*\.pdf$/);
});
