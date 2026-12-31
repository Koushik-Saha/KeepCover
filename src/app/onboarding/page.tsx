import { redirect } from "next/navigation";
import { getI18n } from "@/lib/i18n/server";
import { requireUser } from "@/lib/session";
import { OnboardingForm } from "./OnboardingForm";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { robots: { index: false }, title: t("onboarding.title") };
}

export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.role !== "member") redirect("/");
  const { t } = await getI18n();
  return (
    <div className="card">
      <h1 className="mb-1">{t("onboarding.title")}</h1>
      <OnboardingForm defaults={{ state: user.state ?? "", name: user.name ?? "", weekly: user.usualWeeklyHours?.toString() ?? "", incomePath: user.incomePath, renewalMonth: user.renewalMonth }} />
    </div>
  );
}
