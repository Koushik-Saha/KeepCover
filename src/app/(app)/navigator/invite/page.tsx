import { Field } from "@/components/Field";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { qrSvg } from "@/lib/flyer";
import { getI18n } from "@/lib/i18n/server";
import { requireNavigator } from "@/lib/navigator";
import { ensureJoinCode, joinLink } from "@/lib/org";
import { NoOrg } from "../NoOrg";
import { rotateJoinLinkAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("invite.title") };
}

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ rotated?: string; error?: string }> }) {
  const { org } = await requireNavigator();
  if (!org) return <NoOrg />;
  const { t } = await getI18n();
  const sp = await searchParams;
  const link = joinLink(await ensureJoinCode(org.id));
  // The SVG comes from the qrcode library (paths only, no scripts); the link is ours.
  const svg = (await qrSvg(link)).replace("<svg ", `<svg role="img" aria-label="${t("invite.qrAlt", { link }).replace(/"/g, "")}" width="100%" height="100%" `);

  return (
    <div className="space-y-5">
      <h1>{t("invite.title")}</h1>
      <Flash message={sp.rotated ? t("invite.rotated") : null} />
      <section className="card space-y-4">
        <p className="text-lg">{t("invite.intro", { org: org.name })}</p>
        <div className="mx-auto w-64 max-w-full rounded-xl bg-white p-2 ring-1 ring-black/10" dangerouslySetInnerHTML={{ __html: svg }} />
        <div>
          <p className="label">{t("invite.linkLabel")}</p>
          <p className="break-all rounded-xl bg-brand-50 p-3 text-xl font-bold" data-testid="join-link">
            {link}
          </p>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="flyer-heading">
        <h2 id="flyer-heading">{t("invite.flyerTitle")}</h2>
        <p>{t("invite.flyerHint")}</p>
        <a href="/api/org/flyer?lang=en" download className="btn-primary w-full">
          <span aria-hidden="true">⬇</span> {t("invite.flyerEn")}
        </a>
        <a href="/api/org/flyer?lang=es" download className="btn-secondary w-full">
          <span aria-hidden="true">⬇</span> {t("invite.flyerEs")}
        </a>
      </section>

      <details id="rotate" className="card" open={sp.error === "confirm"}>
        <summary className="cursor-pointer text-lg font-semibold">{t("invite.rotateTitle")}</summary>
        <form action={rotateJoinLinkAction} className="mt-3">
          <p className="mb-3">{t("invite.rotateHint")}</p>
          <Field id="confirm" label={t("invite.rotateConfirm")} error={sp.error === "confirm" ? t("invite.rotateMismatch") : undefined}>
            <input id="confirm" name="confirm" autoComplete="off" autoCapitalize="characters" className="input" />
          </Field>
          <SubmitButton variant="danger" className="w-full">
            {t("invite.rotateButton")}
          </SubmitButton>
        </form>
      </details>
    </div>
  );
}
