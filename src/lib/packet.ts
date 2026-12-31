import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Exemption, HourEntry } from "@prisma/client";
import { formatDay, formatHours, formatMonth, type MonthKey } from "@/lib/dates";
import { hoursByCategory, totalHours } from "@/lib/hours";
import type { Translator } from "@/lib/i18n/translate";
import { parseKey, readUpload } from "@/lib/storage";

/**
 * Builds the member's "proof packet": a printable PDF summary of one month.
 * Standard PDF fonts only (no font files to ship); any character they can't
 * draw — e.g. emoji in a note — is replaced so generation never fails.
 */

export type PacketInput = {
  t: Translator;
  intl: string;
  month: MonthKey;
  name: string | null;
  email: string;
  stateName: string | null;
  target: number;
  statusLabel: string;
  entries: HourEntry[];
  exemptions: Exemption[];
  /** Member earns $580+/month: add the income attestation line. */
  incomePath?: boolean;
  preparedOn: Date;
};

const PAGE_W = 612; // US Letter
const PAGE_H = 792;
const M = 50; // margin
const INK = rgb(0.1, 0.12, 0.11);
const MUTED = rgb(0.29, 0.33, 0.31);
const BRAND = rgb(0.043, 0.337, 0.259);
const RULE = rgb(0.78, 0.8, 0.79);
const ZEBRA = rgb(0.95, 0.965, 0.96);
const MAX_APPENDIX_BYTES = 40 * 1024 * 1024;
const MAX_PAGES_PER_PDF = 5;

type Fonts = { regular: PDFFont; bold: PDFFont };

