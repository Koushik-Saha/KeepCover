import "server-only";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { consentedMemberIds } from "@/lib/access";
import { prisma } from "@/lib/db";
import { addMonths, monthRange, type MonthKey } from "@/lib/dates";
import { env } from "@/lib/env";
import { DEFAULT_REQUIRED_HOURS } from "@/lib/pace";
import { RISK_ORDER, riskOf, type Risk } from "@/lib/risk";

// No 0/O, 1/I/L: easy to read off a flyer and type on a phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LEN = 6;

export function newJoinCode(): string {
  return Array.from({ length: CODE_LEN }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export function normalizeJoinCode(raw: string | null | undefined): string | null {
  const c = (raw ?? "").trim().toUpperCase();
  return new RegExp(`^[${ALPHABET}]{6,10}$`).test(c) ? c : null;
}

export function joinLink(code: string): string {
  return `${env.appUrl}/j/${code}`;
}

async function setNewCode(orgId: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = newJoinCode();
    try {
      await prisma.organization.update({ where: { id: orgId }, data: { joinCode: code } });
      return code;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  throw new Error("Could not create a unique join code");
}

export async function ensureJoinCode(orgId: string): Promise<string> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { joinCode: true } });
  return org?.joinCode ?? setNewCode(orgId);
}

/** New code: old flyers and links stop working. */
export const rotateJoinCode = setNewCode;

export function findOrgByCode(code: string) {
  return prisma.organization.findUnique({ where: { joinCode: code }, select: { id: true, name: true, type: true } });
}

export type MemberRow = {
  id: string;
  name: string | null;
  email: string;
  language: "en" | "es";
  total: number;
  target: number;
  remaining: number;
  daysLeft: number;
  risk: Risk;
  done: boolean;
  submitted: boolean;
  lastActivity: Date | null;
  exemptionsClaimed: number;
  exemptionsDocumented: number;
};

/**
 * Consenting members of an org with this month's progress, riskiest first.
 * Only members who share with *this* org are ever returned.
 */
export async function orgMemberRows(orgId: string, month: MonthKey, today: string, q = ""): Promise<MemberRow[]> {
  const ids = await consentedMemberIds(orgId);
  if (ids.length === 0) return [];
  const search = q.trim().slice(0, 100);
  const users = await prisma.user.findMany({
    where: {
      id: { in: ids },
      role: "member",
      ...(search
        ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }] }
        : {}),
    },
    select: { id: true, name: true, email: true, preferredLanguage: true, monthlyTarget: true, exemptions: { select: { status: true } } },
  });
  const userIds = users.map((u) => u.id);
  const { start, end } = monthRange(month);
  const [sums, deadlines, last] = await Promise.all([
    prisma.hourEntry.groupBy({ by: ["userId"], where: { userId: { in: userIds }, date: { gte: start, lte: end } }, _sum: { hours: true } }),
    prisma.deadline.findMany({ where: { userId: { in: userIds }, month } }),
    prisma.hourEntry.groupBy({ by: ["userId"], where: { userId: { in: userIds } }, _max: { updatedAt: true } }),
  ]);
  const totalOf = new Map(sums.map((s) => [s.userId, s._sum.hours ?? 0]));
  const deadlineOf = new Map(deadlines.map((d) => [d.userId, d]));
  const lastOf = new Map(last.map((l) => [l.userId, l._max.updatedAt]));
  const dueDay = end.toISOString().slice(0, 10);

  const rows = users.map((u): MemberRow => {
    const d = deadlineOf.get(u.id);
    const target = d?.requiredHours ?? u.monthlyTarget ?? DEFAULT_REQUIRED_HOURS;
    const total = totalOf.get(u.id) ?? 0;
    const submitted = d?.status === "submitted";
    const r = riskOf({ total, target, month, today, dueDay, submitted });
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      language: u.preferredLanguage,
      total,
      target,
      ...r,
      submitted,
      lastActivity: lastOf.get(u.id) ?? null,
      exemptionsClaimed: u.exemptions.length,
      exemptionsDocumented: u.exemptions.filter((e) => e.status === "documented").length,
    };
  });
  return rows.sort(
    (a, b) =>
      RISK_ORDER[a.risk] - RISK_ORDER[b.risk] ||
      b.remaining - a.remaining ||
      (a.name ?? a.email).localeCompare(b.name ?? b.email),
  );
}

export type OrgStats = Awaited<ReturnType<typeof orgStats>>;

export async function orgStats(orgId: string, month: MonthKey, today: string) {
  const { start } = monthRange(month);
  const rows = await orgMemberRows(orgId, month, today);
  const ids = rows.map((r) => r.id);
  const since12 = monthRange(addMonths(month, -11)).start;

  const [enrolled, packetsMonth, packetsAll, joinedViaLink30, navHours, monthSums, deadlines] = await Promise.all([
    prisma.membership.count({ where: { organizationId: orgId, user: { role: "member" } } }),
    prisma.auditLog.count({ where: { organizationId: orgId, action: "download_packet", createdAt: { gte: start } } }),
    prisma.auditLog.count({ where: { organizationId: orgId, action: "download_packet" } }),
    prisma.membership.count({
      where: { organizationId: orgId, joinedVia: "link", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    }),
    prisma.hourEntry.aggregate({
      where: { userId: { in: ids }, enteredById: { not: null }, date: { gte: start } },
      _sum: { hours: true },
    }),
    ids.length
      ? prisma.$queryRaw<{ userId: string; month: string; total: number }[]>`
          SELECT "userId", to_char("date", 'YYYY-MM') AS month, SUM("hours")::float AS total
          FROM "HourEntry" WHERE "userId" = ANY(${ids}) AND "date" >= ${since12}
          GROUP BY 1, 2`
      : Promise.resolve([]),
    prisma.deadline.findMany({ where: { userId: { in: ids }, month: { gte: addMonths(month, -11) } } }),
  ]);

  // Coverage-months protected (estimate): member-months in the last 12 where a
  // sharing member reached their hour goal or marked the month submitted.
  const targetOf = new Map(deadlines.map((d) => [`${d.userId}|${d.month}`, d]));
  const protectedKeys = new Set<string>();
  for (const s of monthSums) {
    const key = `${s.userId}|${s.month}`;
    if (s.total >= (targetOf.get(key)?.requiredHours ?? DEFAULT_REQUIRED_HOURS)) protectedKeys.add(key);
  }
  for (const d of deadlines) if (d.status === "submitted") protectedKeys.add(`${d.userId}|${d.month}`);

  const count = (r: Risk) => rows.filter((x) => x.risk === r).length;
  const green = count("green");
  return {
    month,
    enrolled,
    sharing: rows.length,
    red: count("red"),
    yellow: count("yellow"),
    green,
    done: rows.filter((r) => r.done).length,
    pctOnTrack: rows.length ? Math.round((100 * green) / rows.length) : null,
    packetsMonth,
    packetsAll,
    coverageMonths: protectedKeys.size,
    joinedViaLink30,
    navigatorHoursMonth: navHours._sum.hours ?? 0,
    rows,
  };
}
