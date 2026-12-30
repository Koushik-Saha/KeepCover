import Link from "next/link";
import { redirect } from "next/navigation";
import { getI18n } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/session";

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
      <section className="card">
        <h1 className="text-3xl">{t("landing.headline")}</h1>
        <p className="mt-3 text-lg">{t("landing.intro")}</p>
        <div className="mt-5 flex flex-col gap-3">
          <Link href="/login" className="btn-primary w-full">
            {t("landing.start")}
          </Link>
          <Link href="/login" className="btn-link justify-center">
            {t("landing.haveAccount")}
          </Link>
        </div>
      </section>

      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={step.title} className="card flex gap-4">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xl font-bold text-white"
            >
              {i + 1}
            </span>
            <div>
              <h2 className="text-lg">{step.title}</h2>
              <p className="mt-1">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="card border-l-8 border-brand-700">
        <h2>{t("landing.privacyTitle")}</h2>
        <p className="mt-2">{t("landing.privacyBody")}</p>
      </section>
    </div>
  );
}
