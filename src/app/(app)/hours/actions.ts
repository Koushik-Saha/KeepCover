"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { dateToDay, monthOf } from "@/lib/dates";
import { deleteEntry } from "@/lib/entries";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function deleteEntryAction(formData: FormData) {
  const user = await requireUser();
  const r = parseForm(schemas.idOnly, formData);
  if (!r.ok || !limit("entryWrite", user.id)) redirect("/hours");
  const entry = await deleteEntry(user.id, r.data.id);
  revalidatePath("/dashboard");
  revalidatePath("/hours");
  if (!entry) redirect("/hours");
  redirect(`/hours?month=${monthOf(dateToDay(entry.date))}&deleted=1`);
}
