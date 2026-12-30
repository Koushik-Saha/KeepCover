"use server";

import { revalidatePath } from "next/cache";
import { setSubmitted } from "@/lib/deadlines";
import { isMonthKey } from "@/lib/dates";
import { requireUser } from "@/lib/session";

export async function toggleSubmittedAction(formData: FormData) {
  const user = await requireUser();
  const month = String(formData.get("month") ?? "");
  if (!isMonthKey(month)) return;
  await setSubmitted(user.id, month, formData.get("submitted") === "1");
  revalidatePath("/dashboard");
}
