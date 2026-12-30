"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { intlLocale, type Locale, type Messages } from "./config";
import { createTranslator, type Translator } from "./translate";

type I18nContextValue = { locale: Locale; intl: string; t: Translator };

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ locale, intl: intlLocale(locale), t: createTranslator(messages) }),
    [locale, messages],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
