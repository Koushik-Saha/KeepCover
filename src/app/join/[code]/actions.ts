"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActiveConsent, revokeConsent } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { findOrgByCode, normalizeJoinCode } from "@/lib/org";
import { headers } from "next/headers";
import { ipFrom, limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function joinWithCodeAction(formData: FormData) {
  const user = await requireUser();
  const r = parseForm(schemas.joinCode, formData);
  const code = r.ok ? normalizeJoinCode(r.data.code) : null;
  if (!limit("joinCodeIp", ipFrom(await headers()))) redirect(`/join/${code ?? "x"}`);
  const org = code ? await findOrgByCode(code) : null;
  if (!org || user.role !== "member") redirect(`/join/${code ?? "x"}`);
  const share = r.ok && r.data.share;

  if (user.membership?.organizationId !== org.id) {
    await revokeConsent(user.id); // consent was for the old org only
    await prisma.membership.upsert({
      where: { userId: user.id },
      create: { userId: user.id, organizationId: org.id, joinedVia: "link" },
      update: { organizationId: org.id, joinedVia: "link", createdAt: new Date() },
    });
    await audit({ actorId: user.id, action: "member_joined", organizationId: org.id, memberId: user.id });
  }
  if (share) {
    const active = await getActiveConsent(user.id);
    if (active?.organizationId !== org.id) {
      await revokeConsent(user.id);
      await prisma.consentRecord.create({
        data: { userId: user.id, organizationId: org.id, navigatorAccessGranted: true, grantedAt: new Date() },
      });
    }
  }
  revalidatePath("/", "layout");
  redirect(user.onboardedAt ? `/dashboard?joined=${share ? "share" : "join"}` : "/onboarding");
}
