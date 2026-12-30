import "server-only";
import { prisma } from "@/lib/db";
import { verifyStopToken } from "./tokens";

/** Apply a stop link. Returns what was stopped, or null for a bad token. Idempotent. */
export async function applyStop(token: string | null): Promise<"m" | "h" | null> {
  const v = verifyStopToken(token);
  if (!v) return null;
  if (v.kind === "m") {
    await prisma.user.updateMany({ where: { id: v.id }, data: { remindersEnabled: false, smsRemindersEnabled: false } });
  } else {
    await prisma.trustedHelper.updateMany({ where: { id: v.id, helperOptedOutAt: null }, data: { helperOptedOutAt: new Date() } });
  }
  return v.kind;
}
