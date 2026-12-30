import en from "@/locales/en.json";
import es from "@/locales/es.json";

export const locales = ["en", "es"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "kc_lang";

export type Messages = typeof en;

// es.json must have the same shape as en.json (checked at compile time here
// and by `npm run i18n:check`).
const dictionaries: Record<Locale, Messages> = { en, es };

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale];
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

/** BCP-47 tag used for Intl number/date formatting. */
export function intlLocale(locale: Locale): string {
  return locale === "es" ? "es-US" : "en-US";
}
