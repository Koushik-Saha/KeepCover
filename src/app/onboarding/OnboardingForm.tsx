"use client";

import { useActionState, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { STATE_CODES, stateEnforcementKey, type StateCode } from "@/lib/state-rules";
import { finishOnboardingAction, type OnboardingState } from "./actions";

const EXEMPTIONS = ["pregnancy", "medical", "caregiving", "student", "other"] as const;
const TOTAL = 4;

export function OnboardingForm({ defaults }: { defaults: { state: string; name: string; weekly: string; incomePath: boolean; renewalMonth: number | null } }) {
  const { t, locale } = useI18n();
  const [state, action, pending] = useActionState<OnboardingState, FormData>(finishOnboardingAction, {});
  const [step, setStep] = useState(1);
  const [usState, setUsState] = useState(defaults.state);
  const [name, setName] = useState(defaults.name);
  const [picked, setPicked] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [weekly, setWeekly] = useState(defaults.weekly);
  const [income, setIncome] = useState<boolean | null>(defaults.incomePath ? true : null);
  const [renewal, setRenewal] = useState(defaults.renewalMonth?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);

  const states = [...STATE_CODES].sort((a, b) =>
    t(`states.${a}` as MessageKey).localeCompare(t(`states.${b}` as MessageKey), locale),
  );

  const go = (n: number) => {
    setError(null);
    setStep(n);
    requestAnimationFrame(() => document.getElementById("step-heading")?.focus());
  };

  function next() {
    if (step === 1 && !usState) return setError(t("onboarding.stateError"));
    if (step === 2 && !none && picked.length === 0) return setError(t("onboarding.exemptError"));
    if (step === 3 && !weeklyValid) return setError(t("onboarding.hoursError"));
    go(step + 1);
  }

  function toggle(type: string) {
    setNone(false);
    setPicked((p) => (p.includes(type) ? p.filter((x) => x !== type) : [...p, type]));
  }

  const serverError =
    state.error === "state" ? t("onboarding.stateError") : state.error === "hours" ? t("onboarding.hoursError") : null;
  const shownError = error ?? serverError;
  const weeklyNum = Number(weekly.replace(",", "."));
  const weeklyValid = weekly.trim() !== "" && Number.isFinite(weeklyNum) && weeklyNum >= 0 && weeklyNum <= 100;

  return (
    <form action={action} noValidate>
      {/* Answers from every step are always submitted. */}
      <input type="hidden" name="state" value={usState} />
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="weeklyHours" value={weekly} />
      <input type="hidden" name="incomePath" value={income ? "1" : "0"} />
      <input type="hidden" name="renewalMonth" value={renewal} />
      {picked.map((p) => (
        <input key={p} type="hidden" name="exemptions" value={p} />
      ))}

      <p className="mb-2 font-semibold text-ink-muted">{t("onboarding.stepOf", { step, total: TOTAL })}</p>
      <div className="mb-5 flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`h-2 flex-1 rounded-full ${n <= step ? "bg-brand-700" : "bg-brand-100"}`} />
        ))}
      </div>

      {step === 1 ? (
        <section aria-labelledby="step-heading">
          <h2 id="step-heading" tabIndex={-1} className="focus:outline-none">{t("onboarding.stateTitle")}</h2>
          <p className="mb-4 mt-1">{t("onboarding.stateHint")}</p>
          <label htmlFor="ob-state" className="label">{t("onboarding.statePick")}</label>
          <select id="ob-state" className="input" value={usState} onChange={(e) => setUsState(e.target.value)}
            aria-invalid={!!shownError} aria-describedby={shownError ? "ob-error" : undefined}>
            <option value="">{t("onboarding.stateChoose")}</option>
            {states.map((code) => (
              <option key={code} value={code}>{t(`states.${code}` as MessageKey)}</option>
            ))}
          </select>
          {usState ? (
            <div aria-live="polite" className="mt-4 rounded-xl border-l-8 border-brand-700 bg-brand-50 p-3">
              <p className="text-lg font-semibold">
                {t(stateEnforcementKey(usState as StateCode), { state: t(`states.${usState}` as MessageKey) })}
              </p>
              <p className="mt-1 text-ink-muted">{t("stateRules.disclaimer")}</p>
            </div>
          ) : null}
          <label htmlFor="ob-name" className="label mt-5">
            {t("onboarding.nameLabel")} <span className="font-normal text-ink-muted">({t("common.optional")})</span>
          </label>
          <span id="ob-name-hint" className="hint">{t("onboarding.nameHint")}</span>
          <input id="ob-name" className="input" autoComplete="name" maxLength={100} value={name}
            onChange={(e) => setName(e.target.value)} aria-describedby="ob-name-hint" />
        </section>
      ) : null}

      {step === 2 ? (
        <fieldset aria-labelledby="step-heading">
          <h2 id="step-heading" tabIndex={-1} className="focus:outline-none">{t("onboarding.exemptTitle")}</h2>
          <p className="mb-4 mt-1">{t("onboarding.exemptIntro")}</p>
          <div className="space-y-2">
            {EXEMPTIONS.map((type) => (
              <label key={type} className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${picked.includes(type) ? "border-brand-700 bg-brand-50" : "border-[#8a948f] bg-white"}`}>
                <input type="checkbox" checked={picked.includes(type)} onChange={() => toggle(type)} className="h-6 w-6 shrink-0 accent-brand-700" />
                <span className="text-lg">{t(`onboarding.exempt.${type}`)}</span>
              </label>
            ))}
            <label className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${none ? "border-brand-700 bg-brand-50" : "border-[#8a948f] bg-white"}`}>
              <input type="checkbox" checked={none} onChange={(e) => { setNone(e.target.checked); if (e.target.checked) setPicked([]); }}
                className="h-6 w-6 shrink-0 accent-brand-700" />
              <span className="text-lg font-semibold">{t("onboarding.exemptNone")}</span>
            </label>
          </div>
          <p className="mt-3 text-ink-muted">{t("onboarding.exemptHelp")}</p>
        </fieldset>
      ) : null}

      {step === 3 ? (
        <section aria-labelledby="step-heading">
          <h2 id="step-heading" tabIndex={-1} className="focus:outline-none">{t("onboarding.hoursTitle")}</h2>
          <label htmlFor="ob-weekly" className="label mt-4">{t("onboarding.hoursLabel")}</label>
          <span id="ob-weekly-hint" className="hint">{t("onboarding.hoursHint")}</span>
          <input id="ob-weekly" type="number" inputMode="decimal" min={0} max={100} step={0.5} className="input text-center text-3xl font-bold"
            value={weekly} onChange={(e) => setWeekly(e.target.value)}
            aria-invalid={!!shownError} aria-describedby={shownError ? "ob-weekly-hint ob-error" : "ob-weekly-hint"} />
        </section>
      ) : null}

      {step === 4 ? (
        <section aria-labelledby="step-heading">
          <h2 id="step-heading" tabIndex={-1} className="focus:outline-none">{t("onboarding.incomeTitle")}</h2>
          <p className="mb-4 mt-1">{t("onboarding.incomeHint")}</p>
          <div className="space-y-2" role="radiogroup" aria-label={t("onboarding.incomeTitle")}>
            {([true, false] as const).map((v) => (
              <label key={String(v)} className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${income === v ? "border-brand-700 bg-brand-50" : "border-[#8a948f] bg-white"}`}>
                <input type="radio" name="incomeChoice" checked={income === v} onChange={() => setIncome(v)} className="h-6 w-6 shrink-0 accent-brand-700" />
                <span className="text-lg">{t(v ? "onboarding.incomeYes" : "onboarding.incomeNo")}</span>
              </label>
            ))}
          </div>
          <label htmlFor="ob-renewal" className="label mt-5">
            {t("onboarding.renewalLabel")} <span className="font-normal text-ink-muted">({t("common.optional")})</span>
          </label>
          <span id="ob-renewal-hint" className="hint">{t("onboarding.renewalHint")}</span>
          <select id="ob-renewal" className="input" value={renewal} onChange={(e) => setRenewal(e.target.value)} aria-describedby="ob-renewal-hint">
            <option value="">{t("onboarding.renewalUnknown")}</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, m - 1, 1)))}
              </option>
            ))}
          </select>
        </section>
      ) : null}

      {shownError ? <p id="ob-error" role="alert" className="field-error mt-3">{shownError}</p> : null}

      <div className="mt-6 flex gap-3">
        {step > 1 ? (
          <button key="back" type="button" className="btn-secondary flex-1" onClick={() => go(step - 1)}>{t("onboarding.back")}</button>
        ) : null}
        {step < TOTAL ? (
          <button key="next" type="button" className="btn-primary flex-[2]" onClick={next}>{t("onboarding.next")}</button>
        ) : (
          <button key="finish" type="submit" className="btn-primary flex-[2]" disabled={pending}
            onClick={(e) => { if (income === null) { e.preventDefault(); setError(t("onboarding.incomeError")); } }}>
            {pending ? t("common.saving") : t("onboarding.finish")}
          </button>
        )}
      </div>
    </form>
  );
}
