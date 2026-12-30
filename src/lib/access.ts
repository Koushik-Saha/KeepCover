import "server-only";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";

/** The member's active consent record, if they are sharing right now. */
export function getActiveConsent(userId: string) {
  return prisma.consentRecord.findFirst({
    where: { userId, navigatorAccessGranted: true, revokedAt: null },
    orderBy: { createdAt: "desc" },
  });
}

/** Close any open consent (e.g. when a member leaves their organization). */
export async function revokeConsent(userId: string) {
  await prisma.consentRecord.updateMany({
    where: { userId, navigatorAccessGranted: true, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * A navigator may see a member's data only when:
 *  - the viewer is a navigator (or admin) linked to an organization,
 *  - the member belongs to that same organization, and
 *  - the member has an active consent granted to that organization.
 * Admins get no extra access to member data.
 */
export async function canNavigatorView(viewer: CurrentUser, memberId: string): Promise<boolean> {
  if (viewer.role !== "navigator" && viewer.role !== "admin") return false;
  const orgId = viewer.membership?.organizationId;
  if (!orgId) return false;
  const [membership, consent] = await Promise.all([
    prisma.membership.findUnique({ where: { userId: memberId } }),
    getActiveConsent(memberId),
  ]);
  return membership?.organizationId === orgId && consent?.organizationId === orgId;
}

/** IDs of members in an org who currently share with that org's navigators. */
export async function consentedMemberIds(organizationId: string): Promise<string[]> {
  const rows = await prisma.consentRecord.findMany({
    where: {
      organizationId,
      navigatorAccessGranted: true,
      revokedAt: null,
      user: { membership: { organizationId } },
    },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.map((r) => r.userId);
}
