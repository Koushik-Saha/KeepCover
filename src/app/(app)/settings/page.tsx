import Link from "next/link";
import { Field } from "@/components/Field";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { getActiveConsent } from "@/lib/access";
import { prisma } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireUser } from "@/lib/session";
import { STATE_CODES } from "@/lib/state-rules";
import { appTimeZone, formatDay } from "@/lib/dates";
import { smsIsLive } from "@/lib/reminders/providers";
import { replyDomain } from "@/lib/reminders/tokens";
import {
  addHelperAction,
  removeHelperAction,
  saveRemindersAction,
  joinOrgAction,
  leaveOrgAction,
  saveSettingsAction,
  setConsentAction,
} from "./actions";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("settings.title") };
}

function formatPhone(p: string | null) {
  return p ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : "";
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; helper?: string; helperError?: string }>;
}) {
  const user = await requireUser();
  const { t, intl } = await getI18n();
  const params = await searchParams;
  const [orgs, consent, prefs, helper, recent, looked] = await Promise.all([
    prisma.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, type: true } }),
    getActiveConsent(user.id),
    prisma.user.findUnique({ where: { id: user.id }, select: { remindersEnabled: true, smsRemindersEnabled: true } }),
    prisma.trustedHelper.findFirst({ where: { userId: user.id, revokedAt: null }, orderBy: { createdAt: "desc" } }),
    prisma.reminderLog.findMany({
      where: { userId: user.id, recipient: "member", status: { not: "failed" } },
      orderBy: { sentAt: "desc" },
      take: 5,
      select: { id: true, type: true, channel: true, sentAt: true },
    }),
    prisma.auditLog.findMany({
      where: { memberId: user.id, actorId: { not: user.id } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, action: true, createdAt: true, organization: { select: { name: true } } },
    }),
  ]);
  const helperError = params.helperError && /^[a-zA-Z]+$/.test(params.helperError) ? params.helperError : null;
  const org = user.membership?.organization ?? null;
  const sharing = !!org && consent?.organizationId === org.id;
  const isMember = user.role === "member";

  return (
    <div className="space-y-5">
      <h1>{t("settings.title")}</h1>
      <Flash
        message={
          params.helper === "added"
            ? t("helper.added")
            : params.helper === "removed"
              ? t("helper.removed")
              : params.saved
                ? t("settings.saved")
                : null
        }
      />

      <section className="card" aria-labelledby="profile-heading">
        <h2 id="profile-heading">{t("settings.profile")}</h2>
        <dl className="mb-4 mt-3">
          <dt className="label">{t("settings.emailLabel")}</dt>
          <dd className="break-all text-lg">{user.email}</dd>
          <dd className="text-ink-muted">{t("settings.emailNote")}</dd>
        </dl>
        <form action={saveSettingsAction}>
          <Field id="name" label={t("settings.nameLabel")} hint={t("settings.nameHint")} optionalLabel={t("common.optional")}>
            <input id="name" name="name" autoComplete="name" maxLength={100} defaultValue={user.name ?? ""} className="input" aria-describedby="name-hint" />
          </Field>
          {isMember ? (
            <>
              <Field id="state" label={t("settings.stateLabel")} hint={t("settings.goalLine", { target: user.monthlyTarget })}>
                <select id="state" name="state" defaultValue={user.state ?? ""} className="input" aria-describedby="state-hint">
                  <option value="">{t("onboarding.stateChoose")}</option>
                  {STATE_CODES.map((code) => (
                    <option key={code} value={code}>{t(`states.${code}` as MessageKey)}</option>
                  ))}
                </select>
              </Field>
              <Field
                id="weeklyHours"
                label={t("settings.weeklyLabel")}
                optionalLabel={t("common.optional")}
                error={params.error === "weekly" ? t("onboarding.hoursError") : undefined}
              >
                <input id="weeklyHours" name="weeklyHours" type="number" inputMode="decimal" min={0} max={100} step={0.5}
                  defaultValue={user.usualWeeklyHours ?? ""} className="input" />
              </Field>
              <Field id="incomePath" label={t("settings.incomeLabel")} hint={t("settings.incomeHint")}>
                <select id="incomePath" name="incomePath" defaultValue={user.incomePath ? "1" : "0"} className="input" aria-describedby="incomePath-hint">
                  <option value="1">{t("settings.incomeYes")}</option>
                  <option value="0">{t("settings.incomeNo")}</option>
                </select>
              </Field>
              <Field id="renewalMonth" label={t("settings.renewalLabel")} hint={t("settings.renewalHint")} optionalLabel={t("common.optional")}>
                <select id="renewalMonth" name="renewalMonth" defaultValue={user.renewalMonth?.toString() ?? ""} className="input" aria-describedby="renewalMonth-hint">
                  <option value="">{t("settings.renewalUnknown")}</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {new Intl.DateTimeFormat(intl, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, m - 1, 1)))}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : null}
          <Field
            id="phone"
            label={t("settings.phone")}
            hint={t("settings.phoneHint")}
            optionalLabel={t("common.optional")}
            error={params.error === "phone" ? t("settings.phoneInvalid") : undefined}
          >
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              defaultValue={formatPhone(user.phone)}
              className="input"
              aria-describedby={params.error === "phone" ? "phone-hint phone-error" : "phone-hint"}
              aria-invalid={params.error === "phone"}
            />
          </Field>
          <Field id="language" label={t("settings.language")}>
            <select id="language" name="language" defaultValue={user.preferredLanguage} className="input">
              <option value="en" lang="en">English</option>
              <option value="es" lang="es">Español</option>
            </select>
          </Field>
          <SubmitButton className="w-full">{t("settings.save")}</SubmitButton>
        </form>
      </section>

      {isMember ? (
        <>
          <section id="reminders" className="card" aria-labelledby="reminders-heading">
            <h2 id="reminders-heading">{t("settings.remindersTitle")}</h2>
            <form action={saveRemindersAction} className="mt-3">
              <label className="flex min-h-tap items-center gap-3 text-lg">
                <input type="checkbox" name="reminders" defaultChecked={prefs?.remindersEnabled} aria-describedby="reminders-hint" className="h-6 w-6 shrink-0 accent-brand-700" />
                {t("settings.reminders")}
              </label>
              <p id="reminders-hint" className="mb-3 text-ink-muted">{t("settings.remindersHint")}</p>
              <label className="flex min-h-tap items-center gap-3 text-lg">
                <input
                  type="checkbox"
                  name="sms"
                  defaultChecked={prefs?.smsRemindersEnabled}
                  disabled={!user.phone}
                  aria-describedby="sms-hint"
                  className="h-6 w-6 shrink-0 accent-brand-700"
                />
                {t("settings.sms")}
              </label>
              <p id="sms-hint" className="mb-4 text-ink-muted">
                {!user.phone ? t("settings.smsNeedsPhone") : !smsIsLive() ? t("settings.smsTesting") : null}
              </p>
              <SubmitButton variant="secondary" className="w-full">{t("settings.remindersSave")}</SubmitButton>
            </form>
            {!prefs?.remindersEnabled ? (
              <p className="mt-3 font-semibold" role="status">{t("settings.remindersOff")}</p>
            ) : null}
            {replyDomain() ? (
              <>
                <h3 className="mt-5 text-lg font-semibold">{t("settings.replyTitle")}</h3>
                <p className="mt-1">{t("settings.replyHow")}</p>
              </>
            ) : null}
            <h3 className="mt-5 text-lg font-semibold">{t("settings.recent")}</h3>
            {recent.length ? (
              <ul className="mt-1 space-y-1">
                {recent.map((r) => (
                  <li key={r.id}>
                    {t("settings.recentRow", {
                      type: t(`reminders.types.${r.type}` as MessageKey),
                      channel: t(`reminders.channels.${r.channel}` as MessageKey),
                      date: formatDay(r.sentAt, intl),
                    })}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-ink-muted">{t("settings.recentNone")}</p>
            )}
          </section>

          <section id="helper" className="card" aria-labelledby="helper-heading">
            <h2 id="helper-heading">{t("helper.title")}</h2>
            <p className="mt-2">{t("helper.intro")}</p>
            {helper ? (
              <>
                <p className="mt-3 break-words text-lg font-semibold">{t("helper.current", { name: helper.name, email: helper.email })}</p>
                {helper.helperOptedOutAt ? <p className="mt-1">{t("helper.stopped", { name: helper.name })}</p> : null}
                <form action={removeHelperAction} className="mt-3">
                  <SubmitButton variant="danger" className="w-full">{t("helper.remove")}</SubmitButton>
                </form>
              </>
            ) : (
              <p className="mt-3 text-lg font-semibold">{t("helper.none")}</p>
            )}
            <details className="mt-4" open={!helper || !!helperError}>
              <summary className="btn-link cursor-pointer">{helper ? t("helper.replace") : t("helper.add")}</summary>
              <form action={addHelperAction} className="mt-3" noValidate>
                {helperError ? (
                  <p id="helper-error" role="alert" className="mb-3 font-semibold text-danger-700">
                    {t(`helper.errors.${helperError}` as MessageKey)}
                  </p>
                ) : null}
                <Field id="helperName" label={t("helper.name")}>
                  <input id="helperName" name="helperName" maxLength={60} autoComplete="off" className="input" required />
                </Field>
                <Field id="helperEmail" label={t("helper.email")}>
                  <input id="helperEmail" name="helperEmail" type="email" inputMode="email" autoComplete="off" maxLength={254} className="input" required />
                </Field>
                <Field id="helperLanguage" label={t("helper.language")}>
                  <select id="helperLanguage" name="helperLanguage" defaultValue={user.preferredLanguage} className="input">
                    <option value="en" lang="en">English</option>
                    <option value="es" lang="es">Español</option>
                  </select>
                </Field>
                <Field id="memberLabel" label={t("helper.memberLabel")} hint={t("helper.memberLabelHint")}>
                  <input id="memberLabel" name="memberLabel" maxLength={60} defaultValue={user.name?.split(" ")[0] ?? ""} className="input" aria-describedby="memberLabel-hint" required />
                </Field>
                <label className="mb-4 flex items-start gap-3 text-lg">
                  <input type="checkbox" name="helperConsent" className="mt-1 h-6 w-6 shrink-0 accent-brand-700" required />
                  <span>{t("helper.consent")}</span>
                </label>
                <SubmitButton className="w-full">{helper ? t("helper.replace") : t("helper.add")}</SubmitButton>
              </form>
            </details>
          </section>

          <section className="card">
            <Link href="/exemptions" className="btn-secondary w-full">
              {t("wallet.title")}
            </Link>
          </section>

          <section id="org" className="card" aria-labelledby="org-heading">
            <h2 id="org-heading">{t("settings.orgTitle")}</h2>
            <p className="mt-2">{t("settings.orgIntro")}</p>
            <p className="mt-3 text-lg font-semibold">
              {org ? t("settings.orgCurrent", { name: org.name }) : t("settings.orgNone")}
            </p>
            <form action={joinOrgAction} className="mt-3">
              <Field id="organizationId" label={t("settings.orgPick")}>
                <select id="organizationId" name="organizationId" defaultValue={org?.id ?? ""} className="input" required>
                  <option value="" disabled>
                    {t("settings.orgNoneOption")}
                  </option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({t(`orgTypes.${o.type}`)})
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton variant="secondary" className="w-full">
                {t("settings.orgJoin")}
              </SubmitButton>
            </form>
            {org ? (
              <form action={leaveOrgAction} className="mt-3">
                <SubmitButton variant="danger" className="w-full">
                  {t("settings.orgLeave")}
                </SubmitButton>
              </form>
            ) : null}
          </section>

          <section id="consent" className="card" aria-labelledby="consent-heading">
            <h2 id="consent-heading">{t("settings.consentTitle")}</h2>
            {org ? (
              <>
                <p className="mt-2">{t("settings.consentIntro", { name: org.name })}</p>
                <p className="mt-3 text-lg font-semibold" role="status">
                  {sharing ? t("settings.consentOn", { name: org.name }) : t("settings.consentOff")}
                </p>
                <form action={setConsentAction} className="mt-3">
                  <input type="hidden" name="grant" value={sharing ? "0" : "1"} />
                  <SubmitButton variant={sharing ? "danger" : "primary"} className="w-full">
                    {sharing ? t("settings.consentRevoke") : t("settings.consentGrant")}
                  </SubmitButton>
                </form>
              </>
            ) : (
              <p className="mt-2">{t("settings.consentNeedsOrg")}</p>
            )}
          </section>

          <section id="who-looked" className="card" aria-labelledby="looked-heading">
            <h2 id="looked-heading">{t("settings.whoLooked")}</h2>
            {looked.length === 0 ? (
              <p className="mt-2 text-ink-muted">{t("settings.whoLookedNone")}</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {looked.map((a) => (
                  <li key={a.id}>
                    {t("settings.whoLookedRow", {
                      date: formatDay(a.createdAt, intl, { timeZone: appTimeZone() }),
                      org: a.organization?.name ?? "—",
                      action: t(`audit.${a.action}` as MessageKey),
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      <section id="data" className="card" aria-labelledby="data-heading">
        <h2 id="data-heading">{t("settings.dataTitle")}</h2>
        <a href="/api/me/export" className="btn-secondary mt-3 w-full" download>
          {t("settings.dataExport")}
        </a>
        <p className="mt-4 text-ink-muted">{t("settings.dataDeleteHint")}</p>
        <Link href="/delete-data?confirm=1#confirm-h" className="btn-danger mt-2 w-full">
          {t("settings.dataDelete")}
        </Link>
      </section>
    </div>
  );
}
