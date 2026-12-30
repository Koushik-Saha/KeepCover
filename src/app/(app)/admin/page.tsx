import { Field } from "@/components/Field";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireRole } from "@/lib/session";
import { createOrgAction, updateUserAction } from "./actions";

const ORG_TYPES = ["clinic", "food_bank", "library", "other"] as const;
const ROLES = ["member", "navigator", "admin"] as const;
const ERRORS: Record<string, MessageKey> = {
  name: "admin.errors.name",
  type: "admin.errors.type",
  email: "admin.errors.email",
  self: "admin.selfRole",
};

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("admin.title") };
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; created?: string; updated?: string; error?: string }>;
}) {
  const admin = await requireRole("admin");
  const { t } = await getI18n();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase().slice(0, 254);

  const [orgs, users] = await Promise.all([
    prisma.organization.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { memberships: true } } } }),
    prisma.user.findMany({
      where: q ? { email: { contains: q, mode: "insensitive" } } : {},
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, email: true, role: true, membership: { select: { organizationId: true } } },
    }),
  ]);
  const errorKey = params.error ? ERRORS[params.error] : undefined;

  return (
    <div className="space-y-5">
      <h1>{t("admin.title")}</h1>
      {errorKey ? <Flash tone="error" message={t(errorKey)} /> : null}
      <Flash message={params.created ? t("admin.orgCreated") : params.updated ? t("admin.updated") : null} />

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
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
