import Link from "next/link";
import { setLocaleAction } from "@/app/actions";
import { SignOutButton } from "@/components/SignOutButton";
import type { Locale } from "@/lib/i18n/config";
import type { Translator } from "@/lib/i18n/translate";

export function SiteHeader({ t, locale, signedIn }: { t: Translator; locale: Locale; signedIn: boolean }) {
  const other: Locale = locale === "en" ? "es" : "en";
  return (
    <header className="bg-brand-700 text-white print:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-1">
        <Link
          href={signedIn ? "/dashboard" : "/"}
          className="flex min-h-tap items-center gap-2 text-xl font-extrabold text-white no-underline"
        >
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"
              fill="currentColor"
              fillOpacity=".2"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="m8.5 12 2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {t("common.appName")}
        </Link>
        <div className="flex items-center gap-1">
          {signedIn ? (
            <form action={setLocaleAction}>
              <input type="hidden" name="locale" value={other} />
              <button
                type="submit"
                lang={other}
                aria-label={t("common.switchToLabel")}
                className="min-h-tap rounded-lg border-2 border-white/70 px-3 font-semibold text-white hover:bg-brand-800"
              >
                {t("common.switchTo")}
              </button>
            </form>
          ) : (
            // A plain link: works without JavaScript and gives each language its own URL.
            <a
              href={`?lang=${other}`}
              hrefLang={other}
              lang={other}
              aria-label={t("common.switchToLabel")}
              className="flex min-h-tap items-center rounded-lg border-2 border-white/70 px-3 font-semibold text-white no-underline hover:bg-brand-800"
            >
              {t("common.switchTo")}
            </a>
          )}
          {signedIn ? (
            <SignOutButton label={t("common.signOut")} />
          ) : (
            <Link href="/login" className="flex min-h-tap items-center px-3 font-semibold text-white">
              {t("common.signIn")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
