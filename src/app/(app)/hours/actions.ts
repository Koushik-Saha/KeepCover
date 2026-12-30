"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { dateToDay, monthOf } from "@/lib/dates";
import { deleteEntry } from "@/lib/entries";
import { requireUser } from "@/lib/session";

export async function deleteEntryAction(formData: FormData) {
  const user = await requireUser();
  const entry = await deleteEntry(user.id, String(formData.get("id") ?? ""));
  revalidatePath("/dashboard");
  revalidatePath("/hours");
  if (!entry) redirect("/hours");
  redirect(`/hours?month=${monthOf(dateToDay(entry.date))}&deleted=1`);
}
