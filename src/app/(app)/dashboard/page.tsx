import Link from "next/link";
import { redirect } from "next/navigation";
import { Flash } from "@/components/Flash";
import { ProgressRing } from "@/components/ProgressRing";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { syncDeadline } from "@/lib/deadlines";
import { currentMonth, daysInMonth, formatDay, formatHours, formatMonth, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireUser } from "@/lib/session";
import { projectMonthly, stateEnforcementKey, type StateCode } from "@/lib/state-rules";
import { getActiveConsent } from "@/lib/access";
import { toggleSubmittedAction } from "./actions";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("dashboard.title") };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; deleted?: string; welcome?: string; joined?: string }>;
}) {
  const user = await requireUser();
  // Staff have no hours of their own: send them to their home screen.
  if (user.role === "navigator") redirect("/navigator");
  if (user.role === "admin") redirect("/admin");
  const { t, intl } = await getI18n();
  const params = await searchParams;
  const month = currentMonth();

  const [{ deadline, total, pace }, exemptionCount] = await Promise.all([
    syncDeadline(user.id, month),
    prisma.exemption.count({ where: { userId: user.id } }),
  ]);

  const monthLabel = formatMonth(month, intl);
  const target = deadline.requiredHours;
  const done = total >= target;
  const submitted = deadline.status === "submitted";
  const behind = deadline.status === "at_risk";
  const dayOfMonth = Number(todayISO().slice(8, 10));
  const daysLeft = daysInMonth(month) - dayOfMonth; // whole days after today
  const dueShort = formatDay(deadline.dueDate, intl, { weekday: undefined, month: "short" });

  const headline = submitted
    ? t("ring.submitted", { month: monthLabel })
    : done
      ? t("ring.done", { month: monthLabel })
      : user.incomePath
        ? t("dashboard.incomeTitle")
        : behind
          ? t("ring.needMore", { hours: formatHours(pace.remaining, intl), date: dueShort })
          : t("ring.onTrack");
  const renewalMonthName = user.renewalMonth
    ? new Intl.DateTimeFormat(intl, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, user.renewalMonth - 1, 1)))
    : null;
  const daysText = daysLeft <= 0 ? t("ring.lastDay") : daysLeft === 1 ? t("ring.dayLeft") : t("ring.daysLeft", { days: daysLeft });

  const welcome = params.welcome && user.state ? projectMonthly(user.usualWeeklyHours ?? 0, user.monthlyTarget) : null;

  const org = user.membership?.organization ?? null;
  const joinedMsg =
    org && (params.joined || params.welcome)
      ? (await getActiveConsent(user.id))?.organizationId === org.id
        ? t("join.joinedSharing", { org: org.name })
        : params.joined
          ? t("join.joined", { org: org.name })
          : null
      : null;

  return (
    <div className="space-y-5">
      <Flash message={params.saved ? t("dashboard.addedFlash") : params.deleted ? t("dashboard.deletedFlash") : joinedMsg} />

      {user.state ? (
        <section className="card border-l-8 border-brand-700" aria-label={t(`states.${user.state}` as MessageKey)}>
          <p className="text-lg font-semibold">
            {t(stateEnforcementKey(user.state as StateCode), { state: t(`states.${user.state}` as MessageKey) })}
          </p>
          <p className="mt-1 text-ink-muted">{t("stateRules.disclaimer")}</p>
          {renewalMonthName ? <p className="mt-2">{t("dashboard.renewalLine", { month: renewalMonthName })}</p> : null}
        </section>
      ) : null}

      {user.incomePath ? (
        <section className="card border-l-8 border-ok-700">
          <h2>{t("dashboard.incomeTitle")}</h2>
          <p className="mt-2 text-lg">{t("dashboard.incomeBody")}</p>
        </section>
      ) : null}

      {welcome ? (
        <section className="card border-l-8 border-brand-700" aria-labelledby="welcome-heading">
          <h2 id="welcome-heading">{t("onboarding.welcomeTitle")}</h2>
          <p className="mt-2 text-lg font-semibold">{t("onboarding.targetLine", { target: user.monthlyTarget })}</p>
          <p className="mt-2">
            {welcome.short === 0
              ? t("onboarding.projectionOk", { weekly: formatHours(user.usualWeeklyHours ?? 0, intl), monthly: welcome.monthly })
              : t("onboarding.projectionShort", {
                  weekly: formatHours(user.usualWeeklyHours ?? 0, intl),
                  monthly: welcome.monthly,
                  short: welcome.short,
                  perWeek: formatHours(welcome.perWeekMore, intl),
                })}
          </p>
          {exemptionCount > 0 ? <p className="mt-2">{t("onboarding.exemptNote")}</p> : null}
          <p className="mt-2 text-ink-muted">
            {t("onboarding.stateNote", { state: t(`states.${user.state}` as MessageKey) })}
          </p>
          <Link href="/dashboard" className="btn-secondary mt-3 w-full">
            {t("onboarding.dismiss")}
          </Link>
        </section>
      ) : null}

      <section className="card text-center" aria-labelledby="month-heading">
        <h1 id="month-heading" className="text-xl">
          {t("dashboard.thisMonth", { month: monthLabel })}
        </h1>
        <div className="mt-4">
          <ProgressRing
            value={total}
            max={target}
            label={t("ring.label", { hours: formatHours(total, intl), target })}
            center={formatHours(total, intl)}
            sub={t("ring.of", { target })}
            tone={done || submitted || user.incomePath ? "ok" : behind ? "warn" : "brand"}
          />
        </div>
        <p
          className={`mt-4 text-2xl font-extrabold ${behind && !done && !user.incomePath ? "text-warn-800" : done || submitted ? "text-ok-700" : "text-ink"}`}
          role="status"
        >
          {behind && !done && !submitted && !user.incomePath ? <span aria-hidden="true">! </span> : null}
          {headline}
        </p>
        {!done && !submitted && !behind && !user.incomePath ? (
          <p className="mt-1 text-lg font-semibold">
            {t("ring.needMore", { hours: formatHours(pace.remaining, intl), date: dueShort })}
          </p>
        ) : null}
        {!done && !submitted ? (
          <p className="mt-1 text-lg">
            <span className="font-semibold">{daysText}</span>
            {" · "}
            {t("dashboard.dueBy", { date: dueShort })}
          </p>
        ) : null}
        {!done && !submitted && !user.incomePath && pace.daysLeft > 7 ? (
          <p className="mt-1 text-ink-muted">{t("dashboard.perWeek", { hours: formatHours(pace.perWeek, intl) })}</p>
        ) : null}
        {behind && !done && !submitted && !user.incomePath ? (
          <p className="mt-3 rounded-xl bg-warn-50 p-3 text-left text-warn-800">{t("dashboard.behindHelp")}</p>
        ) : null}

        <Link href="/hours/new" className="btn-primary mt-5 min-h-[72px] w-full text-2xl">
          <span aria-hidden="true" className="text-3xl leading-none">+</span> {t("dashboard.addHours")}
        </Link>
      </section>

      <section className="card space-y-3">
        <a href={`/api/packet?month=${month}`} className="btn-secondary w-full" download>
          <span aria-hidden="true">⬇</span> {t("packet.download")}
        </a>
        <p className="text-center text-ink-muted">{t("packet.downloadHint", { month: monthLabel })}</p>
        <div className="flex flex-col items-center">
          <Link href="/hours" className="btn-link">{t("dashboard.seeAll")}</Link>
          <Link href="/exemptions" className="btn-link">{t("wallet.title")}</Link>
        </div>
      </section>

      {exemptionCount > 0 && !welcome ? (
        <section className="card border-l-8 border-brand-700">
          <p className="text-lg">{t("dashboard.exemptionNote")}</p>
          <Link href="/exemptions" className="btn-link">{t("dashboard.exemptionLink")}</Link>
        </section>
      ) : null}

      <section className="card">
        <p className="mb-3">{submitted ? t("dashboard.submittedOn") : t("dashboard.markSubmittedHint")}</p>
        <form action={toggleSubmittedAction}>
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="submitted" value={submitted ? "0" : "1"} />
          <SubmitButton variant="secondary" className="w-full">
            {submitted ? t("dashboard.undoSubmitted") : t("dashboard.markSubmitted")}
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
