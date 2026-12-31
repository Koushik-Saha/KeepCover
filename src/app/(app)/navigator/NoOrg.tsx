import { getI18n } from "@/lib/i18n/server";

export async function NoOrg() {
  const { t } = await getI18n();
  return (
    <div className="card">
      <h1>{t("navigator.title")}</h1>
      <p className="mt-2 text-lg">{t("navigator.noOrg")}</p>
    </div>
  );
}
