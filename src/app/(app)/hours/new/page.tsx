import { todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireUser } from "@/lib/session";
import { HourForm } from "../HourForm";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("hours.addTitle") };
}

export default async function NewHoursPage() {
  const user = await requireUser();
  const { t } = await getI18n();
  const today = todayISO();
  return (
    <div className="card">
      <h1 className="mb-4">{t("hours.addTitle")}</h1>
      <HourForm userId={user.id} today={today} defaults={{ date: today, hours: "", category: "", note: "", hasProof: false }} />
    </div>
  );
}