export function makeSanitizer(font: PDFFont) {
  const cache = new Map<string, string>();
  return (text: string): string =>
    Array.from(text.replace(/[\r\n\t]+/g, " "))
      .map((ch) => {
        const hit = cache.get(ch);
        if (hit !== undefined) return hit;
        let out = ch;
        try {
          font.encodeText(ch);
        } catch {
          out = ch === "✓" ? "x" : ""; // drop emoji etc.
        }
        cache.set(ch, out);
        return out;
      })
      .join("")
      .replace(/ {2,}/g, " ");
}

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const tryLine = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(tryLine, size) <= width) {
      line = tryLine;
      continue;
    }
    if (line) lines.push(line);
    // Break a single very long word.
    let rest = word;
    while (font.widthOfTextAtSize(rest, size) > width) {
      let i = rest.length;
      while (i > 1 && font.widthOfTextAtSize(rest.slice(0, i), size) > width) i--;
      lines.push(rest.slice(0, i));
      rest = rest.slice(i);
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

class Writer {
  pdf: PDFDocument;
  fonts: Fonts;
  safe: (s: string) => string;
  page!: PDFPage;
  y = 0;
  banner: string;

  constructor(pdf: PDFDocument, fonts: Fonts, banner: string) {
    this.pdf = pdf;
    this.fonts = fonts;
    this.safe = makeSanitizer(fonts.regular);
    this.banner = banner;
  }

  newPage() {
    this.page = this.pdf.addPage([PAGE_W, PAGE_H]);
    // Banner on every page: this is not a government form.
    const text = this.safe(this.banner.toUpperCase());
    const size = 9.5;
    const w = this.fonts.bold.widthOfTextAtSize(text, size);
    this.page.drawRectangle({ x: M, y: PAGE_H - M - 22, width: PAGE_W - 2 * M, height: 22, borderColor: INK, borderWidth: 1.2 });
    this.page.drawText(text, { x: (PAGE_W - w) / 2, y: PAGE_H - M - 15, size, font: this.fonts.bold, color: INK });
    this.y = PAGE_H - M - 46;
  }

  ensure(height: number) {
    if (this.y - height < M + 40) this.newPage();
  }

  text(s: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number } = {}) {
    const size = opts.size ?? 11;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    const x = opts.x ?? M;
    const lines = wrap(this.safe(s), font, size, opts.width ?? PAGE_W - M - x);
    for (const line of lines) {
      this.ensure(size * 1.4);
      this.page.drawText(line, { x, y: this.y - size, size, font, color: opts.color ?? INK });
      this.y -= size * 1.4;
    }
    this.y -= opts.gap ?? 0;
  }

  /** Section heading kept on the same page as at least `keep` points of what follows. */
  heading(s: string, keep = 90) {
    this.ensure(13 * 1.4 + keep);
    this.text(s, { size: 13, bold: true, gap: 4 });
  }

  rule(gap = 10) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: PAGE_W - M, y: this.y }, thickness: 0.8, color: RULE });
    this.y -= gap;
  }

  /** Table with wrapping cells; repeats the header on each new page. */
  table(columns: { label: string; width: number; align?: "right" }[], rows: string[][], opts: { totalRow?: string[] } = {}) {
    const size = 10;
    const pad = 5;
    const lineH = size * 1.3;
    const drawHeader = () => {
      this.ensure(lineH + pad * 2 + 4);
      this.page.drawRectangle({ x: M, y: this.y - (lineH + pad * 2), width: PAGE_W - 2 * M, height: lineH + pad * 2, color: BRAND });
      let x = M;
      for (const col of columns) {
        const label = this.safe(col.label);
        const tx = col.align === "right" ? x + col.width - pad - this.fonts.bold.widthOfTextAtSize(label, size) : x + pad;
        this.page.drawText(label, { x: tx, y: this.y - pad - size, size, font: this.fonts.bold, color: rgb(1, 1, 1) });
        x += col.width;
      }
      this.y -= lineH + pad * 2;
    };
    drawHeader();
    const all = opts.totalRow ? [...rows, opts.totalRow] : rows;
    all.forEach((row, i) => {
      const isTotal = !!opts.totalRow && i === all.length - 1;
      const font = isTotal ? this.fonts.bold : this.fonts.regular;
      const cells = row.map((cell, c) => wrap(this.safe(cell), font, size, columns[c].width - pad * 2));
      const h = Math.max(...cells.map((l) => l.length)) * lineH + pad * 2;
      if (this.y - h < M + 40) {
        this.newPage();
        drawHeader();
      }
      if (i % 2 === 1 && !isTotal) {
        this.page.drawRectangle({ x: M, y: this.y - h, width: PAGE_W - 2 * M, height: h, color: ZEBRA });
      }
      if (isTotal) {
        this.page.drawLine({ start: { x: M, y: this.y }, end: { x: PAGE_W - M, y: this.y }, thickness: 1.2, color: INK });
      }
      let x = M;
      cells.forEach((lines, c) => {
        lines.forEach((line, li) => {
          const col = columns[c];
          const tx = col.align === "right" ? x + col.width - pad - font.widthOfTextAtSize(line, size) : x + pad;
          this.page.drawText(line, { x: tx, y: this.y - pad - size - li * lineH, size, font, color: INK });
        });
        x += columns[c].width;
      });
      this.y -= h;
      this.page.drawLine({ start: { x: M, y: this.y }, end: { x: PAGE_W - M, y: this.y }, thickness: 0.5, color: RULE });
    });
    this.y -= 14;
  }
}

