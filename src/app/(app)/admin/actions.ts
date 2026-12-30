"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { OrgType, Role } from "@prisma/client";
import { revokeConsent } from "@/lib/access";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { isValidEmail } from "@/lib/validation";

const ORG_TYPES = Object.values(OrgType) as string[];
const ROLES = Object.values(Role) as string[];

export async function createOrgAction(formData: FormData) {
  await requireRole("admin");
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const type = String(formData.get("type") ?? "");
  const contactEmail = String(formData.get("contactEmail") ?? "").trim().toLowerCase();

  if (!name) redirect("/admin?error=name#orgs");
  if (!ORG_TYPES.includes(type)) redirect("/admin?error=type#orgs");
  if (!isValidEmail(contactEmail)) redirect("/admin?error=email#orgs");

  await prisma.organization.create({ data: { name, type: type as OrgType, contactEmail } });
  revalidatePath("/admin");
  redirect("/admin?created=1#orgs");
}

export async function updateUserAction(formData: FormData) {
  const admin = await requireRole("admin");
  const userId = String(formData.get("userId") ?? "");
  const role = String(formData.get("role") ?? "");
  const organizationId = String(formData.get("organizationId") ?? "");
  const q = String(formData.get("q") ?? "");
  const back = `/admin?q=${encodeURIComponent(q)}`;

  const target = await prisma.user.findUnique({ where: { id: userId }, include: { membership: true } });
  if (!target || !ROLES.includes(role)) redirect(`${back}#users`);
  if (target.id === admin.id && role !== admin.role) redirect(`${back}&error=self#users`);

  await prisma.user.update({ where: { id: target.id }, data: { role: role as Role } });

  const currentOrg = target.membership?.organizationId ?? "";
  if (organizationId !== currentOrg) {
    // Changing a member's org ends any consent they gave the old one.
    await revokeConsent(target.id);
    if (organizationId) {
      const org = await prisma.organization.findUnique({ where: { id: organizationId } });
      if (org) {
        await prisma.membership.upsert({
          where: { userId: target.id },
          create: { userId: target.id, organizationId: org.id },
          update: { organizationId: org.id },
        });
      }
    } else {
      await prisma.membership.deleteMany({ where: { userId: target.id } });
    }
  }
  revalidatePath("/admin");
  redirect(`${back}&updated=1#users`);
}
