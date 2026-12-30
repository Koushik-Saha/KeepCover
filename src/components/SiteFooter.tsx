import type { Translator } from "@/lib/i18n/translate";

export function SiteFooter({ t }: { t: Translator }) {
  return (
    <footer className="mx-auto max-w-2xl px-4 pb-28 pt-6 text-base text-ink-muted print:pb-0">
      <p className="font-semibold text-ink">{t("footer.disclaimer")}</p>
      <p className="mt-2">{t("footer.privacy")}</p>
    </footer>
  );
}
