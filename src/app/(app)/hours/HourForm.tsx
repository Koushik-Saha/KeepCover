"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CategoryIcon } from "@/components/CategoryIcon";
import { compressImage } from "@/lib/compress-image";
import { CATEGORIES, parseHours, validateEntry, type EntryErrors } from "@/lib/entry-validation";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { enqueue, newClientId, sendEntry, toFormData } from "@/lib/offline-queue";

const QUICK_HOURS = [1, 2, 4, 8];
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export type HourFormDefaults = {
  id?: string;
  date: string;
  hours: string;
  category: string;
  note: string;
  hasProof: boolean;
  proofUrl?: string;
};

function localISO(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
function shiftDay(day: string, delta: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

export function HourForm({ defaults, today: serverToday, userId }: { defaults: HourFormDefaults; today: string; userId: string }) {
  const { t, intl } = useI18n();
  const router = useRouter();
  const isEdit = !!defaults.id;
  // The phone's own date wins (the page may have been opened from the offline cache).
  // The server's "today" (APP_TIMEZONE) can differ from the phone's by a day,
  // so a new entry switches to the phone's date once it's known.
  const [today, setToday] = useState(serverToday);
  const [date, setDate] = useState(defaults.date);
  useEffect(() => {
    const local = localISO();
    setToday(local);
    if (!defaults.id && defaults.date === serverToday) setDate(local);
  }, [defaults.id, defaults.date, serverToday]);
  const yesterday = shiftDay(today, -1);

  const [showDateInput, setShowDateInput] = useState(isEdit && defaults.date !== serverToday);
  const [hours, setHours] = useState(defaults.hours);
  const [category, setCategory] = useState(defaults.category);
  const [note, setNote] = useState(defaults.note);
  const [proof, setProof] = useState<{ blob: Blob; name: string; preview: string | null } | null>(null);
  const [removeProof, setRemoveProof] = useState(false);
  const [working, setWorking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<EntryErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [queuedMsg, setQueuedMsg] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const fileRef = useRef<HTMLInputElement>(null);
  const nf = new Intl.NumberFormat(intl);

  useEffect(() => () => { if (proof?.preview) URL.revokeObjectURL(proof.preview); }, [proof]);

  const err = (key?: string) => (key ? t(`hours.errors.${key}` as MessageKey) : undefined);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrors((x) => ({ ...x, proof: undefined }));
    setWorking(true);
    const { blob, name } = await compressImage(file);
    setWorking(false);
    const type = blob.type || file.type;
    if (!ACCEPTED.includes(type)) return setErrors((x) => ({ ...x, proof: "fileType" }));
    if (blob.size > MAX_BYTES) return setErrors((x) => ({ ...x, proof: "fileSize" }));
    setProof({ blob, name, preview: type.startsWith("image/") ? URL.createObjectURL(blob) : null });
  }

  function stepHours(delta: number) {
    const current = parseHours(hours) || 0;
    const next = Math.min(24, Math.max(0.5, current + delta));
    setHours(String(next));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setQueuedMsg(false);
    const input = { date, hours: parseHours(hours), category, note: note.trim() };
    const v = validateEntry(input, today);
    setErrors(v);
    if (Object.keys(v).length) {
      document.getElementById(v.date ? "date-chips" : v.hours ? "hours" : v.category ? "category-legend" : "note")?.focus();
      return;
    }
    setBusy(true);

    const item = {
      clientId: newClientId(),
      date,
      hours: String(input.hours),
      category,
      note: input.note,
      proof: proof?.blob ?? null,
      proofName: proof?.name,
    };

    if (isEdit) {
      const fd = toFormData(item);
      if (removeProof) fd.set("removeProof", "on");
      try {
        const res = await fetch(`/api/entries/${defaults.id}`, { method: "PATCH", body: fd });
        const body = await res.json().catch(() => ({}));
        if (res.ok) {
          router.push(`/hours?month=${body.month}&saved=1`);
          router.refresh();
          return;
        }
        if (res.status === 401) return router.push("/login");
        setErrors(body.errors ?? {});
        if (body.errors?.form) setFormError(err(body.errors.form) ?? null);
      } catch {
        setFormError(t("offline.editOffline"));
      }
      setBusy(false);
      return;
    }

    const queueIt = async () => {
      await enqueue({ ...item, userId, queuedAt: Date.now() });
      setQueuedMsg(true);
      setHours("");
      setNote("");
      setProof(null);
      setCategory("");
      setBusy(false);
      window.scrollTo({ top: 0 });
    };

    if (typeof navigator !== "undefined" && navigator.onLine === false) return queueIt();
    const result = await sendEntry(toFormData(item));
    if (result === "ok") {
      router.push("/dashboard?saved=1");
      router.refresh();
      return;
    }
    if (result === "offline") return queueIt();
    if (result === "auth") return router.push("/login");
    if (result === "server") setFormError(t("common.errorGeneric"));
    else setErrors(result.errors as EntryErrors);
    setBusy(false);
  }

  const dateChoice = date === today && !showDateInput ? "today" : date === yesterday && !showDateInput ? "yesterday" : "other";
  const chip = (active: boolean) =>
    `btn min-h-tap flex-1 border-2 px-2 text-base ${active ? "border-brand-700 bg-brand-700 text-white" : "border-brand-700 bg-white text-brand-700"}`;

  return (
    <form onSubmit={onSubmit} method="post" noValidate>
      {queuedMsg ? (
        <p role="status" className="mb-4 rounded-xl bg-warn-50 p-3 text-lg font-semibold text-warn-800">
          {t("offline.queued")}
        </p>
      ) : null}
      {formError ? (
        <p role="alert" className="mb-4 rounded-xl bg-danger-50 p-3 font-semibold text-danger-700">
          {formError}
        </p>
      ) : null}

      {/* Date */}
      <fieldset className="mb-5" aria-describedby={errors.date ? "date-error" : undefined}>
        <legend className="label">{t("hours.date")}</legend>
        <div id="date-chips" tabIndex={-1} className="flex gap-2">
          <button type="button" className={chip(dateChoice === "today")} aria-pressed={dateChoice === "today"}
            onClick={() => { setDate(today); setShowDateInput(false); }}>
            {t("hours.dateToday")}
          </button>
          <button type="button" className={chip(dateChoice === "yesterday")} aria-pressed={dateChoice === "yesterday"}
            onClick={() => { setDate(yesterday); setShowDateInput(false); }}>
            {t("hours.dateYesterday")}
          </button>
          <button type="button" className={chip(dateChoice === "other")} aria-pressed={dateChoice === "other"}
            onClick={() => setShowDateInput(true)}>
            {t("hours.dateOther")}
          </button>
        </div>
        {showDateInput ? (
          <input
            id="date"
            type="date"
            aria-label={t("hours.date")}
            max={today}
            className="input mt-2"
            value={date}
            onChange={(ev) => setDate(ev.target.value)}
            aria-invalid={!!errors.date}
          />
        ) : null}
        {errors.date ? <span id="date-error" role="alert" className="field-error">{err(errors.date)}</span> : null}
      </fieldset>

      {/* Hours */}
      <div className="mb-5">
        <label htmlFor="hours" className="label">{t("hours.hoursLabel")}</label>
        <span id="hours-hint" className="hint">{t("hours.hoursHint")}</span>
        <div className="flex items-stretch gap-2">
          <button type="button" className="btn-secondary w-16 shrink-0 px-0 text-3xl" aria-label="−0.5" onClick={() => stepHours(-0.5)}>−</button>
          <input
            id="hours"
            name="hours"
            type="number"
            inputMode="decimal"
            min={0.25}
            max={24}
            step={0.25}
            required
            placeholder="0"
            className="input min-h-[72px] text-center text-4xl font-extrabold"
            value={hours}
            onChange={(ev) => setHours(ev.target.value)}
            aria-invalid={!!errors.hours}
            aria-describedby={errors.hours ? "hours-hint hours-error" : "hours-hint"}
          />
          <button type="button" className="btn-secondary w-16 shrink-0 px-0 text-3xl" aria-label="+0.5" onClick={() => stepHours(0.5)}>+</button>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={t("hours.quickPick")}>
          {QUICK_HOURS.map((h) => (
            <button key={h} type="button" className={chip(parseHours(hours) === h)} aria-pressed={parseHours(hours) === h}
              aria-label={t("hours.quickPickHours", { hours: nf.format(h) })} onClick={() => setHours(String(h))}>
              {nf.format(h)}
            </button>
          ))}
        </div>
        {errors.hours ? <span id="hours-error" role="alert" className="field-error">{err(errors.hours)}</span> : null}
      </div>

      {/* Category */}
      <fieldset className="mb-5" aria-describedby={errors.category ? "category-error" : undefined}>
        <legend id="category-legend" tabIndex={-1} className="label">{t("hours.category")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIES.map((c) => (
            <label
              key={c}
              className={`flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand-700 ${
                c === "other" ? "col-span-2 min-h-tap flex-row" : ""
              } ${category === c ? "border-brand-700 bg-brand-700 text-white" : "border-[#8a948f] bg-white text-ink"}`}
            >
              <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} className="sr-only" />
              <CategoryIcon category={c} size={30} />
              <span className="text-base font-bold leading-tight">{t(`categories.${c}`)}</span>
            </label>
          ))}
        </div>
        {category ? <p className="mt-2 text-ink-muted">{t(`categoryHints.${category}` as MessageKey)}</p> : null}
        {errors.category ? <span id="category-error" role="alert" className="field-error">{err(errors.category)}</span> : null}
      </fieldset>

      {/* Note */}
      <div className="mb-5">
        <label htmlFor="note" className="label">
          {t("hours.note")} <span className="font-normal text-ink-muted">({t("common.optional")})</span>
        </label>
        <span id="note-hint" className="hint">{t("hours.noteHint")}</span>
        <textarea id="note" rows={2} maxLength={280} className="input" value={note} onChange={(ev) => setNote(ev.target.value)}
          aria-invalid={!!errors.note} aria-describedby={errors.note ? "note-hint note-error" : "note-hint"} />
        {errors.note ? <span id="note-error" role="alert" className="field-error">{err(errors.note)}</span> : null}
      </div>

      {/* Proof */}
      <div className="mb-6">
        <p className="label" id="proof-label">
          {t("hours.proof")} <span className="font-normal text-ink-muted">({t("common.optional")})</span>
        </p>
        <span id="proof-hint" className="hint">{t("hours.proofHint")}</span>
        {defaults.hasProof && !proof ? (
          <div className="mb-2 rounded-xl bg-brand-50 p-3">
            <p>{t("hours.proofCurrent")}</p>
            {defaults.proofUrl ? <a href={defaults.proofUrl} target="_blank" rel="noopener" className="btn-link">{t("common.viewProof")}</a> : null}
            <label className="mt-1 flex min-h-tap items-center gap-3">
              <input type="checkbox" checked={removeProof} onChange={(e) => setRemoveProof(e.target.checked)} className="h-6 w-6 accent-brand-700" />
              {t("hours.proofRemove")}
            </label>
          </div>
        ) : null}
        {proof ? (
          <div className="rounded-xl bg-ok-50 p-3">
            <div className="flex items-center gap-3">
              {proof.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={proof.preview} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
              ) : (
                <span aria-hidden="true" className="text-3xl">📄</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ok-700" role="status">{t("hours.photoReady")}</p>
                <p className="truncate text-ink-muted">{Math.max(1, Math.round(proof.blob.size / 1024))} KB</p>
              </div>
            </div>
            <button type="button" className="btn-link text-danger-700" onClick={() => setProof(null)}>
              {t("hours.photoRemove")}
            </button>
          </div>
        ) : (
          <label className="btn-secondary w-full cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand-700">
            <input
              ref={fileRef}
              id="proof"
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              onChange={onFile}
              aria-describedby={errors.proof ? "proof-hint proof-error" : "proof-hint"}
            />
            <span aria-hidden="true">📷</span> {working ? t("hours.photoWorking") : t("hours.photoButton")}
          </label>
        )}
        {errors.proof ? <span id="proof-error" role="alert" className="field-error">{err(errors.proof)}</span> : null}
      </div>

      <div className="flex flex-col gap-3">
        <button type="submit" className="btn-primary min-h-[60px] w-full text-xl" disabled={busy || working || !ready}>
          {busy ? t("common.saving") : isEdit ? t("hours.update") : t("hours.submit")}
        </button>
        <Link href={isEdit ? "/hours" : "/dashboard"} className="btn-secondary w-full">
          {t("common.cancel")}
        </Link>
      </div>
    </form>
  );
}
