"use client";

import { useActionState, useEffect, useRef } from "react";
import { describedBy, Field } from "@/components/Field";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { ORG_TYPES, PILOT_FIELDS, SIZES, type PilotField } from "@/lib/pilot-fields";
import { submitPilotAction, type PilotState } from "./actions";

export function PilotForm({ states }: { states: { code: string; name: string }[] }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState<PilotState, FormData>(submitPilotAction, { status: "idle" });
  const summaryRef = useRef<HTMLDivElement>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (state.status === "error") summaryRef.current?.focus();
    if (state.status === "sent") thanksRef.current?.focus();
  }, [state]);

  if (state.status === "sent") {
    return (
      <div className="rounded-xl bg-ok-50 p-4 ring-1 ring-ok-700/30" role="status">
        <h2 ref={thanksRef} tabIndex={-1} className="text-ok-700 focus:outline-none">
          {t("pilot.thanksTitle")}
        </h2>
        <p className="mt-2 text-lg">{t("pilot.thanksBody", { org: state.org, email: state.email })}</p>
      </div>
    );
  }

  const errors = state.status === "error" ? state.errors : {};
  const values = state.status === "error" ? state.values : null;
  const v = (f: PilotField) => values?.[f] ?? "";
  const err = (f: PilotField) => (errors[f] ? t(`pilot.errors.${f}` as MessageKey) : undefined);
  const common = (f: PilotField, hint?: string) => ({
    id: f,
    name: f,
    defaultValue: v(f),
    "aria-invalid": !!errors[f] || undefined,
    "aria-describedby": describedBy(f, hint, err(f)),
  });
  const firstBad = PILOT_FIELDS.find((f) => errors[f]);

  return (
    <form action={action} noValidate className="mt-2" key={state.status === "error" ? JSON.stringify(values) : "new"}>
      {state.status === "error" ? (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="mb-4 rounded-xl bg-danger-50 p-3 font-semibold text-danger-700 ring-1 ring-danger-700/30">
          {errors.rate ? t("pilot.errors.rate") : t("pilot.errors.form")}
          {firstBad ? (
            <a href={`#${firstBad}`} className="ml-1 underline">
              {t(`pilot.${firstBad}` as MessageKey)}
            </a>
          ) : null}
        </div>
      ) : null}
      <Field id="orgName" label={t("pilot.orgName")} error={err("orgName")}>
        <input {...common("orgName")} autoComplete="organization" maxLength={120} required className="input" />
      </Field>
      <Field id="orgType" label={t("pilot.orgType")} error={err("orgType")}>
        <select {...common("orgType")} required className="input">
          <option value="">{t("pilot.choose")}</option>
          {ORG_TYPES.map((o) => (
            <option key={o} value={o}>
              {t(`orgTypes.${o}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id="city" label={t("pilot.city")} error={err("city")}>
        <input {...common("city")} autoComplete="address-level2" maxLength={80} required className="input" />
      </Field>
      <Field id="state" label={t("pilot.state")} error={err("state")}>
        <select {...common("state")} required className="input">
          <option value="">{t("pilot.choose")}</option>
          {states.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="contactName" label={t("pilot.contactName")} error={err("contactName")}>
        <input {...common("contactName")} autoComplete="name" maxLength={100} required className="input" />
      </Field>
      <Field id="contactEmail" label={t("pilot.contactEmail")} error={err("contactEmail")}>
        <input {...common("contactEmail")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} required className="input" />
      </Field>
      <Field id="contactPhone" label={t("pilot.contactPhone")} optionalLabel={t("common.optional")} error={err("contactPhone")}>
        <input {...common("contactPhone")} type="tel" inputMode="tel" autoComplete="tel-national" className="input" />
      </Field>
      <Field id="membersServed" label={t("pilot.membersServed")} error={err("membersServed")}>
        <select {...common("membersServed")} required className="input">
          <option value="">{t("pilot.choose")}</option>
          {SIZES.map((s) => (
            <option key={s} value={s}>
              {t(`pilot.sizes.${s}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id="message" label={t("pilot.message")} optionalLabel={t("common.optional")} error={err("message")}>
        <textarea {...common("message")} rows={3} maxLength={1000} className="input min-h-[96px] py-2" />
      </Field>
      {/* Honeypot: hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">{t("pilot.honeypot")}</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? t("common.saving") : t("pilot.submit")}
      </button>
    </form>
  );
}
