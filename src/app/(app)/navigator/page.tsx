import Link from "next/link";
import { RiskBadge } from "@/components/RiskBadge";
import { audit } from "@/lib/audit";
import { appTimeZone, currentMonth, formatDay, formatHours, formatMonth, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireNavigator } from "@/lib/navigator";
import { orgMemberRows } from "@/lib/org";
import { prisma } from "@/lib/db";
import { NoOrg } from "./NoOrg";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("navigator.title") };
}

export default async function NavigatorPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { viewer, org } = await requireNavigator();
  if (!org) return <NoOrg />;
  const { t, intl } = await getI18n();
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const month = currentMonth();
  const [rows, orgMemberCount, sharingTotal] = await Promise.all([
    orgMemberRows(org.id, month, todayISO(), q),
    prisma.membership.count({ where: { organizationId: org.id, user: { role: "member" } } }),
    q ? orgMemberRows(org.id, month, todayISO()).then((r) => r.length) : Promise.resolve(-1),
  ]);
  const sharing = sharingTotal >= 0 ? sharingTotal : rows.length;
  await audit({ actorId: viewer.id, action: "view_member_list", organizationId: org.id, detail: `${rows.length} shown` });
  const notSharing = Math.max(0, orgMemberCount - sharing);

  return (
    <div className="space-y-5">
      <div>
        <h1>{t("navigator.title")}</h1>
        <p className="mt-2 text-lg">{t("navigator.intro", { org: org.name })}</p>
        <p className="mt-1 font-semibold">
          {formatMonth(month, intl)} · {t("navigator.count", { count: sharing })}
        </p>
      </div>

      <form method="get" action="/navigator" role="search" className="card flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="q" className="label">
            {t("navigator.searchLabel")}
          </label>
          <input id="q" name="q" type="search" defaultValue={q} autoComplete="off" className="input" />
        </div>
        <button type="submit" className="btn-secondary">
          {t("navigator.search")}
        </button>
      </form>

      <details className="card">
        <summary className="cursor-pointer text-lg font-semibold">{t("navigator.legendTitle")}</summary>
        <ul className="mt-3 space-y-2">
          {(["red", "yellow", "green"] as const).map((r) => (
            <li key={r} className="flex flex-wrap items-center gap-2">
              <RiskBadge risk={r} label={t(`risk.${r}`)} />
              <span>{t(`risk.${r}Hint`)}</span>
            </li>
          ))}
        </ul>
      </details>

      <section className="card" aria-label={t("navigator.title")}>
        {rows.length === 0 ? (
          <p className="text-lg text-ink-muted">{q ? t("navigator.noMatches", { q }) : t("navigator.empty")}</p>
        ) : (
          <ul className="divide-y divide-black/10">
            {rows.map((m) => (
              <li key={m.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 break-words text-lg font-bold">{m.name ?? m.email}</p>
                  <RiskBadge risk={m.risk} label={t(`risk.${m.risk}`)} />
                </div>
                {m.name ? <p className="break-all text-ink-muted">{m.email}</p> : null}
                <p className="mt-1 text-lg">
                  {t("navigator.rowHours", { hours: formatHours(m.total, intl), target: m.target })}
                  {" · "}
                  {m.submitted
                    ? t("navigator.rowSubmitted")
                    : m.done
                      ? t("navigator.rowDone")
                      : t("navigator.rowLeft", { left: formatHours(m.remaining, intl), days: Math.max(0, m.daysLeft) })}
                </p>
                <p className="text-ink-muted">
                  {m.lastActivity ? t("navigator.rowLast", { date: formatDay(m.lastActivity, intl, { timeZone: appTimeZone() }) }) : t("navigator.rowNever")}
                </p>
                {m.exemptionsClaimed > 0 ? (
                  <p className="text-ink-muted">
                    {t("navigator.rowExempt", { documented: m.exemptionsDocumented, claimed: m.exemptionsClaimed })}
                  </p>
                ) : null}
                <Link href={`/navigator/members/${m.id}`} prefetch={false} className="btn-link">
                  {t("navigator.view")} <span className="sr-only">{m.name ?? m.email}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {notSharing > 0 && !q ? (
          <p className="mt-3 border-t border-black/10 pt-3 text-ink-muted">{t("navigator.notSharing", { count: notSharing })}</p>
        ) : null}
      </section>
    </div>
  );
}
