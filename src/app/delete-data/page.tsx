import Link from "next/link";
import { BulletList } from "@/components/Prose";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteAccountAction } from "@/app/(app)/settings/actions";
import { env } from "@/lib/env";
import { getI18n } from "@/lib/i18n/server";
import { publicMetadata } from "@/lib/seo";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t, locale } = await getI18n();
  return publicMetadata({ path: "/delete-data", title: t("deleteData.title"), description: t("trust.deleteMetaDescription"), locale });
}

/** Tap 1: "Delete my account" (?confirm=1). Tap 2: "Yes, delete everything now". */
export default async function DeleteDataPage({ searchParams }: { searchParams: Promise<{ confirm?: string; done?: string }> }) {
  const [{ t }, user, sp] = await Promise.all([getI18n(), getCurrentUser(), searchParams]);
  const contact = env.contactEmail;

  if (sp.done === "1" && !user) {
    return (
      <div className="card space-y-3" role="status">
        <h1>{t("deleteData.doneTitle")}</h1>
        <p className="text-lg">{t("deleteData.doneBody")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-3">
        <h1>{t("deleteData.title")}</h1>
        <p className="text-lg">{t("deleteData.intro")}</p>
        <h2 className="text-xl">{t("deleteData.whatTitle")}</h2>
        <BulletList text={t("deleteData.whatList")} className="text-lg" />
      </section>

      {!user ? (
        <section className="card space-y-3" aria-labelledby="signin-h">
          <h2 id="signin-h">{t("deleteData.signInTitle")}</h2>
          <p className="text-lg">{t("deleteData.signInBody")}</p>
          <Link href="/login?next=/delete-data" className="btn-primary w-full">
            {t("deleteData.signIn")}
          </Link>
          <p>{contact ? t("deleteData.noAccess", { contact }) : t("deleteData.noAccessFallback")}</p>
        </section>
      ) : user.role === "admin" ? (
        <p className="card text-lg">{t("deleteData.staff")}</p>
      ) : (
        <section className="card space-y-3" aria-labelledby="confirm-h">
          <p className="text-lg">{t("deleteData.before")}</p>
          <a href="/api/me/export" download className="btn-secondary w-full">
            <span aria-hidden="true">⬇</span> {t("deleteData.downloadData")}
          </a>
          {sp.confirm !== "1" ? (
            <Link href="/delete-data?confirm=1#confirm-h" className="btn-danger w-full">
              {t("deleteData.step1")}
            </Link>
          ) : (
            <div className="space-y-3 rounded-xl bg-danger-50 p-4 ring-1 ring-danger-700/30">
              <h2 id="confirm-h" className="text-danger-700">
                {t("deleteData.confirmTitle")}
              </h2>
              <p className="break-words text-lg">{t("deleteData.confirmBody", { email: user.email })}</p>
              <form action={deleteAccountAction}>
                <input type="hidden" name="confirm" value="DELETE" />
                <SubmitButton variant="danger" className="w-full">
                  {t("deleteData.step2")}
                </SubmitButton>
              </form>
              <Link href={user.role === "member" ? "/settings" : "/navigator"} className="btn-secondary w-full">
                {t("deleteData.cancel")}
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
