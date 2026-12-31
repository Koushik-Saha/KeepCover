import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import { findOrgByCode, normalizeJoinCode } from "@/lib/org";
import { requireUser } from "@/lib/session";
import { SubmitButton } from "@/components/SubmitButton";
import { joinWithCodeAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("join.consentTitle", { org: "KeepCover" }), robots: { index: false } };
}

/** Consent screen after sign-in from an org's QR code / short link. */
export default async function JoinConsent({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireUser();
  const { t } = await getI18n();
  const code = normalizeJoinCode((await params).code);
  const org = code ? await findOrgByCode(code) : null;

  if (!org || !code) {
    return (
      <div className="card">
        <p className="text-lg" role="alert">{t("join.invalid", { where: t("join.invalidWhere") })}</p>
      </div>
    );
  }
  if (user.role !== "member") {
    return (
      <div className="card space-y-3">
        <p className="text-lg">{t("join.notMember")}</p>
        <Link href="/navigator" className="btn-secondary w-full">{t("nav.navigator")}</Link>
      </div>
    );
  }

  return (
    <div className="card space-y-4">
      <h1>{t("join.consentTitle", { org: org.name })}</h1>
      <p className="text-lg">{t("join.consentIntro", { org: org.name })}</p>
      <ul className="list-disc space-y-1 pl-6 text-lg">
        <li>{t("join.canSee1")}</li>
        <li>{t("join.canSee2")}</li>
        <li>{t("join.canSee3")}</li>
      </ul>
      <p>{t("join.cannot")}</p>
      <p className="font-semibold">{t("join.stopAnytime")}</p>
      <p className="text-ink-muted">{t("join.free")}</p>
      <form action={joinWithCodeAction} className="space-y-3">
        <input type="hidden" name="code" value={code} />
        <SubmitButton name="share" value="1" className="w-full">{t("join.yes")}</SubmitButton>
        <SubmitButton name="share" value="0" variant="secondary" className="w-full">{t("join.joinOnly")}</SubmitButton>
      </form>
      <Link href={user.onboardedAt ? "/dashboard" : "/onboarding"} className="btn-link">{t("join.no")}</Link>
    </div>
  );
}
