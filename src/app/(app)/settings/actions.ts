"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActiveConsent, revokeConsent } from "@/lib/access";
import { prisma } from "@/lib/db";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";
import { requireUser } from "@/lib/session";
import { deleteUserUploads } from "@/lib/storage";
import { normalizePhone } from "@/lib/validation";
import { currentMonth } from "@/lib/dates";
import { syncDeadline } from "@/lib/deadlines";
import { isStateCode, monthlyTargetFor, type StateCode } from "@/lib/state-rules";
import { isLocale as isLang } from "@/lib/i18n/config";
import { isValidEmail } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";
import { env } from "@/lib/env";
import { deliverEmail } from "@/lib/reminders/deliver";
import { stopLinks } from "@/lib/reminders/engine";
import { helperIntro } from "@/lib/reminders/templates";
import { todayISO, monthOf } from "@/lib/dates";

export async function saveSettingsAction(formData: FormData) {
  const user = await requireUser();
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const language = formData.get("language");
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const state = String(formData.get("state") ?? "");
  const weeklyRaw = String(formData.get("weeklyHours") ?? "").trim().replace(",", ".");
  const weekly = weeklyRaw === "" ? null : Number(weeklyRaw);

  let phone: string | null = null;
  if (phoneRaw) {
    phone = normalizePhone(phoneRaw);
    if (!phone) redirect("/settings?error=phone");
  }

  if (weekly !== null && (!Number.isFinite(weekly) || weekly < 0 || weekly > 100)) redirect("/settings?error=weekly");
  const stateChanged = isStateCode(state) && state !== user.state;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      phone,
      // Text reminders need a phone number.
      ...(phone ? {} : { smsRemindersEnabled: false }),
      name: name || null,
      usualWeeklyHours: weekly,
      ...(isStateCode(state) ? { state, monthlyTarget: monthlyTargetFor(state) } : {}),
      ...(isLocale(language) ? { preferredLanguage: language } : {}),
    },
  });
  if (stateChanged) {
    await prisma.deadline.updateMany({
      where: { userId: user.id, month: currentMonth(), status: { not: "submitted" } },
      data: { requiredHours: monthlyTargetFor(state as StateCode) },
    });
    await syncDeadline(user.id);
  }
  if (isLocale(language)) {
    (await cookies()).set(LOCALE_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

export async function joinOrgAction(formData: FormData) {
  const user = await requireUser();
  const organizationId = String(formData.get("organizationId") ?? "");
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
  await revokeConsent(user.id);
  await prisma.membership.deleteMany({ where: { userId: user.id } });
  revalidatePath("/settings");
  redirect("/settings?saved=1#org");
}

export async function setConsentAction(formData: FormData) {
  const user = await requireUser();
  const grant = formData.get("grant") === "1";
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
  if (String(formData.get("confirm") ?? "") !== "DELETE") redirect("/settings?error=delete#data");
  await deleteUserUploads(user.id);
  // Cascades remove entries, exemptions, deadlines, reminders, consents, sessions.
  await prisma.user.delete({ where: { id: user.id } });
  (await cookies()).delete("next-auth.session-token");
  (await cookies()).delete("__Secure-next-auth.session-token");
  redirect("/");
}

/** Reminder switches. Saved immediately, so turning reminders off stops the very next run. */
export async function saveRemindersAction(formData: FormData) {
  const user = await requireUser();
  const remindersEnabled = formData.get("reminders") === "on";
  const sms = formData.get("sms") === "on";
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
  const name = String(formData.get("helperName") ?? "").trim().slice(0, 60);
  const email = String(formData.get("helperEmail") ?? "").trim().toLowerCase();
  const memberLabel = String(formData.get("memberLabel") ?? "").trim().slice(0, 60);
  const language = formData.get("helperLanguage");
  const consent = formData.get("helperConsent") === "on";

  const fail = (key: string) => redirect(`/settings?helperError=${key}#helper`);
  if (!name) fail("name");
  if (!isValidEmail(email)) fail("email");
  if (email === user.email.toLowerCase()) fail("self");
  if (!memberLabel) fail("memberLabel");
  if (!consent) fail("consent");
  // Each add sends an email to an address the member typed: keep it from being used to spam.
  if (!rateLimit(`helper-add:${user.id}`, 3, 24 * 60 * 60 * 1000)) fail("limit");

  const now = new Date();
  await prisma.trustedHelper.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
  const helper = await prisma.trustedHelper.create({
    data: {
      userId: user.id,
      name,
      email,
      memberLabel,
      language: isLang(language) ? language : user.preferredLanguage,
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
  await prisma.trustedHelper.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  revalidatePath("/settings");
  redirect("/settings?helper=removed#helper");
}
