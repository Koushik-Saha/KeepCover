import { redirect } from "next/navigation";
import { getI18n } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("login.title") };
}

const KNOWN_ERRORS = ["Verification", "EmailSignin", "AccessDenied"] as const;

/** Only our own join pages may be a post-login destination (no open redirects). */
function safeNext(next: string | undefined): string {
  return next && (/^\/join\/[A-Z2-9]{6,10}$/.test(next) || next === "/delete-data") ? next : "/dashboard";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const callbackUrl = safeNext(next);
  if (await getCurrentUser()) redirect(callbackUrl);
  const { t } = await getI18n();
  const errorMessage = error
    ? KNOWN_ERRORS.includes(error as (typeof KNOWN_ERRORS)[number])
      ? t(`login.errors.${error as (typeof KNOWN_ERRORS)[number]}`)
      : t("login.errors.default")
    : null;

  return (
    <div className="card">
      <h1>{t("login.title")}</h1>
      <p className="mt-2 text-lg">{t("login.intro")}</p>
      <LoginForm serverError={errorMessage} callbackUrl={callbackUrl} />
    </div>
  );
}
