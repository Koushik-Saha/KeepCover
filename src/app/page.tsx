import Link from "next/link";
import { redirect } from "next/navigation";
import { BulletList, lines } from "@/components/Prose";
import { PublicAnalytics } from "@/components/PublicAnalytics";
import { getI18n } from "@/lib/i18n/server";
import { publicMetadata } from "@/lib/seo";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/", title: t("landing.metaTitle"), description: t("landing.metaDescription"), locale, absoluteTitle: true });
}

const FAQ = ["1", "2", "3", "4", "5", "6", "7"] as const;

export default async function LandingPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "member" ? "/dashboard" : user.role === "admin" ? "/admin" : "/navigator");
  const { t } = await getI18n();

  const steps = [
    { title: t("landing.step1Title"), body: t("landing.step1Body") },
    { title: t("landing.step2Title"), body: t("landing.step2Body") },
    { title: t("landing.step3Title"), body: t("landing.step3Body") },
  ];

  return (
    <div className="space-y-6">
      <PublicAnalytics />
      <section className="card" aria-labelledby="hero">
        <h1 id="hero" className="text-3xl leading-tight sm:text-4xl">
          {t("landing.headline")}
        </h1>
        <p className="mt-3 text-lg">{t("landing.sub")}</p>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={t("landing.whoTitle")}>
          {lines(t("landing.chips")).map((c) => (
            <li key={c} className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-800">
              <span aria-hidden="true">✓ </span>
              {c}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-col gap-3">
          <Link href="/login" className="btn-primary w-full text-lg">
            {t("landing.ctaMember")}
          </Link>
          <Link href="/pilot" className="btn-secondary w-full">
            {t("landing.ctaOrg")}
          </Link>
          <Link href="/login" className="btn-link justify-center">
            {t("landing.haveAccount")}
          </Link>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="rule">
        <h2 id="rule">{t("landing.ruleTitle")}</h2>
        <p className="text-lg">{t("landing.ruleIntro")}</p>
        <BulletList text={t("landing.ruleList")} className="text-lg" />
        <p className="rounded-xl bg-warn-50 p-3 text-warn-800">{t("landing.ruleNote")}</p>
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="mb-3 px-1">
          {t("landing.stepsTitle")}
        </h2>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <li key={step.title} className="card flex gap-4">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xl font-bold text-white">
                {i + 1}
              </span>
              <div>
                <h3 className="text-lg font-bold">{step.title}</h3>
                <p className="mt-1">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card space-y-3" aria-labelledby="who">
        <h2 id="who">{t("landing.whoTitle")}</h2>
        <BulletList text={t("landing.whoList")} className="text-lg" />
      </section>

      <section className="card space-y-3 border-l-8 border-brand-700" aria-labelledby="orgs">
        <h2 id="orgs">{t("landing.orgTitle")}</h2>
        <p className="text-lg">{t("landing.orgBody")}</p>
        <Link href="/pilot" className="btn-secondary w-full">
          {t("landing.orgCta")}
        </Link>
      </section>

      <section className="card" aria-labelledby="faq">
        <h2 id="faq">{t("landing.faqTitle")}</h2>
        <div className="mt-3 divide-y divide-black/10">
          {FAQ.map((n) => (
            <details key={n} className="group py-1">
              <summary className="flex min-h-tap cursor-pointer items-center justify-between gap-3 text-lg font-semibold">
                {t(`landing.q${n}`)}
                <span aria-hidden="true" className="text-2xl transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="space-y-2 pb-3 text-lg">
                <p>{t(`landing.a${n}`)}</p>
                {n === "3" ? (
                  <>
                    <BulletList text={t("landing.a3List")} />
                    <p className="font-semibold">{t("landing.a3Never")}</p>
                    <Link href="/privacy" className="btn-link">
                      {t("landing.readPrivacy")}
                    </Link>
                  </>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="card space-y-3 text-center" aria-labelledby="final">
        <h2 id="final">{t("landing.finalTitle")}</h2>
        <Link href="/login" className="btn-primary w-full text-lg">
          {t("landing.ctaMember")}
        </Link>
      </section>
    </div>
  );
}
