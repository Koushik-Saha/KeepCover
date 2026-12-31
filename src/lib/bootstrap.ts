import "server-only";
import { prisma } from "@/lib/db";
import { isValidEmail } from "@/lib/validation";

/**
 * On server start: make sure every address in ADMIN_EMAILS (comma-separated)
 * has an admin account, so a fresh deploy needs no SQL. Existing accounts
 * are promoted; new ones are created and can sign in with a magic link.
 */
export async function ensureAdmins(): Promise<void> {
  const emails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => isValidEmail(e));
  for (const email of emails) {
    try {
      const u = await prisma.user.upsert({
        where: { email },
        create: { email, role: "admin", remindersEnabled: false },
        update: { role: "admin" },
        select: { id: true },
      });
      // Admins are staff: never also a member of an organization's member list.
      await prisma.consentRecord.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
      console.info(`[bootstrap] admin ready: ${email.replace(/^(.).*(@.*)$/, "$1***$2")}`);
    } catch (err) {
      console.error(`[bootstrap] could not set up admin: ${(err as Error).message}`);
    }
  }
}
