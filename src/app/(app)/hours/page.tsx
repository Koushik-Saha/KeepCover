import Link from "next/link";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Flash } from "@/components/Flash";
import { MonthNav } from "@/components/MonthNav";
import { ProgressBar } from "@/components/ProgressBar";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { currentMonth, dateToDay, formatDay, formatHours, isMonthKey, monthRange } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { totalHours } from "@/lib/hours";
import { requireUser } from "@/lib/session";
import { fileUrl } from "@/lib/storage";
import { deleteEntryAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("history.title") };
}

/** Sunday that starts the week containing `day` ("YYYY-MM-DD"). */
function weekStart(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; saved?: string; deleted?: string }>;
}) {
  const user = await requireUser();
  const { t, intl } = await getI18n();
  const params = await searchParams;
  const thisMonth = currentMonth();
  const month = isMonthKey(params.month) && params.month <= thisMonth ? params.month : thisMonth;
  const { start, end } = monthRange(month);
  const [entries, deadline] = await Promise.all([
    prisma.hourEntry.findMany({
      where: { userId: user.id, date: { gte: start, lte: end } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.deadline.findUnique({ where: { userId_month: { userId: user.id, month } } }),
  ]);
  const target = deadline?.requiredHours ?? user.monthlyTarget;
  const total = totalHours(entries);

  const weeks = new Map<string, typeof entries>();
  for (const e of entries) {
    const key = weekStart(dateToDay(e.date));
    weeks.set(key, [...(weeks.get(key) ?? []), e]);
  }

  return (
    <div className="space-y-5">
      <h1>{t("history.title")}</h1>
      <Flash message={params.saved ? t("dashboard.addedFlash") : params.deleted ? t("history.deleted") : null} />

      <MonthNav
        month={month}
        basePath="/hours"
        intl={intl}
        prevLabel={t("common.previousMonth")}
        nextLabel={t("common.nextMonth")}
        maxMonth={thisMonth}
      />
      <section className="card" aria-live="polite">
        <p className="mb-2 text-xl font-bold">
          {t("history.monthTotal", { hours: formatHours(total, intl), target })}
        </p>
        <ProgressBar value={total} max={target} label={t("dashboard.progressLabel")} />
      </section>

      {entries.length === 0 ? (
        <p className="card text-lg text-ink-muted">{t("hours.empty")}</p>
      ) : (
        [...weeks.entries()].map(([week, list]) => {
          const weekTotal = totalHours(list);
          const headingId = `week-${week}`;
          return (
            <section key={week} className="card" aria-labelledby={headingId}>
              <div className="flex items-baseline justify-between gap-2 border-b border-black/10 pb-2">
                <h2 id={headingId} className="text-lg">
                  {t("history.weekOf", { date: formatDay(new Date(`${week}T00:00:00Z`), intl, { weekday: undefined }) })}
                </h2>
                <p className="shrink-0 text-lg font-bold">{t("history.weekTotal", { hours: formatHours(weekTotal, intl) })}</p>
              </div>
              <ul className="divide-y divide-black/10">
                {list.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 py-3">
                    <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                      <CategoryIcon category={e.category} size={24} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{t(`categories.${e.category}`)}</p>
                      <p className="text-ink-muted">{formatDay(e.date, intl)}</p>
                      {e.enteredById ? (
                        <p className="mt-1 inline-block rounded bg-brand-50 px-2 text-sm font-semibold text-brand-800">{t("settings.historyAdded")}</p>
                      ) : null}
                      {e.note ? <p className="mt-1 break-words">{e.note}</p> : null}
                      {e.proofFileUrl ? (
                        <a href={fileUrl(e.proofFileUrl, user.id)} target="_blank" rel="noopener" className="btn-link">
                          <span aria-hidden="true">📎</span>&nbsp;{t("common.viewProof")}
                        </a>
                      ) : null}
                      <div className="mt-1 flex gap-4">
                        <Link href={`/hours/${e.id}/edit`} className="btn-link">
                          {t("common.edit")}
                        </Link>
                        <form action={deleteEntryAction}>
                          <input type="hidden" name="id" value={e.id} />
                          <SubmitButton
                            variant="danger"
                            className="min-h-tap border-0 px-0 text-base underline"
                            confirmMessage={t("hours.deleteConfirm")}
                          >
                            {t("common.delete")}
                          </SubmitButton>
                        </form>
                      </div>
                    </div>
                    <p className="shrink-0 text-xl font-bold">
                      {formatHours(e.hours, intl)} <span className="text-base font-normal">{t("common.hoursShort")}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      <Link href="/hours/new" className="btn-primary w-full">
        <span aria-hidden="true">+</span> {t("hours.addMore")}
      </Link>
    </div>
  );
}
