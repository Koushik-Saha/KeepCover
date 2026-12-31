import { RiskBadge } from "@/components/RiskBadge";
import { audit } from "@/lib/audit";
import { currentMonth, formatHours, formatMonth, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireNavigator } from "@/lib/navigator";
import { orgStats } from "@/lib/org";
import { NoOrg } from "../NoOrg";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("stats.title") };
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-black/10">
      <dt className="text-base font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-1 text-3xl font-bold" data-stat={label}>
        {value}
      </dd>
      {hint ? <dd className="mt-1 text-sm text-ink-muted">{hint}</dd> : null}
    </div>
  );
}

export default async function StatsPage() {
  const { viewer, org } = await requireNavigator();
  if (!org) return <NoOrg />;
  const { t, intl } = await getI18n();
  const month = currentMonth();
  const s = await orgStats(org.id, month, todayISO());
  await audit({ actorId: viewer.id, action: "view_stats", organizationId: org.id, detail: month });

  return (
    <div className="space-y-5">
      <div>
        <h1>{t("stats.title")}</h1>
        <p className="mt-1 text-lg">{t("stats.intro", { org: org.name, month: formatMonth(month, intl) })}</p>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Stat label={t("stats.enrolled")} value={s.enrolled} />
        <Stat label={t("stats.sharing")} value={s.sharing} />
        <Stat label={t("stats.onTrack")} value={s.pctOnTrack === null ? t("stats.noneYet") : t("stats.onTrackValue", { pct: s.pctOnTrack })} />
        <Stat label={t("stats.packets")} value={s.packetsMonth} hint={t("stats.packetsValue", { month: s.packetsMonth, all: s.packetsAll })} />
        <Stat label={t("stats.coverage")} value={s.coverageMonths} hint={t("stats.coverageHint")} />
        <Stat label={t("stats.joinedLink")} value={s.joinedViaLink30} />
        <Stat label={t("stats.navHours")} value={formatHours(s.navigatorHoursMonth, intl)} />
      </dl>
      <section className="card" aria-labelledby="risk-heading">
        <h2 id="risk-heading">{t("stats.byRisk")}</h2>
        <ul className="mt-3 space-y-2">
          {(["red", "yellow", "green"] as const).map((r) => (
            <li key={r} className="flex items-center justify-between gap-2 text-lg">
              <RiskBadge risk={r} label={t(`risk.${r}`)} />
              <span className="font-bold">{s[r]}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-3" aria-labelledby="export-heading">
        <h2 id="export-heading">{t("stats.export")}</h2>
        <a href="/api/org/export?type=summary" download className="btn-primary w-full">
          <span aria-hidden="true">⬇</span> {t("stats.exportSummary")}
        </a>
        <a href="/api/org/export?type=members" download className="btn-secondary w-full">
          <span aria-hidden="true">⬇</span> {t("stats.exportMembers")}
        </a>
        <p className="text-ink-muted">{t("stats.exportHint")}</p>
      </section>
    </div>
  );
}
