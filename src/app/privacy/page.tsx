import { TrustPage } from "@/components/TrustPage";
import { getI18n } from "@/lib/i18n/server";
import { publicMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/privacy", title: t("privacy.title"), description: t("trust.privacyMetaDescription"), locale });
}

export default async function PrivacyPage() {
  const { t } = await getI18n();
  return (
    <TrustPage
      t={t}
      title={t("privacy.title")}
      plain={t("privacy.plain")}
      sections={[
        { title: t("privacy.s1Title"), body: t("privacy.s1Body") },
        { title: t("privacy.s2Title"), list: t("privacy.s2List") },
        { title: t("privacy.s3Title"), body: t("privacy.s3Body") },
        { title: t("privacy.s4Title"), list: t("privacy.s4List"), after: t("privacy.s4Not") },
        { title: t("privacy.s5Title"), list: t("privacy.s5List") },
        { title: t("privacy.s6Title"), body: t("privacy.s6Body") },
        { title: t("privacy.s7Title"), list: t("privacy.s7List") },
        { title: t("privacy.s8Title"), body: t("privacy.s8Body") },
        { title: t("privacy.s9Title"), body: t("privacy.s9Body") },
        { title: t("privacy.s10Title"), body: t("privacy.s10Body") },
        { title: t("privacy.s11Title"), body: t("privacy.s11Body") },
        { title: t("privacy.s12Title") },
      ]}
    />
  );
}
