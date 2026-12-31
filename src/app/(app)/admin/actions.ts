"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { revokeConsent } from "@/lib/access";
import { prisma } from "@/lib/db";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { requireRole } from "@/lib/session";
import { audit } from "@/lib/audit";
import { renderEmail, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { getI18n } from "@/lib/i18n/server";
import { deleteUserUploads } from "@/lib/storage";

/** Signed-in admin, within the admin write limit. */
async function requireAdmin() {
  const admin = await requireRole("admin");
  if (!limit("adminWrite", admin.id)) redirect("/admin");
  return admin;
}

export async function createOrgAction(formData: FormData) {
  await requireAdmin();
  const r = parseForm(schemas.createOrg, formData);
  if (!r.ok) redirect(`/admin?error=${({ name: "name", type: "type" } as Record<string, string>)[r.field] ?? "email"}#orgs`);
  const { name, type, contactEmail } = r.data;
  await prisma.organization.create({ data: { name, type, contactEmail } });
  revalidatePath("/admin");
  redirect("/admin?created=1#orgs");
}

export async function updateUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const r = parseForm(schemas.updateUser, formData);
  if (!r.ok) redirect("/admin#users");
  const { userId, role, organizationId, q } = r.data;
  const back = `/admin?q=${encodeURIComponent(q)}`;

  const target = await prisma.user.findUnique({ where: { id: userId }, include: { membership: true } });
  if (!target) redirect(`${back}#users`);
  if (target.id === admin.id && role !== admin.role) redirect(`${back}&error=self#users`);

  await prisma.user.update({ where: { id: target.id }, data: { role } });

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

/**
 * Invite a navigator: creates (or reuses) their account with the navigator
 * role in one organization and emails them how to sign in. A member account
 * is never turned into a navigator here, so member data and staff access stay apart.
 */
export async function inviteNavigatorAction(formData: FormData) {
  const admin = await requireAdmin();
  const fail = (key: string) => redirect(`/admin?error=${key}#invite`);
  const r = parseForm(schemas.inviteNavigator, formData);
  if (!r.ok) return fail(r.field === "email" ? "inviteEmail" : "inviteOrg");
  const { email, organizationId } = r.data;
  const org = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!org) fail("inviteOrg");

  const existing = await prisma.user.findUnique({ where: { email }, include: { membership: true } });
  if (existing?.role === "member") fail("memberAccount");
  if (existing?.role === "admin") fail("admin");
  if (existing?.role === "navigator" && existing.membership && existing.membership.organizationId !== org!.id) fail("otherOrg");

  const user =
    existing ??
    (await prisma.user.create({ data: { email, role: "navigator", remindersEnabled: false, preferredLanguage: admin.preferredLanguage } }));
  await prisma.membership.upsert({
    where: { userId: user.id },
    create: { userId: user.id, organizationId: org!.id, joinedVia: "admin" },
    update: { organizationId: org!.id, joinedVia: "admin" },
  });

  const { t, locale } = await getI18n();
  const subject = t("email.navInviteSubject", { org: org!.name });
  const { html, text } = renderEmail({
    lang: locale,
    heading: subject,
    paragraphs: [t("email.navInviteBody", { org: org!.name }), t("email.navInviteHow")],
    ctaLabel: t("email.navInviteButton"),
    ctaUrl: `${env.appUrl}/login`,
    footer: [t("footer.disclaimer")],
  });
  await sendEmail({ to: email, subject, html, text });
  await audit({ actorId: admin.id, action: "invite_navigator", organizationId: org!.id, detail: email });
  revalidatePath("/admin");
  redirect(`/admin?invited=${encodeURIComponent(email)}#invite`);
}

/** Remove a navigator from their org. Their sessions end, so access stops at once. */
export async function removeNavigatorAction(formData: FormData) {
  const admin = await requireAdmin();
  const r = parseForm(schemas.userIdOnly, formData);
  const target = r.ok ? await prisma.user.findUnique({ where: { id: r.data.userId }, include: { membership: true } }) : null;
  if (!target || target.role !== "navigator") redirect("/admin#invite");
  await prisma.membership.deleteMany({ where: { userId: target.id } });
  await prisma.session.deleteMany({ where: { userId: target.id } });
  await audit({ actorId: admin.id, action: "remove_navigator", organizationId: target.membership?.organizationId, detail: target.email });
  revalidatePath("/admin");
  redirect("/admin?removed=1#invite");
}

export async function setPilotStatusAction(formData: FormData) {
  await requireAdmin();
  const r = parseForm(schemas.pilotStatus, formData);
  if (!r.ok) redirect("/admin#pilots");
  await prisma.pilotRequest.updateMany({ where: { id: r.data.id }, data: { status: r.data.status } });
  revalidatePath("/admin");
  redirect("/admin?pilot=updated#pilots");
}

/** Turn an approved pilot request into an organization (once). */
export async function createOrgFromPilotAction(formData: FormData) {
  await requireAdmin();
  const r = parseForm(schemas.idOnly, formData);
  if (!r.ok) redirect("/admin#pilots");
  const id = r.data.id;
  const req = await prisma.pilotRequest.findUnique({ where: { id } });
  if (!req || req.organizationId) redirect("/admin#pilots");
  const org = await prisma.organization.create({ data: { name: req.orgName, type: req.orgType, contactEmail: req.contactEmail } });
  await prisma.pilotRequest.update({ where: { id }, data: { organizationId: org.id, status: "approved" } });
  revalidatePath("/admin");
  redirect("/admin?pilot=org#pilots");
}

export async function clearErrorsAction() {
  await requireAdmin();
  await prisma.errorLog.deleteMany({});
  revalidatePath("/admin");
  redirect("/admin/errors?cleared=1");
}

/**
 * Delete an account and all its data for a request that came by email or
 * phone (members can also do it themselves on /delete-data). The admin must
 * type the address. The audit log keeps that a deletion happened, not who.
 */
export async function deleteUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const r = parseForm(schemas.deleteUser, formData);
  if (!r.ok) redirect("/admin#users");
  const back = `/admin?q=${encodeURIComponent(r.data.q)}`;
  const target = await prisma.user.findUnique({ where: { id: r.data.userId }, include: { membership: true } });
  if (!target) redirect(`${back}#users`);
  if (target.id === admin.id) redirect(`${back}&error=deleteSelf#users`);
  if (r.data.confirm !== target.email.toLowerCase()) redirect(`${back}&error=deleteConfirm#users`);
  await deleteUserUploads(target.id);
  await prisma.user.delete({ where: { id: target.id } });
  await audit({ actorId: admin.id, action: "delete_account", organizationId: target.membership?.organizationId, detail: `role:${target.role}` });
  revalidatePath("/admin");
  redirect("/admin?deleted=1#users");
}
