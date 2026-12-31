"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { parseForm, schemas } from "@/lib/schemas";
import { getCurrentUser } from "@/lib/session";

export async function setLocaleAction(formData: FormData) {
  const r = parseForm(schemas.setLocale, formData);
  if (!r.ok) return;
  const { locale } = r.data;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: false,
  });
  const user = await getCurrentUser();
  if (user) {
    await prisma.user.update({ where: { id: user.id }, data: { preferredLanguage: locale } });
  }
  revalidatePath("/", "layout");
}
