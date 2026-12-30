import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { consentedMemberIds } from "@/lib/access";
import { prisma } from "@/lib/db";
import { syncDeadline } from "@/lib/deadlines";
import { currentMonth, formatHours, formatMonth } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireRole } from "@/lib/session";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("navigator.title") };
}

export default async function NavigatorPage() {
  const user = await requireRole("navigator", "admin");
  const { t, intl } = await getI18n();
  const org = user.membership?.organization;

  if (!org) {
    return (
      <div className="card">
        <h1>{t("navigator.title")}</h1>
        <p className="mt-2 text-lg">{t("navigator.noOrg")}</p>
      </div>
    );
  }

  const month = currentMonth();
  const ids = await consentedMemberIds(org.id);
  const [members, orgMemberCount] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: ids }, role: "member" },
      select: { id: true, email: true, _count: { select: { exemptions: true } } },
      orderBy: { email: "asc" },
    }),
    prisma.membership.count({ where: { organizationId: org.id, user: { role: "member" } } }),
  ]);
  const rows = await Promise.all(
    members.map(async (m) => {
      const { deadline, total } = await syncDeadline(m.id, month);
      return { ...m, total, deadline };
    }),
  );
  // Members who need help first.
  rows.sort((a, b) => Number(b.deadline.status === "at_risk") - Number(a.deadline.status === "at_risk") || a.total - b.total);
  const notSharing = Math.max(0, orgMemberCount - rows.length);

  return (
    <div className="space-y-5">
      <div>
        <h1>{t("navigator.title")}</h1>
        <p className="mt-2 text-lg">{t("navigator.intro", { org: org.name })}</p>
        <p className="mt-1 font-semibold">{formatMonth(month, intl)}</p>
      </div>

      <section className="card">
        {rows.length === 0 ? (
          <p className="text-lg text-ink-muted">{t("navigator.empty")}</p>
        ) : (
          <ul className="divide-y divide-black/10">
            {rows.map((m) => (
              <li key={m.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 break-all font-bold">{m.email}</p>
                  <StatusBadge status={m.deadline.status} label={t(`status.${m.deadline.status}`)} />
                </div>
                <p className="mt-1 text-lg">
                  {t("dashboard.progress", { hours: formatHours(m.total, intl), required: m.deadline.requiredHours })}
                </p>
                {m._count.exemptions > 0 ? <p className="text-ink-muted">{t("navigator.exempt")}</p> : null}
                <Link href={`/navigator/members/${m.id}`} className="btn-link">
                  {t("navigator.view")} <span className="sr-only">{m.email}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {notSharing > 0 ? (
          <p className="mt-3 border-t border-black/10 pt-3 text-ink-muted">
            {t("navigator.notSharing", { count: notSharing })}
          </p>
        ) : null}
      </section>
    </div>
  );
}
