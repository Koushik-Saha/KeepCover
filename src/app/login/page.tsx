import { redirect } from "next/navigation";
import { getI18n } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("login.title") };
}

const KNOWN_ERRORS = ["Verification", "EmailSignin", "AccessDenied"] as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { t } = await getI18n();
  const { error } = await searchParams;
  const errorMessage = error
    ? KNOWN_ERRORS.includes(error as (typeof KNOWN_ERRORS)[number])
      ? t(`login.errors.${error as (typeof KNOWN_ERRORS)[number]}`)
      : t("login.errors.default")
    : null;

  return (
    <div className="card">
      <h1>{t("login.title")}</h1>
      <p className="mt-2 text-lg">{t("login.intro")}</p>
      <LoginForm serverError={errorMessage} />
    </div>
  );
}
