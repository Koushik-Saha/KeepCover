"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActiveConsent, revokeConsent } from "@/lib/access";
import { prisma } from "@/lib/db";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/session";
import { deleteUserUploads } from "@/lib/storage";
import { currentMonth } from "@/lib/dates";
import { syncDeadline } from "@/lib/deadlines";
import { monthlyTargetFor, type StateCode } from "@/lib/state-rules";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { env } from "@/lib/env";
import { deliverEmail } from "@/lib/reminders/deliver";
import { stopLinks } from "@/lib/reminders/engine";
import { helperIntro } from "@/lib/reminders/templates";
import { todayISO, monthOf } from "@/lib/dates";

export async function saveSettingsAction(formData: FormData) {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  const r = parseForm(schemas.settings, formData);
  if (!r.ok) redirect(`/settings?error=${r.field === "phone" ? "phone" : "weekly"}`);
  const { phone, name, weeklyHours: weekly, incomePath, renewalMonth } = r.data;
  const state = r.data.state as StateCode | "";
  const language = r.data.language as Locale | "";
  const stateChanged = !!state && state !== user.state;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      phone,
      // Text reminders need a phone number.
      ...(phone ? {} : { smsRemindersEnabled: false }),
      name: name || null,
      usualWeeklyHours: weekly,
      // Income/renewal fields only exist on the member form; don't clear them for staff.
      ...(user.role === "member" ? { incomePath, renewalMonth } : {}),
      ...(state ? { state, monthlyTarget: monthlyTargetFor(state) } : {}),
      ...(language ? { preferredLanguage: language } : {}),
    },
  });
  if (stateChanged) {
    await prisma.deadline.updateMany({
      where: { userId: user.id, month: currentMonth(), status: { not: "submitted" } },
      data: { requiredHours: monthlyTargetFor(state as StateCode) },
    });
    await syncDeadline(user.id);
  }
  if (language) {
    (await cookies()).set(LOCALE_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

export async function joinOrgAction(formData: FormData) {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  // Navigators/admins are placed in an org by an admin only — never self-serve,
  // or a navigator could move themselves into another org and see its members.
  if (user.role !== "member") redirect("/settings");
  const r = parseForm(schemas.joinOrg, formData);
  const organizationId = r.ok ? r.data.organizationId : "";
  const org = organizationId ? await prisma.organization.findUnique({ where: { id: organizationId } }) : null;
  if (!org) redirect("/settings#org");

  if (user.membership?.organizationId !== org.id) {
    // Consent was given to the old organization only.
    await revokeConsent(user.id);
    await prisma.membership.upsert({
      where: { userId: user.id },
      create: { userId: user.id, organizationId: org.id },
      update: { organizationId: org.id },
    });
  }
  revalidatePath("/settings");
  redirect("/settings?saved=1#org");
}

export async function leaveOrgAction() {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  if (user.role !== "member") redirect("/settings");
  await revokeConsent(user.id);
  await prisma.membership.deleteMany({ where: { userId: user.id } });
  revalidatePath("/settings");
  redirect("/settings?saved=1#org");
}

export async function setConsentAction(formData: FormData) {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  if (user.role !== "member") redirect("/settings");
  const r = parseForm(schemas.consent, formData);
  const grant = r.ok && r.data.grant;
  if (grant) {
    const orgId = user.membership?.organizationId;
    if (!orgId) redirect("/settings#consent");
    const active = await getActiveConsent(user.id);
    if (!active || active.organizationId !== orgId) {
      await revokeConsent(user.id);
      await prisma.consentRecord.create({
        data: { userId: user.id, organizationId: orgId, navigatorAccessGranted: true, grantedAt: new Date() },
      });
    }
  } else {
    await revokeConsent(user.id);
  }
  revalidatePath("/settings");
  redirect("/settings?saved=1#consent");
}

export async function deleteAccountAction(formData: FormData) {
  const user = await requireUser();
  // Admins are removed by another admin, so an org is never left without one by accident.
  if (user.role === "admin") redirect("/delete-data");
  if (!parseForm(schemas.deleteAccount, formData).ok) redirect("/delete-data?confirm=1");
  await deleteUserUploads(user.id);
  // Cascades remove entries, exemptions, deadlines, reminders, helpers, consents, sessions.
  await prisma.user.delete({ where: { id: user.id } });
  (await cookies()).delete("next-auth.session-token");
  (await cookies()).delete("__Secure-next-auth.session-token");
  redirect("/delete-data?done=1");
}

/** Reminder switches. Saved immediately, so turning reminders off stops the very next run. */
export async function saveRemindersAction(formData: FormData) {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  const r = parseForm(schemas.reminders, formData);
  const remindersEnabled = r.ok && r.data.reminders;
  const sms = r.ok && r.data.sms;
  await prisma.user.update({
    where: { id: user.id },
    data: { remindersEnabled, smsRemindersEnabled: remindersEnabled && sms && !!user.phone },
  });
  revalidatePath("/settings");
  redirect("/settings?saved=1#reminders");
}

/** Add (or replace) the one trusted helper. Requires the member's explicit consent checkbox. */
export async function addHelperAction(formData: FormData) {
  const user = await requireUser();
  if (user.role !== "member") redirect("/settings");
  const fail = (key: string) => redirect(`/settings?helperError=${key}#helper`);
  const r = parseForm(schemas.addHelper, formData);
  if (!r.ok) {
    const byField: Record<string, string> = { helperName: "name", helperEmail: "email", memberLabel: "memberLabel", helperConsent: "consent" };
    return fail(byField[r.field] ?? "name");
  }
  const { helperName: name, helperEmail: email, memberLabel } = r.data;
  const language = r.data.helperLanguage as Locale | "";
  if (email === user.email.toLowerCase()) fail("self");
  // Each add sends an email to an address the member typed: keep it from being used to spam.
  if (!limit("helperAdd", user.id)) fail("limit");

  const now = new Date();
  await prisma.trustedHelper.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
  const helper = await prisma.trustedHelper.create({
    data: {
      userId: user.id,
      name,
      email,
      memberLabel,
      language: language || user.preferredLanguage,
      consentGivenAt: now,
    },
  });

  const stop = stopLinks("h", helper.id);
  const today = todayISO();
  await deliverEmail(
    { userId: user.id, type: "helper_intro", month: monthOf(today), eventKey: `helper:${today}`, recipient: "helper", helperId: helper.id },
    helper.email,
    helper.language,
    helperIntro(helper.memberLabel, helper.language, { appUrl: env.appUrl, stopUrl: stop.page }),
    { oneClickStopUrl: stop.oneClick },
  );
  revalidatePath("/settings");
  redirect("/settings?helper=added#helper");
}

/** Remove the helper. Takes effect at once: no further copies are sent. */
export async function removeHelperAction() {
  const user = await requireUser();
  if (!limit("settingsWrite", user.id)) redirect("/settings");
  await prisma.trustedHelper.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  revalidatePath("/settings");
  redirect("/settings?helper=removed#helper");
}
