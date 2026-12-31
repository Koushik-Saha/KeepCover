import { MonthNav } from "@/components/MonthNav";
import { MonthReport } from "@/components/MonthReport";
import { PrintButton } from "@/components/PrintButton";
import { prisma } from "@/lib/db";
import { DEFAULT_REQUIRED_HOURS } from "@/lib/deadlines";
import { currentMonth, dayToDate, formatMonth, isMonthKey, monthRange, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireUser } from "@/lib/session";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("report.title") };
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const { t, intl } = await getI18n();
  const params = await searchParams;
  const thisMonth = currentMonth();
  const month = isMonthKey(params.month) && params.month <= thisMonth ? params.month : thisMonth;
  const { start, end } = monthRange(month);

  const [entries, exemptions, deadline] = await Promise.all([
    prisma.hourEntry.findMany({
      where: { userId: user.id, date: { gte: start, lte: end } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.exemption.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
    prisma.deadline.findUnique({ where: { userId_month: { userId: user.id, month } } }),
  ]);

  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <h1>{t("report.title")}</h1>
        <a href={`/api/packet?month=${month}`} download className="btn-primary mt-4 min-h-[64px] w-full text-xl">
          <span aria-hidden="true">⬇</span> {t("packet.download")}
        </a>
        <p className="mt-2 text-center text-ink-muted">{t("packet.downloadHint", { month: formatMonth(month, intl) })}</p>
        <p className="mt-4">{t("report.intro")}</p>
      </div>
      <MonthNav
        month={month}
        basePath="/report"
        intl={intl}
        prevLabel={t("common.previousMonth")}
        nextLabel={t("common.nextMonth")}
        maxMonth={thisMonth}
      />
      <MonthReport
        t={t}
        intl={intl}
        month={month}
        email={user.email}
        required={deadline?.requiredHours ?? user.monthlyTarget ?? DEFAULT_REQUIRED_HOURS}
        entries={entries}
        exemptions={exemptions}
        generatedOn={dayToDate(todayISO())}
        viewerId={user.id}
      />
      <PrintButton label={t("common.print")} />
    </div>
  );
}
