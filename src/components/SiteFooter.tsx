import Link from "next/link";
import type { Translator } from "@/lib/i18n/translate";

export function SiteFooter({ t }: { t: Translator }) {
  const links = [
    { href: "/privacy", label: t("footerLinks.privacy") },
    { href: "/terms", label: t("footerLinks.terms") },
    { href: "/security", label: t("footerLinks.security") },
    { href: "/delete-data", label: t("footerLinks.delete") },
    { href: "/pilot", label: t("footerLinks.orgs") },
  ];
  return (
    <footer className="mx-auto max-w-2xl px-4 pb-28 pt-6 text-base text-ink-muted print:pb-0">
      <p className="font-semibold text-ink">{t("footer.disclaimer")}</p>
      <p className="mt-2">{t("footer.privacy")}</p>
      <nav aria-label={t("footerLinks.label")} className="mt-3 print:hidden">
        <ul className="flex flex-wrap gap-x-1 gap-y-1">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} prefetch={false} className="inline-flex min-h-tap items-center px-2 font-semibold text-brand-800 underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
