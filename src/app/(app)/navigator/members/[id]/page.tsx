import Link from "next/link";
import { notFound } from "next/navigation";
import { MonthNav } from "@/components/MonthNav";
import { MonthReport } from "@/components/MonthReport";
import { canNavigatorView } from "@/lib/access";
import { prisma } from "@/lib/db";
import { DEFAULT_REQUIRED_HOURS } from "@/lib/deadlines";
import { currentMonth, dayToDate, isMonthKey, monthRange, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireRole } from "@/lib/session";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("navigator.detailTitle") };
}

export default async function NavigatorMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const viewer = await requireRole("navigator", "admin");
  const { id } = await params;
  const { t, intl } = await getI18n();

  // Same 404 whether the member doesn't exist or isn't sharing — don't leak which.
  if (!(await canNavigatorView(viewer, id))) notFound();

  const member = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } });
  if (!member) notFound();

  const sp = await searchParams;
  const thisMonth = currentMonth();
  const month = isMonthKey(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const { start, end } = monthRange(month);
  const [entries, exemptions, deadline] = await Promise.all([
    prisma.hourEntry.findMany({
      where: { userId: id, date: { gte: start, lte: end } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.exemption.findMany({ where: { userId: id }, orderBy: { createdAt: "asc" } }),
    prisma.deadline.findUnique({ where: { userId_month: { userId: id, month } } }),
  ]);

  return (
    <div className="space-y-5">
      <Link href="/navigator" className="btn-link print:hidden">
        <span aria-hidden="true">←</span>&nbsp;{t("common.back")}
      </Link>
      <h1>{t("navigator.detailTitle")}</h1>
      <p className="rounded-xl bg-brand-50 p-3">{t("navigator.readOnly")}</p>
      <a href={`/api/packet?month=${month}&member=${id}`} download className="btn-secondary w-full print:hidden">
        <span aria-hidden="true">⬇</span> {t("packet.download")}
      </a>
      <MonthNav
        month={month}
        basePath={`/navigator/members/${id}`}
        intl={intl}
        prevLabel={t("common.previousMonth")}
        nextLabel={t("common.nextMonth")}
        maxMonth={thisMonth}
      />
      <MonthReport
        t={t}
        intl={intl}
        month={month}
        email={member.email}
        required={deadline?.requiredHours ?? DEFAULT_REQUIRED_HOURS}
        entries={entries}
        exemptions={exemptions}
        generatedOn={dayToDate(todayISO())}
      />
    </div>
  );
}
