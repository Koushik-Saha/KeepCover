import Link from "next/link";
import type { ErrorSource } from "@prisma/client";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { appTimeZone, formatDay } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { requireRole } from "@/lib/session";
import { clearErrorsAction } from "../actions";

const SOURCES: ErrorSource[] = ["server", "client", "cron", "email", "sms"];

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("admin.errorsTitle") };
}

export default async function ErrorLogPage({ searchParams }: { searchParams: Promise<{ source?: string; cleared?: string }> }) {
  await requireRole("admin");
  const { t, intl } = await getI18n();
  const sp = await searchParams;
  const source = SOURCES.find((s) => s === sp.source);
  const rows = await prisma.errorLog.findMany({ where: source ? { source } : {}, orderBy: { lastSeenAt: "desc" }, take: 100 });
  const when = (d: Date) => formatDay(d, intl, { timeZone: appTimeZone(), month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <div className="space-y-5">
      <Link href="/admin" className="btn-link">
        <span aria-hidden="true">←</span>&nbsp;{t("admin.errorsBack")}
      </Link>
      <h1>{t("admin.errorsTitle")}</h1>
      <Flash message={sp.cleared ? t("admin.errorsCleared") : null} />
      <p className="text-lg">{t("admin.errorsIntro")}</p>
      <nav aria-label={t("admin.errorsFilter")} className="flex flex-wrap gap-2">
        {[undefined, ...SOURCES].map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/admin/errors?source=${s}` : "/admin/errors"}
            aria-current={s === source ? "page" : undefined}
            className={`rounded-full px-3 py-2 font-semibold ${s === source ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-800"}`}
          >
            {s ? t(`admin.errorSources.${s}`) : t("admin.errorsAll")}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="card text-ink-muted">{t("admin.errorsEmpty")}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="card space-y-1" data-testid="error-row">
              <p className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-danger-50 px-2 py-0.5 text-sm font-bold text-danger-700">{t(`admin.errorSources.${r.source}`)}</span>
                <span className="font-semibold">{r.where}</span>
                <span className="ml-auto font-bold">{t("admin.errorsCount", { count: r.count })}</span>
              </p>
              <p className="break-words font-mono text-sm">{r.message}</p>
              <p className="text-sm text-ink-muted">
                {t("admin.errorsLast", { date: when(r.lastSeenAt) })} · {t("admin.errorsFirst", { date: when(r.firstSeenAt) })}
                {r.digest ? ` · ${r.digest}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      {rows.length ? (
        <form action={clearErrorsAction}>
          <SubmitButton variant="secondary" className="w-full">
            {t("admin.errorsClear")}
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
