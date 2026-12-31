import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

/**
 * Proof files live on local disk (a Docker volume in production) — no paid
 * object storage. They are never served statically: /api/files/<key> checks
 * who is asking before returning a file.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const;
type AllowedMime = keyof typeof EXT_BY_MIME;

const MIME_BY_EXT: Record<string, AllowedMime> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

const KEY_PATTERN = /^([a-z0-9]{10,40})\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

export type UploadError = "fileType" | "fileSize";

function root(): string {
  return path.resolve(env.uploadDir);
}

/** Detect the real file type from its first bytes (never trust the browser). */
function sniff(buf: Buffer): AllowedMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  if (buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

/** Returns null when no file was chosen. */
export function pickFile(value: FormDataEntryValue | null): File | null {
  if (!value || typeof value === "string") return null;
  if (value.size === 0) return null;
  return value;
}

export async function saveUpload(
  userId: string,
  file: File,
): Promise<{ ok: true; key: string } | { ok: false; error: UploadError }> {
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "fileSize" };
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniff(buf);
  if (!mime) return { ok: false, error: "fileType" };

  const key = `${userId}/${randomUUID()}.${EXT_BY_MIME[mime]}`;
  const dest = path.join(root(), key);
  await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
  await writeFile(dest, buf, { mode: 0o600 });
  return { ok: true, key };
}

export function parseKey(key: string): { ownerId: string; contentType: AllowedMime } | null {
  const match = KEY_PATTERN.exec(key);
  if (!match) return null;
  return { ownerId: match[1], contentType: MIME_BY_EXT[match[2]] };
}

export async function readUpload(key: string): Promise<Buffer | null> {
  if (!parseKey(key)) return null;
  try {
    return await readFile(path.join(root(), key));
  } catch {
    return null;
  }
}

export async function deleteUpload(key: string | null | undefined): Promise<void> {
  if (!key || !parseKey(key)) return;
  await unlink(path.join(root(), key)).catch(() => undefined);
}

export async function deleteUserUploads(userId: string): Promise<void> {
  if (!/^[a-z0-9]{10,40}$/.test(userId)) return;
  await rm(path.join(root(), userId), { recursive: true, force: true });
}

/** How long a signed file link works. Long enough for a page left open; short enough that a copied link soon dies. */
export const FILE_URL_TTL_SECONDS = 60 * 60;

function fileSig(key: string, viewerId: string, exp: number): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Missing required environment variable: NEXTAUTH_SECRET");
  return createHmac("sha256", secret).update(`kc-file:${key}:${viewerId}:${exp}`).digest("base64url");
}

/**
 * A signed, expiring link to a proof file for one viewer. The file route
 * checks the signature AND the viewer's session AND their right to see it,
 * so a copied link is useless to anyone else and stops working after an hour.
 */
export function fileUrl(key: string, viewerId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + FILE_URL_TTL_SECONDS;
  return `/api/files/${key}?exp=${exp}&sig=${fileSig(key, viewerId, exp)}`;
}

export function verifyFileUrl(key: string, viewerId: string, exp: string | null, sig: string | null, now = Date.now()): "ok" | "expired" | "bad" {
  if (!exp || !sig || !/^\d{9,11}$/.test(exp)) return "bad";
  const expected = Buffer.from(fileSig(key, viewerId, Number(exp)));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "bad";
  return Number(exp) * 1000 < now ? "expired" : "ok";
}
