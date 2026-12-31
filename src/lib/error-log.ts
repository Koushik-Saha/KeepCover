import "server-only";
import type { ErrorSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { fingerprint, scrub } from "@/lib/error-scrub";

export const ERROR_RETENTION_DAYS = 30;
let lastPrune = 0;

/**
 * Record an error for the admin "Error log". Never throws: logging must not
 * break the request it describes. Also prints a scrubbed line to the server log.
 */
export async function logError(opts: { source: ErrorSource; where: string; error: unknown; digest?: string | null }): Promise<void> {
  try {
    const raw = opts.error instanceof Error ? `${opts.error.name}: ${opts.error.message}` : String(opts.error);
    const message = scrub(raw) || "Unknown error";
    const where = scrub(opts.where).slice(0, 200);
    const fp = fingerprint(opts.source, where, message);
    const now = new Date();
    console.error(`[error] ${opts.source} ${where}: ${message}`);
    await prisma.errorLog.upsert({
      where: { fingerprint: fp },
      create: { source: opts.source, where, message, digest: opts.digest?.slice(0, 64) ?? null, fingerprint: fp },
      update: { count: { increment: 1 }, lastSeenAt: now, digest: opts.digest?.slice(0, 64) ?? undefined },
    });
    if (now.getTime() - lastPrune > 6 * 60 * 60 * 1000) {
      lastPrune = now.getTime();
      await pruneErrors(now);
    }
  } catch (err) {
    console.error(`[error-log] could not record error: ${(err as Error).message}`);
  }
}

export async function pruneErrors(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - ERROR_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const r = await prisma.errorLog.deleteMany({ where: { lastSeenAt: { lt: cutoff } } });
  return r.count;
}
