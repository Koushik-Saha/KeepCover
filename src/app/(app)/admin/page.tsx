import { Field } from "@/components/Field";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireRole } from "@/lib/session";
import Link from "next/link";
import { adminOverview } from "@/lib/admin-stats";
import { createOrgAction, createOrgFromPilotAction, deleteUserAction, inviteNavigatorAction, removeNavigatorAction, setPilotStatusAction, updateUserAction } from "./actions";
import { appTimeZone, currentMonth, formatDay, formatHours } from "@/lib/dates";

const ORG_TYPES = ["clinic", "food_bank", "library", "other"] as const;
const ROLES = ["member", "navigator", "admin"] as const;
const ERRORS: Record<string, MessageKey> = {
  name: "admin.errors.name",
  type: "admin.errors.type",
  email: "admin.errors.email",
  self: "admin.selfRole",
  inviteEmail: "admin.errors.inviteEmail",
  inviteOrg: "admin.errors.inviteOrg",
  memberAccount: "admin.errors.memberAccount",
  otherOrg: "admin.errors.otherOrg",
  admin: "admin.errors.admin",
  deleteConfirm: "admin.errors.deleteConfirm",
  deleteSelf: "admin.errors.deleteSelf",
};

const mask = (email: string | null | undefined) => {
  if (!email) return "—";
  const [l, d] = email.split("@");
  return `${l.slice(0, 1)}***@${d ?? ""}`;
};

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("admin.title") };
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; created?: string; updated?: string; error?: string; invited?: string; removed?: string; pilot?: string; deleted?: string }>;
}) {
  const admin = await requireRole("admin");
  const { t, intl } = await getI18n();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase().slice(0, 254);

  const [ov, orgs, users, navigators, auditRows, pilots] = await Promise.all([
    adminOverview(new Date(), currentMonth()),
    prisma.organization.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { memberships: true } } } }),
    prisma.user.findMany({
      where: q ? { email: { contains: q, mode: "insensitive" } } : {},
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, email: true, role: true, membership: { select: { organizationId: true } } },
    }),
    prisma.user.findMany({
      where: { role: "navigator" },
      orderBy: { email: "asc" },
      select: { id: true, email: true, membership: { select: { organization: { select: { name: true } } } } },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actor: { select: { email: true } },
        member: { select: { email: true } },
        organization: { select: { name: true } },
      },
    }),
    prisma.pilotRequest.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 50,
      include: { organization: { select: { name: true } } },
    }),
  ]);
  const errorKey = params.error ? ERRORS[params.error] : undefined;

  return (
    <div className="space-y-5">
      <h1>{t("admin.title")}</h1>
      {errorKey ? <Flash tone="error" message={t(errorKey)} /> : null}
      <Flash
        message={
          params.created
            ? t("admin.orgCreated")
            : params.updated
              ? t("admin.updated")
              : params.invited
                ? t("admin.invited", { email: params.invited.slice(0, 254) })
                : params.removed
                  ? t("admin.removed")
                  : params.deleted
                    ? t("admin.userDeleted")
                    : params.pilot === "org"
                    ? t("admin.pilotOrgCreated")
                    : params.pilot === "updated"
                      ? t("admin.pilotUpdated")
                      : null
        }
      />

      <section id="overview" className="card" aria-labelledby="overview-heading">
        <h2 id="overview-heading">{t("admin.overviewTitle")}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              ["members", ov.members, null],
              ["onboarded", ov.onboarded, null],
              ["newMembers7", ov.newMembers7, null],
              ["active30", ov.active30, null],
              ["sharing", ov.sharing, null],
              ["remindersOff", ov.remindersOff, null],
              ["orgs", ov.orgs, null],
              ["navigators", ov.navigators, null],
              ["pilotsNew", ov.pilots.new, null],
              ["pilotsTotal", ov.pilots.total, null],
              ["reminders7", ov.reminders7.total, t("admin.ov.remindersSplit", ov.reminders7)],
              ["reminders30", ov.reminders30.total, t("admin.ov.remindersSplit", ov.reminders30)],
              ["entriesMonth", ov.entriesMonth, null],
              ["hoursMonth", formatHours(ov.hoursMonth, intl), null],
              ["packets30", ov.packets30, null],
              ["errors24", ov.errors24, null],
            ] as const
          ).map(([key, value, sub]) => (
            <div key={key} className="rounded-xl bg-brand-50 p-3">
              <dt className="text-sm font-semibold text-ink-muted">{t(`admin.ov.${key}`)}</dt>
              <dd className="text-2xl font-bold" data-stat={key}>
                {value}
              </dd>
              {sub ? <dd className="text-sm text-ink-muted">{sub}</dd> : null}
            </div>
          ))}
        </dl>
        <Link href="/admin/errors" className="btn-secondary mt-4 w-full">
          {t("admin.errorsLink")}
          {ov.errorGroups ? ` (${ov.errorGroups})` : ""}
        </Link>
      </section>

      <section id="pilots" className="card" aria-labelledby="pilots-heading">
        <h2 id="pilots-heading">{t("admin.pilotsTitle")}</h2>
        {pilots.length === 0 ? (
          <p className="mt-2 text-ink-muted">{t("admin.pilotsEmpty")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-black/10">
            {pilots.map((p) => (
              <li key={p.id} className="space-y-1 py-3" data-testid="pilot-row">
                <p className="font-bold">
                  {p.orgName} · {t(`orgTypes.${p.orgType}`)}
                </p>
                <p className="text-ink-muted">
                  {p.city}, {p.state} · {t(`pilot.sizes.${p.membersServed}` as MessageKey)}
                </p>
                <p className="break-all">
                  {p.contactName} · <a href={`mailto:${p.contactEmail}`} className="underline">{p.contactEmail}</a>
                  {p.contactPhone ? ` · ${p.contactPhone}` : ""}
                </p>
                {p.message ? <p className="whitespace-pre-line rounded-lg bg-black/5 p-2">{p.message}</p> : null}
                <p className="text-ink-muted">
                  {t("admin.pilotReceived", { date: formatDay(p.createdAt, intl, { timeZone: appTimeZone() }) })}
                  {p.notifiedAt ? "" : ` · ${t("admin.pilotNotNotified")}`}
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={setPilotStatusAction} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <label className="flex flex-col">
                      <span className="font-semibold">{t("admin.pilotStatusLabel")}</span>
                      <select name="status" defaultValue={p.status} className="input">
                        {(["new", "contacted", "approved", "declined"] as const).map((st) => (
                          <option key={st} value={st}>
                            {t(`admin.pilotStatuses.${st}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <SubmitButton variant="secondary">{t("admin.pilotSave")}</SubmitButton>
                  </form>
                  {p.organization ? (
                    <p className="font-semibold">{t("admin.pilotLinked", { org: p.organization.name })}</p>
                  ) : (
                    <form action={createOrgFromPilotAction}>
                      <input type="hidden" name="id" value={p.id} />
                      <SubmitButton>{t("admin.pilotCreateOrg")}</SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="invite" className="card" aria-labelledby="invite-heading">
        <h2 id="invite-heading">{t("admin.inviteTitle")}</h2>
        <p className="mt-1">{t("admin.inviteHint")}</p>
        <form action={inviteNavigatorAction} className="mt-3">
          <Field id="invite-email" label={t("admin.inviteEmail")}>
            <input id="invite-email" name="email" type="email" inputMode="email" autoComplete="off" required className="input" />
          </Field>
          <Field id="invite-org" label={t("admin.inviteOrg")}>
            <select id="invite-org" name="organizationId" required className="input" defaultValue="">
              <option value="" disabled>
                {t("settings.orgNoneOption")}
              </option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <SubmitButton className="w-full">{t("admin.inviteButton")}</SubmitButton>
        </form>
        <h3 className="mt-5 text-lg font-bold">{t("admin.navigatorsTitle")}</h3>
        {navigators.length === 0 ? (
          <p className="text-ink-muted">{t("admin.navigatorsNone")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-black/10">
            {navigators.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 break-all">
                  <span className="font-semibold">{n.email}</span>
                  <span className="block text-ink-muted">{n.membership?.organization.name ?? t("admin.noOrg")}</span>
                </span>
                {n.membership ? (
                  <form action={removeNavigatorAction}>
                    <input type="hidden" name="userId" value={n.id} />
                    <SubmitButton variant="danger">
                      {t("admin.removeNavigator")} <span className="sr-only">{n.email}</span>
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="audit" className="card" aria-labelledby="audit-heading">
        <h2 id="audit-heading">{t("admin.auditTitle")}</h2>
        {auditRows.length === 0 ? (
          <p className="mt-2 text-ink-muted">{t("admin.auditNone")}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-base">
            {auditRows.map((a) => (
              <li key={a.id} className="break-words">
                {t("admin.auditRow", {
                  date: formatDay(a.createdAt, intl, { timeZone: appTimeZone(), hour: "numeric", minute: "2-digit" }),
                  actor: mask(a.actor?.email),
                  action: t(`audit.${a.action}` as MessageKey),
                  member: a.member ? t("admin.auditMember", { member: mask(a.member.email) }) : "",
                })}
                {a.organization ? <span className="text-ink-muted"> · {a.organization.name}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="orgs" className="card" aria-labelledby="orgs-heading">
        <h2 id="orgs-heading">{t("admin.orgs")}</h2>
        <ul className="mt-2 divide-y divide-black/10">
          {orgs.map((o) => (
            <li key={o.id} className="py-2">
              <p className="font-bold">{o.name}</p>
              <p className="text-ink-muted">
                {t(`orgTypes.${o.type}`)} · {o.contactEmail} · {t("admin.orgMembers", { count: o._count.memberships })}
              </p>
            </li>
          ))}
        </ul>
        <form action={createOrgAction} className="mt-4 border-t border-black/10 pt-4">
          <h3 className="mb-3 text-lg font-bold">{t("admin.orgCreate")}</h3>
          <Field id="org-name" label={t("admin.orgName")}>
            <input id="org-name" name="name" required maxLength={120} className="input" />
          </Field>
          <Field id="org-type" label={t("admin.orgType")}>
            <select id="org-type" name="type" required className="input" defaultValue="">
              <option value="" disabled>
                {t("settings.orgNoneOption")}
              </option>
              {ORG_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`orgTypes.${type}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="org-email" label={t("admin.orgContact")}>
            <input id="org-email" name="contactEmail" type="email" required className="input" />
          </Field>
          <SubmitButton className="w-full">{t("admin.orgCreate")}</SubmitButton>
        </form>
      </section>

      <section id="users" className="card" aria-labelledby="users-heading">
        <h2 id="users-heading">{t("admin.users")}</h2>
        <form method="get" action="/admin#users" className="mt-3 flex items-end gap-2" role="search">
          <div className="flex-1">
            <label htmlFor="q" className="label">
              {t("admin.searchLabel")}
            </label>
            <input id="q" name="q" type="search" defaultValue={q} className="input" />
          </div>
          <button type="submit" className="btn-secondary">
            {t("admin.search")}
          </button>
        </form>
        {users.length === 0 ? (
          <p className="mt-3 text-ink-muted">{t("admin.noUsers")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-black/10">
            {users.map((u) => (
              <li key={u.id} className="py-3">
                <form action={updateUserAction} className="space-y-2">
                  <p className="break-all font-bold">{u.email}</p>
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="q" value={q} />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`role-${u.id}`} className="label text-base">
                        {t("admin.role")}
                      </label>
                      <select
                        id={`role-${u.id}`}
                        name="role"
                        defaultValue={u.role}
                        className="input"
                        disabled={u.id === admin.id}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {t(`roles.${r}`)}
                          </option>
                        ))}
                      </select>
                      {u.id === admin.id ? <input type="hidden" name="role" value={u.role} /> : null}
                    </div>
                    <div>
                      <label htmlFor={`org-${u.id}`} className="label text-base">
                        {t("admin.org")}
                      </label>
                      <select
                        id={`org-${u.id}`}
                        name="organizationId"
                        defaultValue={u.membership?.organizationId ?? ""}
                        className="input"
                      >
                        <option value="">{t("admin.noOrg")}</option>
                        {orgs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <SubmitButton variant="secondary" className="w-full sm:w-auto">
                    {t("admin.update")}
                  </SubmitButton>
                </form>
                {u.id !== admin.id ? (
                  <details className="mt-2">
                    <summary className="btn-link cursor-pointer text-danger-700">{t("admin.deleteUser")}</summary>
                    <form action={deleteUserAction} className="mt-2 space-y-2">
                      <p className="text-ink-muted">{t("admin.deleteUserHint")}</p>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="q" value={q} />
                      <label htmlFor={`del-${u.id}`} className="label text-base">
                        {t("admin.deleteUserConfirm", { email: u.email })}
                      </label>
                      <input id={`del-${u.id}`} name="confirm" type="email" autoComplete="off" className="input" required />
                      <SubmitButton variant="danger" className="w-full sm:w-auto">
                        {t("admin.deleteUserButton")}
                      </SubmitButton>
                    </form>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
