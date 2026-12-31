import { BulletList } from "@/components/Prose";
import { PublicAnalytics } from "@/components/PublicAnalytics";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { publicMetadata } from "@/lib/seo";
import { STATE_CODES } from "@/lib/state-rules";
import { PilotForm } from "./PilotForm";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/pilot", title: t("pilot.metaTitle"), description: t("pilot.metaDescription"), locale });
}

export default async function PilotPage() {
  const { t } = await getI18n();
  const states = STATE_CODES.map((code) => ({ code, name: t(`states.${code}` as MessageKey) }));
  return (
    <div className="space-y-5">
      <PublicAnalytics />
      <section className="card space-y-3">
        <h1>{t("pilot.title")}</h1>
        <p className="text-lg">{t("pilot.intro")}</p>
        <BulletList text={t("pilot.benefits")} className="text-lg" />
        <p className="rounded-xl bg-brand-50 p-3">{t("pilot.privacyNote")}</p>
      </section>
      <section className="card" aria-labelledby="form-h">
        <h2 id="form-h">{t("pilot.formTitle")}</h2>
        <PilotForm states={states} />
      </section>
    </div>
  );
}
