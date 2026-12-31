import type { Exemption, HourEntry } from "@prisma/client";
import { formatDay, formatHours, formatMonth, type MonthKey } from "@/lib/dates";
import type { Translator } from "@/lib/i18n/translate";
import { hoursByCategory, totalHours } from "@/lib/hours";
import { fileUrl } from "@/lib/storage";


/** Print-friendly month summary, used by members and (read-only) navigators. */
export function MonthReport({
  t,
  intl,
  month,
  email,
  required,
  entries,
  exemptions,
  generatedOn,
  enteredLabel,
  viewerId,
}: {
  t: Translator;
  intl: string;
  month: MonthKey;
  email: string;
  required: number;
  entries: HourEntry[];
  exemptions: Exemption[];
  generatedOn: Date;
  /** Shown on entries a navigator logged for the member. */
  enteredLabel?: string;
  /** Who is looking: proof links are signed for this person only. */
  viewerId: string;
}) {
  const total = totalHours(entries);
  const byCategory = hoursByCategory(entries);

  return (
    <article className="card space-y-5 print:p-0">
      <header>
        <p className="text-base font-bold text-brand-700">KeepCover</p>
        <h2 className="text-2xl">{t("report.for", { month: formatMonth(month, intl) })}</h2>
        <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
          <dt className="font-semibold">{t("report.member")}:</dt>
          <dd className="break-all">{email}</dd>
          <dt className="font-semibold">{t("report.total")}:</dt>
          <dd className="font-bold">{formatHours(total, intl)}</dd>
          <dt className="font-semibold">{t("report.required")}:</dt>
          <dd>{required}</dd>
        </dl>
        <p className="mt-2 text-ink-muted">
          {t("report.generated", { date: formatDay(generatedOn, intl, { weekday: undefined, month: "long", year: "numeric" }) })}
        </p>
      </header>

      {byCategory.length > 0 ? (
        <section>
          <h3 className="text-lg font-bold">{t("report.byCategory")}</h3>
          <ul className="mt-1">
            {byCategory.map((r) => (
              <li key={r.category} className="flex justify-between border-b border-black/10 py-1">
                <span>{t(`categories.${r.category}`)}</span>
                <span className="font-semibold">{formatHours(r.hours, intl)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="text-lg font-bold">{t("report.entries")}</h3>
        {entries.length === 0 ? (
          <p className="text-ink-muted">{t("report.empty")}</p>
        ) : (
          <div className="table-wrap">
            <table className="mt-1 w-full min-w-[480px] border-collapse text-left text-base">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th scope="col" className="py-2 pr-2">{t("report.colDate")}</th>
                  <th scope="col" className="py-2 pr-2 text-right">{t("report.colHours")}</th>
                  <th scope="col" className="py-2 pr-2">{t("report.colType")}</th>
                  <th scope="col" className="py-2 pr-2">{t("report.colNote")}</th>
                  <th scope="col" className="py-2">{t("report.colProof")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-black/10 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap">{formatDay(e.date, intl)}</td>
                    <td className="py-2 pr-2 text-right font-semibold">{formatHours(e.hours, intl)}</td>
                    <td className="py-2 pr-2">{t(`categories.${e.category}`)}</td>
                    <td className="py-2 pr-2 break-words">
                      {e.enteredById && enteredLabel ? (
                        <span className="mr-1 inline-block rounded bg-brand-50 px-1.5 text-sm font-semibold text-brand-800">{enteredLabel}</span>
                      ) : null}
                      {e.note}
                    </td>
                    <td className="py-2">
                      {e.proofFileUrl ? (
                        <a href={fileUrl(e.proofFileUrl, viewerId)} target="_blank" rel="noopener">
                          {t("report.proofYes")}
                        </a>
                      ) : (
                        t("report.proofNo")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {exemptions.length > 0 ? (
        <section>
          <h3 className="text-lg font-bold">{t("report.exemptions")}</h3>
          <ul className="mt-1 list-disc pl-6">
            {exemptions.map((x) => (
              <li key={x.id}>
                {t(`exemptions.types.${x.type}`)} — {t(`exemptions.statusShort.${x.status}`)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="border-t border-black/10 pt-3 text-base text-ink-muted">
        <p>{t("report.selfReported")}</p>
        <p className="mt-1">{t("footer.disclaimer")}</p>
      </footer>
    </article>
  );
}
