"use server";

import { revalidatePath } from "next/cache";
import { setSubmitted } from "@/lib/deadlines";
import { parseForm, schemas } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function toggleSubmittedAction(formData: FormData) {
  const user = await requireUser();
  const r = parseForm(schemas.submitted, formData);
  if (!r.ok) return;
  await setSubmitted(user.id, r.data.month, r.data.submitted);
  revalidatePath("/dashboard");
}
