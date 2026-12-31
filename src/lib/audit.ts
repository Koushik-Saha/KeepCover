import "server-only";
import type { AuditAction } from "@prisma/client";
import { prisma } from "@/lib/db";

/**
 * Append one audit row. Awaited on purpose: if the log can't be written, the
 * view fails rather than happening unrecorded.
 */
export async function audit(entry: {
  actorId: string | null;
  action: AuditAction;
  organizationId?: string | null;
  memberId?: string | null;
  detail?: string | null;
}) {
  await prisma.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      organizationId: entry.organizationId ?? null,
      memberId: entry.memberId ?? null,
      detail: entry.detail ? entry.detail.slice(0, 200) : null,
    },
  });
}
