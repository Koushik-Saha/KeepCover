import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="card">
      <h1>{t("errors.notFoundTitle")}</h1>
      <p className="mt-2">{t("errors.notFoundBody")}</p>
      <Link href="/" className="btn-primary mt-4">
        {t("errors.goHome")}
      </Link>
    </div>
  );
}
