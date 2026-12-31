import "server-only";
import type { Organization } from "@prisma/client";
import { requireRole, type CurrentUser } from "@/lib/session";

/**
 * Navigator (or admin) plus the one organization they work for. Everything a
 * navigator sees is scoped to `org.id`; there is no way to pick another org.
 */
export async function requireNavigator(): Promise<{ viewer: CurrentUser; org: Organization | null }> {
  const viewer = await requireRole("navigator", "admin");
  return { viewer, org: viewer.membership?.organization ?? null };
}
