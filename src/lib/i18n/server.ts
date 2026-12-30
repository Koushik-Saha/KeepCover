import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getCurrentUser } from "@/lib/session";
import { defaultLocale, getMessages, intlLocale, isLocale, LOCALE_COOKIE, type Locale } from "./config";
import { createTranslator } from "./translate";

function fromAcceptLanguage(header: string | null): Locale | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const tag = part.split(";")[0].trim().toLowerCase();
    const base = tag.split("-")[0];
    if (isLocale(base)) return base;
  }
  return null;
}

/**
 * Locale priority: signed-in user's saved preference, then the language
 * cookie, then the browser's Accept-Language header, then English.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const user = await getCurrentUser();
  if (user) return user.preferredLanguage;
  const cookieValue = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookieValue)) return cookieValue;
  return fromAcceptLanguage((await headers()).get("accept-language")) ?? defaultLocale;
});

export async function getI18n() {
  const locale = await getLocale();
  const messages = getMessages(locale);
  return { locale, intl: intlLocale(locale), messages, t: createTranslator(messages) };
}