export async function buildPacket(input: PacketInput): Promise<Uint8Array> {
  const { t, intl, month } = input;
  const pdf = await PDFDocument.create();
  const fonts = { regular: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const monthLabel = formatMonth(month, intl);
  const day = (d: Date) => formatDay(d, intl, { weekday: undefined, month: "short", year: "numeric" });
  const yesNo = (b: boolean) => (b ? t("packet.yes") : t("packet.no"));

  pdf.setTitle(`${t("packet.heading")} — ${monthLabel}`);
  pdf.setSubject(t("packet.banner"));
  pdf.setAuthor(input.name || input.email);
  pdf.setCreator("KeepCover");
  pdf.setProducer("KeepCover (pdf-lib)");
  pdf.setCreationDate(new Date());

  const w = new Writer(pdf, fonts, t("packet.banner"));
  w.newPage();

  // ---- Title ----
  w.text(t("packet.heading"), { size: 20, bold: true, color: BRAND });
  w.text(t("packet.subheading", { month: monthLabel }), { size: 13, color: MUTED, gap: 8 });

  // ---- Member details (two-column key/value) ----
  const details: [string, string][] = [
    [t("packet.name"), input.name || "—"],
    [t("packet.email"), input.email],
    [t("packet.state"), input.stateName || "—"],
    [t("packet.month"), monthLabel],
    [t("packet.prepared"), day(input.preparedOn)],
  ];
  for (const [k, v] of details) {
    const y = w.y;
    w.text(`${k}:`, { bold: true, size: 11 });
    const after = w.y;
    w.y = y;
    w.text(v, { x: M + 130, size: 11 });
    w.y = Math.min(w.y, after);
  }
  w.y -= 8;

  // ---- Summary boxes ----
  const total = totalHours(input.entries);
  const boxes: [string, string][] = [
    [t("packet.total"), formatHours(total, intl)],
    [t("packet.target"), String(input.target)],
    [t("packet.status"), input.statusLabel],
  ];
  const boxW = (PAGE_W - 2 * M - 20) / 3;
  const boxH = 62;
  w.ensure(boxH + 10);
  boxes.forEach(([label, value], i) => {
    const x = M + i * (boxW + 10);
    w.page.drawRectangle({ x, y: w.y - boxH, width: boxW, height: boxH, borderColor: BRAND, borderWidth: 1.2 });
    w.page.drawText(w.safe(label), { x: x + 10, y: w.y - 18, size: 9.5, font: fonts.regular, color: MUTED });
    const valueSize = value.length > 12 ? 13 : 20;
    w.page.drawText(w.safe(value), { x: x + 10, y: w.y - 46, size: valueSize, font: fonts.bold, color: INK });
  });
  w.y -= boxH + 20;
  if (input.incomePath) w.text(t("packet.incomeAttestation"), { size: 11.5, bold: true, gap: 12 });

  // ---- Hours by type ----
  const byCat = hoursByCategory(input.entries).map((r) => [r.category, r.hours] as const);
  if (byCat.length) {
    w.heading(t("packet.byCategory"));
    w.table(
      [{ label: t("packet.colType"), width: 380 }, { label: t("packet.colHours"), width: PAGE_W - 2 * M - 380, align: "right" }],
      byCat.map(([c, h]) => [t(`categories.${c}`), formatHours(h, intl)]),
    );
  }

  // ---- Entries ----
  w.heading(t("packet.entries"));
  if (input.entries.length === 0) {
    w.text(t("packet.noEntries"), { color: MUTED, gap: 10 });
  } else {
    const cols = [
      { label: t("packet.colDate"), width: 92 },
      { label: t("packet.colType"), width: 112 },
      { label: t("packet.colHours"), width: 52, align: "right" as const },
      { label: t("packet.colNote"), width: 192 },
      { label: t("packet.colProof"), width: PAGE_W - 2 * M - 92 - 112 - 52 - 192 },
    ];
    w.table(
      cols,
      input.entries.map((e) => [
        day(e.date),
        t(`categories.${e.category}`),
        formatHours(e.hours, intl),
        e.enteredById ? [t("packet.navigatorEntered"), e.note].filter(Boolean).join(" ") : (e.note ?? ""),
        e.proofFileUrl ? t("packet.attached") : "—",
      ]),
      { totalRow: [t("packet.totalShort"), "", formatHours(total, intl), "", ""] },
    );
  }

  // ---- Exemptions ----
  w.heading(t("packet.exemptions"));
  if (input.exemptions.length === 0) {
    w.text(t("packet.noExemptions"), { color: MUTED, gap: 10 });
  } else {
    w.table(
      [
        { label: t("packet.colExemption"), width: 260 },
        { label: t("packet.colPaper"), width: 126 },
        { label: t("packet.colSent"), width: PAGE_W - 2 * M - 386 },
      ],
      input.exemptions.map((x) => [t(`exemptions.types.${x.type}`), yesNo(!!x.documentUrl), yesNo(!!x.sentToStateAt)]),
    );
  }

  // ---- Disclaimer page ----
  w.newPage();
  w.text(t("packet.disclaimerTitle"), { size: 18, bold: true, color: BRAND, gap: 10 });
  for (const key of ["packet.disclaimer1", "packet.disclaimer2", "packet.disclaimer3", "packet.disclaimer4"] as const) {
    w.text(t(key), { size: 12.5, gap: 10 });
  }

  // ---- Appendix: proof files ----
  const attachments: { key: string; caption: string }[] = [
    ...input.entries
      .filter((e) => e.proofFileUrl)
      .map((e) => ({
        key: e.proofFileUrl!,
        caption: t("packet.appendixEntry", {
          date: day(e.date),
          category: t(`categories.${e.category}`),
          hours: formatHours(e.hours, intl),
        }),
      })),
    ...input.exemptions
      .filter((x) => x.documentUrl)
      .map((x) => ({ key: x.documentUrl!, caption: t("packet.appendixExemption", { type: t(`exemptions.types.${x.type}`) }) })),
  ];

  let skipped = 0;
  let bytesUsed = 0;
  let appendixStarted = false;
  for (const a of attachments) {
    const meta = parseKey(a.key);
    const data = meta ? await readUpload(a.key) : null;
    if (!meta || !data || bytesUsed + data.length > MAX_APPENDIX_BYTES) {
      skipped++;
      continue;
    }
    try {
      const startAppendix = () => {
        w.newPage();
        if (!appendixStarted) {
          w.text(t("packet.appendixTitle"), { size: 16, bold: true, color: BRAND, gap: 4 });
          appendixStarted = true;
        }
        w.text(a.caption, { size: 11.5, bold: true, gap: 6 });
      };
      const boxTop = () => w.y;
      const fit = (iw: number, ih: number) => {
        const maxW = PAGE_W - 2 * M;
        const maxH = boxTop() - (M + 40);
        const s = Math.min(maxW / iw, maxH / ih, 1.5);
        return { width: iw * s, height: ih * s };
      };
      if (meta.contentType === "application/pdf") {
        const src = await PDFDocument.load(data, { updateMetadata: false });
        const count = Math.min(src.getPageCount(), MAX_PAGES_PER_PDF);
        const embedded = await pdf.embedPdf(data, Array.from({ length: count }, (_, i) => i));
        for (const ep of embedded) {
          startAppendix();
          const { width, height } = fit(ep.width, ep.height);
          w.page.drawRectangle({ x: M - 1, y: w.y - height - 1, width: width + 2, height: height + 2, borderColor: RULE, borderWidth: 1 });
          w.page.drawPage(ep, { x: M, y: w.y - height, width, height });
        }
      } else if (meta.contentType === "image/jpeg" || meta.contentType === "image/png") {
        const img = meta.contentType === "image/png" ? await pdf.embedPng(data) : await pdf.embedJpg(data);
        startAppendix();
        const { width, height } = fit(img.width, img.height);
        w.page.drawRectangle({ x: M - 1, y: w.y - height - 1, width: width + 2, height: height + 2, borderColor: RULE, borderWidth: 1 });
        w.page.drawImage(img, { x: M, y: w.y - height, width, height });
      } else {
        // WEBP can't be embedded by pdf-lib.
        skipped++;
        continue;
      }
      bytesUsed += data.length;
    } catch {
      skipped++; // encrypted or damaged file
    }
  }
  if (skipped > 0) {
    if (!appendixStarted) {
      w.newPage();
      w.text(t("packet.appendixTitle"), { size: 16, bold: true, color: BRAND, gap: 4 });
    } else {
      w.ensure(40);
      w.y -= 10;
    }
    w.text(t("packet.appendixSkipped", { count: skipped }), { color: MUTED });
  }

  // ---- Footers (need the final page count) ----
  const pages = pdf.getPages();
  const footLeft = w.safe(`KeepCover · ${input.name || input.email} · ${monthLabel}`);
  pages.forEach((p, i) => {
    const right = w.safe(t("packet.page", { n: i + 1, total: pages.length }));
    p.drawLine({ start: { x: M, y: M + 18 }, end: { x: PAGE_W - M, y: M + 18 }, thickness: 0.6, color: RULE });
    p.drawText(footLeft, { x: M, y: M + 4, size: 8.5, font: fonts.regular, color: MUTED });
    p.drawText(right, { x: PAGE_W - M - fonts.regular.widthOfTextAtSize(right, 8.5), y: M + 4, size: 8.5, font: fonts.regular, color: MUTED });
  });

  return pdf.save();
}

export function packetFileName(month: MonthKey) {
  return `keepcover-proof-packet-${month}.pdf`;
}

