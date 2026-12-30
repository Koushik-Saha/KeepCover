import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("login.checkTitle") };
}

export default async function CheckEmailPage() {
  const { t } = await getI18n();
  return (
    <div className="card">
      <svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#0b5642" strokeWidth="1.8">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3.5 6.5 8.5 7 8.5-7" />
      </svg>
      <h1 className="mt-2">{t("login.checkTitle")}</h1>
      <p className="mt-3 text-lg">{t("login.checkBody")}</p>
      <p className="mt-3">{t("login.checkTip")}</p>
      <Link href="/login" className="btn-secondary mt-5 w-full">
        {t("login.tryAgain")}
      </Link>
    </div>
  );
}
