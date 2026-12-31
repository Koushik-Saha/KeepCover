import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Field } from "@/components/Field";
import { Flash } from "@/components/Flash";
import { MonthNav } from "@/components/MonthNav";
import { MonthReport } from "@/components/MonthReport";
import { ProgressBar } from "@/components/ProgressBar";
import { RiskBadge } from "@/components/RiskBadge";
import { SubmitButton } from "@/components/SubmitButton";
import { canNavigatorView } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { DEFAULT_REQUIRED_HOURS } from "@/lib/deadlines";
import { appTimeZone, currentMonth, dayToDate, formatDay, formatHours, isMonthKey, lastDayOfMonth, monthRange, todayISO } from "@/lib/dates";
import { CATEGORIES } from "@/lib/entry-validation";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireNavigator } from "@/lib/navigator";
import { riskOf } from "@/lib/risk";
import { logHoursForMemberAction, sendReminderAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("navigator.detailTitle") };
}

const RESULTS = ["sent", "opted_out", "weekly_cap", "already_today", "submitted", "failed", "exempt"] as const;

export default async function NavigatorMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string; reminder?: string; logged?: string; logError?: string }>;
}) {
  const { viewer, org } = await requireNavigator();
  const { id } = await params;
  const { t, intl } = await getI18n();

  // Same 404 whether the member doesn't exist, is in another org, or stopped sharing.
  if (!org || !(await canNavigatorView(viewer, id))) notFound();
  const member = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, preferredLanguage: true, monthlyTarget: true, remindersEnabled: true },
  });
  if (!member) notFound();

  const sp = await searchParams;
  const thisMonth = currentMonth();
  const today = todayISO();
  const month = isMonthKey(sp.month) && sp.month <= thisMonth ? sp.month : thisMonth;
  const { start, end } = monthRange(month);
  const [entries, exemptions, deadline, current, lastEntry, lastReminder] = await Promise.all([
    prisma.hourEntry.findMany({ where: { userId: id, date: { gte: start, lte: end } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
    prisma.exemption.findMany({ where: { userId: id }, orderBy: { createdAt: "asc" } }),
    prisma.deadline.findUnique({ where: { userId_month: { userId: id, month } } }),
    prisma.hourEntry.aggregate({ where: { userId: id, date: { gte: monthRange(thisMonth).start, lte: monthRange(thisMonth).end } }, _sum: { hours: true } }),
    prisma.hourEntry.findFirst({ where: { userId: id }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
    prisma.reminderLog.findFirst({ where: { userId: id, recipient: "member", status: { not: "failed" } }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
  ]);
  await audit({ actorId: viewer.id, action: "view_member", organizationId: org.id, memberId: id, detail: month });

  const curDeadline = month === thisMonth ? deadline : await prisma.deadline.findUnique({ where: { userId_month: { userId: id, month: thisMonth } } });
  const target = curDeadline?.requiredHours ?? member.monthlyTarget ?? DEFAULT_REQUIRED_HOURS;
  const total = current._sum.hours ?? 0;
  const dueDay = lastDayOfMonth(thisMonth).toISOString().slice(0, 10);
  const r = riskOf({ total, target, month: thisMonth, today, dueDay, submitted: curDeadline?.status === "submitted" });
  const stamp = (d: Date) => formatDay(d, intl, { timeZone: appTimeZone() });
  const reminderMsg = RESULTS.find((x) => x === sp.reminder);
  const [errField, errKey] = (sp.logError ?? "").split(".");
  const logErr = errKey && /^[a-zA-Z]+$/.test(errKey) ? t(`hours.errors.${errKey}` as MessageKey) : null;

  return (
    <div className="space-y-5">
      <Link href="/navigator" className="btn-link print:hidden">
        <span aria-hidden="true">←</span>&nbsp;{t("common.back")}
      </Link>
      <div>
        <h1 className="break-words">{member.name ?? member.email}</h1>
        {member.name ? <p className="break-all text-lg text-ink-muted">{member.email}</p> : null}
      </div>
      <p className="rounded-xl bg-brand-50 p-3">{t("navigator.readOnly", { org: org.name })}</p>

      <section className="card space-y-2" aria-labelledby="progress-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="progress-heading">{t("navigator.progress")}</h2>
          <RiskBadge risk={r.risk} label={t(`risk.${r.risk}`)} />
        </div>
        <p className="text-2xl font-bold">{t("navigator.rowHours", { hours: formatHours(total, intl), target })}</p>
        <ProgressBar value={total} max={target} label={t("navigator.rowHours", { hours: formatHours(total, intl), target })} />
        <p className="text-lg">
          {curDeadline?.status === "submitted"
            ? t("navigator.rowSubmitted")
            : r.done
              ? t("navigator.rowDone")
              : t("navigator.rowLeft", { left: formatHours(r.remaining, intl), days: Math.max(0, r.daysLeft) })}
        </p>
        <p>{t("navigator.deadline", { date: formatDay(lastDayOfMonth(thisMonth), intl, { weekday: "long", month: "long" }) })}</p>
        <h3 className="pt-2 text-lg font-semibold">{t("navigator.lastActivity")}</h3>
        <p>{lastEntry ? t("navigator.rowLast", { date: stamp(lastEntry.updatedAt) }) : t("navigator.rowNever")}</p>
        {lastReminder ? <p className="text-ink-muted">{t("navigator.lastReminder", { date: stamp(lastReminder.sentAt) })}</p> : null}
      </section>

      <section className="card" aria-labelledby="exemptions-heading">
        <h2 id="exemptions-heading">{t("navigator.exemptionsTitle")}</h2>
        {exemptions.length === 0 ? (
          <p className="mt-2 text-ink-muted">{t("navigator.exemptionsNone")}</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {exemptions.map((e) => (
              <li key={e.id} className="text-lg">
                {t("navigator.exemptionRow", { type: t(`exemptions.types.${e.type}` as MessageKey), status: t(`exemptions.statusShort.${e.status}` as MessageKey) })}
                {e.sentToStateAt ? `, ${t("navigator.exemptionSent")}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="help" className="card space-y-3" aria-labelledby="help-heading">
        <h2 id="help-heading">{t("navigator.actionsTitle")}</h2>
        {reminderMsg ? (
          <Flash tone={reminderMsg === "sent" ? "ok" : "error"} message={t(`navigator.reminderResult.${reminderMsg}`)} />
        ) : null}
        <form action={sendReminderAction}>
          <input type="hidden" name="memberId" value={member.id} />
          <SubmitButton variant="secondary" className="w-full">
            {t("navigator.sendReminder")}
          </SubmitButton>
        </form>
        <p className="text-ink-muted">{t("navigator.sendReminderHint")}</p>
        <a href={`/api/packet?month=${month}&member=${member.id}`} download className="btn-secondary w-full">
          <span aria-hidden="true">⬇</span> {t("packet.download")}
        </a>
      </section>

      <section id="log" className="card" aria-labelledby="log-heading">
        <h2 id="log-heading">{t("navigator.logTitle")}</h2>
        <p className="mt-1 text-ink-muted">{t("navigator.logHint")}</p>
        {sp.logged ? <Flash message={t("navigator.logSaved")} /> : null}
        <form action={logHoursForMemberAction} className="mt-3">
          <input type="hidden" name="memberId" value={member.id} />
          <input type="hidden" name="clientId" value={`nav-${randomUUID()}`} />
          <Field id="nav-date" label={t("hours.date")} error={errField === "date" ? (logErr ?? undefined) : undefined}>
            <input id="nav-date" name="date" type="date" required defaultValue={today} max={today} className="input" />
          </Field>
          <Field id="nav-hours" label={t("hours.hoursLabel")} error={errField === "hours" ? (logErr ?? undefined) : undefined}>
            <input id="nav-hours" name="hours" type="number" inputMode="decimal" min={0.25} max={24} step={0.25} required className="input" />
          </Field>
          <fieldset className="mb-4">
            <legend className="label">{t("hours.category")}</legend>
            <div className="grid grid-cols-1 gap-2">
              {CATEGORIES.map((c, i) => (
                <label key={c} className="flex min-h-tap items-center gap-3 rounded-xl px-3 ring-1 ring-black/15 has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-700">
                  <input type="radio" name="category" value={c} required defaultChecked={i === 0} className="h-5 w-5 accent-brand-700" />
                  <CategoryIcon category={c} size={22} />
                  <span className="text-lg">{t(`categories.${c}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="nav-note" label={t("hours.note")} optionalLabel={t("common.optional")}>
            <input id="nav-note" name="note" maxLength={280} className="input" />
          </Field>
          <SubmitButton className="w-full">{t("navigator.logSubmit")}</SubmitButton>
        </form>
      </section>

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
        required={deadline?.requiredHours ?? target}
        entries={entries}
        exemptions={exemptions}
        generatedOn={dayToDate(today)}
        enteredLabel={t("navigator.enteredBadge")}
        viewerId={viewer.id}
      />
    </div>
  );
}
