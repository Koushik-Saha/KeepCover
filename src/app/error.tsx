"use client";

import { useI18n } from "@/lib/i18n/client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="card" role="alert">
      <h1>{t("common.errorGeneric")}</h1>
      <button type="button" onClick={reset} className="btn-primary mt-4">
        {t("common.back")}
      </button>
    </div>
  );
}
