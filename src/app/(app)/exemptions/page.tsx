import { Field } from "@/components/Field";
import { DocUpload } from "@/components/DocUpload";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { requireUser } from "@/lib/session";
import { fileUrl } from "@/lib/storage";
import { addExemptionAction, deleteExemptionAction, toggleSentAction, uploadExemptionDocAction } from "./actions";

const TYPES = ["pregnancy", "medical", "caregiving", "student", "other"] as const;

const ERROR_KEYS: Record<string, MessageKey> = {
  type: "exemptions.errors.type",
  duplicate: "wallet.alreadyHave",
  fileType: "hours.errors.fileType",
  fileSize: "hours.errors.fileSize",
  rate: "hours.errors.rate",
};

function Check({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? "text-ok-700" : "text-warn-800"}`}>
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base font-bold ${ok ? "bg-ok-700 text-white" : "border-2 border-warn-700 bg-white"}`}
      >
        {ok ? "✓" : ""}
      </span>
      <span className="font-semibold">{ok ? yes : no}</span>
    </li>
  );
}

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("wallet.title") };
}

export default async function ExemptionWalletPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; doc?: string; error?: string; for?: string }>;
}) {
  const user = await requireUser();
  const { t } = await getI18n();
  const params = await searchParams;
  const exemptions = await prisma.exemption.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } });
  const errorKey = params.error ? ERROR_KEYS[params.error] : undefined;
  const documented = exemptions.filter((x) => x.documentUrl).length;
  const unusedTypes = TYPES.filter((type) => !exemptions.some((x) => x.type === type));

  return (
    <div className="space-y-5">
      <h1>{t("wallet.title")}</h1>
      <Flash message={params.saved ? t("exemptions.saved") : params.doc ? t("wallet.docSaved") : null} />
      {errorKey && (params.for || params.error === "duplicate") ? <Flash tone="error" message={t(errorKey)} /> : null}
      <p className="text-lg">{t("exemptions.intro")}</p>

      {exemptions.length === 0 ? (
        <p className="card text-ink-muted">{t("exemptions.empty")}</p>
      ) : (
        <>
          <p className="text-lg font-bold" role="status">
            {t("wallet.summary", { documented, total: exemptions.length })}
          </p>
          {exemptions.map((x) => (
            <section key={x.id} id={`ex-${x.id}`} className="card scroll-mt-4" aria-labelledby={`ex-h-${x.id}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 id={`ex-h-${x.id}`} className="text-lg">{t(`exemptions.types.${x.type}`)}</h2>
                <form action={deleteExemptionAction}>
                  <input type="hidden" name="id" value={x.id} />
                  <SubmitButton variant="danger" className="min-h-tap border-0 px-2 text-base underline" confirmMessage={t("exemptions.deleteConfirm")}>
                    {t("common.delete")}
                  </SubmitButton>
                </form>
              </div>
              {x.note ? <p className="mt-1 break-words text-ink-muted">{x.note}</p> : null}

              <ul className="mt-3 space-y-2" aria-label={t(`exemptions.types.${x.type}`)}>
                <Check ok yes={t("wallet.claimed")} no={t("wallet.claimed")} />
                <Check ok={!!x.documentUrl} yes={t("wallet.docYes")} no={t("wallet.docNo")} />
                <Check ok={!!x.sentToStateAt} yes={t("wallet.sentYes")} no={t("wallet.sentNo")} />
              </ul>

              {!x.documentUrl ? (
                <p className="mt-3 rounded-xl bg-brand-50 p-3">
                  <span className="font-semibold">{t("wallet.whatDocLabel")}</span> {t(`wallet.whatDoc.${x.type}`)}
                </p>
              ) : (
                <a href={fileUrl(x.documentUrl, user.id)} target="_blank" rel="noopener" className="btn-link mt-2">
                  <span aria-hidden="true">📎</span>&nbsp;{t("common.viewProof")}
                </a>
              )}
              {params.for === x.id && errorKey ? <p role="alert" className="field-error">{t(errorKey)}</p> : null}

              <div className="mt-3 space-y-2">
                <form action={uploadExemptionDocAction}>
                  <input type="hidden" name="id" value={x.id} />
                  <DocUpload
                    autoSubmit
                    label={x.documentUrl ? t("wallet.replaceDoc") : t("wallet.uploadDoc")}
                    workingLabel={t("hours.photoWorking")}
                  />
                  <noscript>
                    <SubmitButton variant="secondary" className="mt-2 w-full">{t("wallet.uploadButton")}</SubmitButton>
                  </noscript>
                </form>
                <form action={toggleSentAction}>
                  <input type="hidden" name="id" value={x.id} />
                  <input type="hidden" name="sent" value={x.sentToStateAt ? "0" : "1"} />
                  <SubmitButton variant={x.sentToStateAt ? "secondary" : "primary"} className="w-full">
                    {x.sentToStateAt ? t("wallet.undoSent") : t("wallet.markSent")}
                  </SubmitButton>
                </form>
              </div>
            </section>
          ))}
        </>
      )}

      {unusedTypes.length > 0 ? (
        <section id="add" className="card scroll-mt-4" aria-labelledby="add-heading">
          <h2 id="add-heading">{t("exemptions.add")}</h2>
          <p className="mb-4 mt-2 rounded-xl bg-warn-50 p-3 text-warn-800">{t("exemptions.privacyNote")}</p>
          {errorKey && !params.for && params.error !== "duplicate" ? <Flash tone="error" message={t(errorKey)} /> : null}
          <form action={addExemptionAction}>
            <fieldset className="mb-5">
              <legend className="label">{t("exemptions.type")}</legend>
              <div className="space-y-2">
                {unusedTypes.map((type) => (
                  <label key={type} className="flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border-2 border-[#8a948f] bg-white p-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50">
                    <input type="radio" name="type" value={type} required className="h-6 w-6 shrink-0 accent-brand-700" />
                    <span className="text-lg">{t(`exemptions.types.${type}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Field id="ex-note" label={t("exemptions.note")} hint={t("exemptions.noteHint")} optionalLabel={t("common.optional")}>
              <textarea id="ex-note" name="note" rows={2} maxLength={280} className="input" aria-describedby="ex-note-hint" />
            </Field>
            <div className="mb-5">
              <p className="label">
                {t("exemptions.document")} <span className="font-normal text-ink-muted">({t("common.optional")})</span>
              </p>
              <span className="hint">{t("exemptions.documentHint")}</span>
              <DocUpload label={t("hours.photoButton")} workingLabel={t("hours.photoWorking")} />
            </div>
            <SubmitButton className="w-full">{t("exemptions.save")}</SubmitButton>
          </form>
        </section>
      ) : null}
    </div>
  );
}
