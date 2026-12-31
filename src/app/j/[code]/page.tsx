import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import { findOrgByCode, normalizeJoinCode } from "@/lib/org";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: "KeepCover", description: t("meta.description"), robots: { index: false } };
}

/** Public landing page behind the flyer QR code: /j/<code>. */
export default async function JoinLanding({ params }: { params: Promise<{ code: string }> }) {
  const { t } = await getI18n();
  const code = normalizeJoinCode((await params).code);
  const org = code ? await findOrgByCode(code) : null;
  if (!org || !code) {
    return (
      <div className="card">
        <h1>KeepCover</h1>
        <p className="mt-2 text-lg" role="alert">
          {t("join.invalid", { where: t("join.invalidWhere") })}
        </p>
      </div>
    );
  }
  const signedIn = !!(await getCurrentUser());
  const next = `/join/${code}`;
  return (
    <div className="card space-y-4">
      <h1>{t("join.title", { org: org.name })}</h1>
      <p className="text-lg">{t("join.intro", { org: org.name })}</p>
      <ol className="list-decimal space-y-2 pl-6 text-lg">
        <li>{t("flyer.step1")}</li>
        <li>{t("flyer.step2")}</li>
        <li>{t("flyer.step3")}</li>
      </ol>
      <p className="font-semibold">{t("join.free")}</p>
      <Link href={signedIn ? next : `/login?next=${encodeURIComponent(next)}`} className="btn-primary w-full">
        {t("join.start")}
      </Link>
    </div>
  );
}
