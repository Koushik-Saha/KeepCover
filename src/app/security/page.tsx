import { TrustPage } from "@/components/TrustPage";
import { getI18n } from "@/lib/i18n/server";
import { publicMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/security", title: t("security.title"), description: t("trust.securityMetaDescription"), locale });
}

export default async function SecurityPage() {
  const { t } = await getI18n();
  const n = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;
  return (
    <TrustPage
      t={t}
      title={t("security.title")}
      intro={t("security.intro")}
      sections={n.map((i) => ({ title: t(`security.s${i}Title`), body: t(`security.s${i}Body`) }))}
    />
  );
}
