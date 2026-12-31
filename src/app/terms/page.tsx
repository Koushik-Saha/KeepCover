import { TrustPage } from "@/components/TrustPage";
import { getI18n } from "@/lib/i18n/server";
import { publicMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/terms", title: t("terms.title"), description: t("trust.termsMetaDescription"), locale });
}

export default async function TermsPage() {
  const { t } = await getI18n();
  const n = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"] as const;
  return (
    <TrustPage
      t={t}
      title={t("terms.title")}
      plain={t("terms.plain")}
      sections={n.map((i) => ({ title: t(`terms.s${i}Title`), body: t(`terms.s${i}Body`) }))}
    />
  );
}
