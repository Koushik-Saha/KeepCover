import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { appTimeZone, currentMonth, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { orgStats } from "@/lib/org";
import { limit } from "@/lib/rate-limit";
import { check, queryObject, schemas } from "@/lib/schemas";
import { notCrossSite } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/org/export?type=summary|members
 * Scoped to the signed-in navigator's own organization. The member list has
 * only members who currently share with that organization.
 */
export async function GET(req: Request) {
  if (!notCrossSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const viewer = await getCurrentUser();
  const org = viewer?.membership?.organization;
  if (!viewer || (viewer.role !== "navigator" && viewer.role !== "admin") || !org) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const q = check(schemas.exportQuery, queryObject(req.url));
  if (!q.ok) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!limit("export", viewer.id)) return NextResponse.json({ error: "too many requests" }, { status: 429 });
  const type = q.data.type;
  const { t } = await getI18n();
  const month = currentMonth();
  const s = await orgStats(org.id, month, todayISO());

  const rows: unknown[][] =
    type === "summary"
      ? [
          [t("stats.csv.metric"), t("stats.csv.value")],
          ["organization", org.name],
          ["month", month],
          ["members_enrolled", s.enrolled],
          ["members_sharing", s.sharing],
          ["pct_on_track", s.pctOnTrack ?? ""],
          ["red_urgent", s.red],
          ["yellow_behind", s.yellow],
          ["green_on_track", s.green],
          ["goal_reached", s.done],
          ["packets_this_month", s.packetsMonth],
          ["packets_all_time", s.packetsAll],
          ["coverage_months_protected_estimate_12mo", s.coverageMonths],
          ["joined_via_link_30d", s.joinedViaLink30],
          ["navigator_hours_this_month", s.navigatorHoursMonth],
        ]
      : [
          [t("stats.csv.name"), t("stats.csv.email"), t("stats.csv.language"), t("stats.csv.status"), t("stats.csv.hours"), t("stats.csv.target"), t("stats.csv.left"), t("stats.csv.daysLeft"), t("stats.csv.lastActivity"), t("stats.csv.exemptions"), t("stats.csv.documented")],
          ...s.rows.map((r) => [
            r.name ?? "",
            r.email,
            r.language,
            t(`risk.${r.risk}`),
            r.total,
            r.target,
            r.remaining,
            Math.max(0, r.daysLeft),
            r.lastActivity ? r.lastActivity.toLocaleDateString("en-CA", { timeZone: appTimeZone() }) : "",
            r.exemptionsClaimed,
            r.exemptionsDocumented,
          ]),
        ];
  await audit({ actorId: viewer.id, action: "export_csv", organizationId: org.id, detail: `${type} ${month}` });
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="keepcover-${type}-${month}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
