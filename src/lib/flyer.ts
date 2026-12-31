import "server-only";
// One-page printable flyer (US Letter) with the org's QR code and short link,
// for waiting rooms and food bank lines.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import type { Translator } from "@/lib/i18n/translate";
import { makeSanitizer, wrap } from "@/lib/packet";

const W = 612;
const H = 792;
const M = 54;
const BRAND = rgb(11 / 255, 86 / 255, 66 / 255);
const INK = rgb(0.1, 0.12, 0.11);
const MUTED = rgb(0.29, 0.33, 0.31);

export async function qrPng(text: string): Promise<Buffer> {
  return QRCode.toBuffer(text, { type: "png", errorCorrectionLevel: "M", margin: 2, width: 720, color: { dark: "#000000", light: "#ffffff" } });
}

export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
}

export async function buildFlyer(opts: { t: Translator; orgName: string; link: string; lang: string }): Promise<Uint8Array> {
  const { t } = opts;
  const pdf = await PDFDocument.create();
  pdf.setTitle(t("flyer.title"));
  pdf.setLanguage(opts.lang === "es" ? "es-US" : "en-US");
  pdf.setProducer("KeepCover");
  const page = pdf.addPage([W, H]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const clean = makeSanitizer(regular);

  const center = (text: string, y: number, size: number, font = regular, color = INK) => {
    const s = clean(text);
    page.drawText(s, { x: (W - font.widthOfTextAtSize(s, size)) / 2, y, size, font, color });
  };
  const centerWrapped = (text: string, y: number, size: number, font = regular, color = INK, width = W - 2 * M) => {
    for (const line of wrap(clean(text), font, size, width)) {
      center(line, y, size, font, color);
      y -= size * 1.25;
    }
    return y;
  };

  // Brand band
  page.drawRectangle({ x: 0, y: H - 84, width: W, height: 84, color: BRAND });
  page.drawText("KeepCover", { x: M, y: H - 52, size: 30, font: bold, color: rgb(1, 1, 1) });
  page.drawText(clean(t("flyer.tagline")), { x: M, y: H - 72, size: 13, font: regular, color: rgb(1, 1, 1) });

  let y = H - 132;
  y = centerWrapped(t("flyer.headline"), y, 30, bold);
  y = centerWrapped(t("flyer.sub"), y - 6, 15, regular, MUTED);

  // QR code
  const qr = await pdf.embedPng(await qrPng(opts.link));
  const size = 216;
  const qrTop = y - 12;
  page.drawImage(qr, { x: (W - size) / 2, y: qrTop - size, width: size, height: size });
  y = qrTop - size - 22;
  center(t("flyer.scan"), y, 15, bold);
  y -= 22;
  const short = opts.link.replace(/^https?:\/\//, "");
  center(`${t("flyer.orType")} ${short}`, y, 14, regular, INK);

  // Steps
  y -= 38;
  const steps = [t("flyer.step1"), t("flyer.step2"), t("flyer.step3")];
  const boxX = M + 18;
  const textW = W - 2 * M - 80;
  for (const [i, step] of steps.entries()) {
    page.drawCircle({ x: boxX + 12, y: y + 5, size: 13, color: BRAND });
    const n = String(i + 1);
    page.drawText(n, { x: boxX + 12 - bold.widthOfTextAtSize(n, 14) / 2, y: y, size: 14, font: bold, color: rgb(1, 1, 1) });
    for (const line of wrap(clean(step), regular, 15, textW)) {
      page.drawText(line, { x: boxX + 36, y, size: 15, font: regular, color: INK });
      y -= 19;
    }
    y -= 10;
  }

  // Who offers it + privacy
  y -= 4;
  y = centerWrapped(t("flyer.offeredBy", { org: opts.orgName }), y, 14, bold);
  y = centerWrapped(t("flyer.free"), y - 2, 12, regular, MUTED);

  // Footer disclaimer
  page.drawLine({ start: { x: M, y: 74 }, end: { x: W - M, y: 74 }, thickness: 0.75, color: MUTED });
  let fy = 58;
  for (const line of wrap(clean(t("footer.disclaimer")), regular, 10, W - 2 * M)) {
    center(line, fy, 10, regular, MUTED);
    fy -= 13;
  }
  void y;
  return pdf.save();
}
