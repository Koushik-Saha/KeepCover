"use client";

import { useEffect } from "react";
import { useI18n } from "@/lib/i18n/client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    // Server errors are already logged on the server (matched by digest).
    if (error.digest) return;
    fetch("/api/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: `${error.name}: ${error.message}`.slice(0, 500), path: location.pathname.slice(0, 200) }),
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);
  return (
    <div className="card" role="alert">
      <h1>{t("common.errorGeneric")}</h1>
      <button type="button" onClick={reset} className="btn-primary mt-4">
        {t("common.back")}
      </button>
    </div>
  );
}
