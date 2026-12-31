"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canNavigatorView } from "@/lib/access";
import { audit } from "@/lib/audit";
import { createEntry } from "@/lib/entries";
import { requireNavigator } from "@/lib/navigator";
import { limit } from "@/lib/rate-limit";
import { sendReminderNow } from "@/lib/reminders/engine";
import { parseForm, schemas } from "@/lib/schemas";

// Every action re-checks org + consent: a member who stopped sharing a
// second ago is protected even if the navigator's page is still open.
async function guard(formData: FormData) {
  const { viewer, org } = await requireNavigator();
  const r = parseForm(schemas.navigatorMember, formData);
  const memberId = r.ok ? r.data.memberId : "";
  if (!org || !memberId || !(await canNavigatorView(viewer, memberId))) redirect("/navigator?gone=1");
  if (!limit("navigatorWrite", viewer.id)) redirect(`/navigator/members/${memberId}?logError=form.rate#log`);
  return { viewer, org, memberId };
}

export async function sendReminderAction(formData: FormData) {
  const { viewer, org, memberId } = await guard(formData);
  const { result, type } = await sendReminderNow(memberId);
  await audit({ actorId: viewer.id, action: "send_reminder", organizationId: org.id, memberId, detail: `${result}${type ? `:${type}` : ""}` });
  revalidatePath(`/navigator/members/${memberId}`);
  redirect(`/navigator/members/${memberId}?reminder=${result}#help`);
}

export async function logHoursForMemberAction(formData: FormData) {
  const { viewer, org, memberId } = await guard(formData);
  const form = new FormData();
  for (const k of ["date", "hours", "category", "note", "clientId"]) form.set(k, String(formData.get(k) ?? ""));
  const r = await createEntry(memberId, form, { enteredById: viewer.id });
  if (!r.ok) {
    const [field, key] = Object.entries(r.errors)[0] ?? ["form", "hours"];
    redirect(`/navigator/members/${memberId}?logError=${field}.${key}#log`);
  }
  await audit({
    actorId: viewer.id,
    action: "log_hours",
    organizationId: org.id,
    memberId,
    detail: `${r.entry.hours}h ${r.entry.category} ${r.entry.date.toISOString().slice(0, 10)}`,
  });
  revalidatePath(`/navigator/members/${memberId}`);
  redirect(`/navigator/members/${memberId}?logged=1#log`);
}
