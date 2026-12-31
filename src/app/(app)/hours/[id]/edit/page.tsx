import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/db";
import { dateToDay, todayISO } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { requireUser } from "@/lib/session";
import { fileUrl } from "@/lib/storage";
import { deleteEntryAction } from "../../actions";
import { HourForm } from "../../HourForm";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("hours.editTitle") };
}

export default async function EditHoursPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const entry = await prisma.hourEntry.findFirst({ where: { id, userId: user.id } });
  if (!entry) notFound();
  const { t } = await getI18n();

  return (
    <div className="space-y-5">
      <div className="card">
        <h1 className="mb-4">{t("hours.editTitle")}</h1>
        <HourForm
          userId={user.id}
          today={todayISO()}
          defaults={{
            id: entry.id,
            date: dateToDay(entry.date),
            hours: String(entry.hours),
            category: entry.category,
            note: entry.note ?? "",
            hasProof: !!entry.proofFileUrl,
            proofUrl: entry.proofFileUrl ? fileUrl(entry.proofFileUrl, user.id) : undefined,
          }}
        />
      </div>
      <form action={deleteEntryAction} className="card">
        <input type="hidden" name="id" value={entry.id} />
        <SubmitButton variant="danger" className="w-full" confirmMessage={t("hours.deleteConfirm")}>
          {t("common.delete")}
        </SubmitButton>
      </form>
    </div>
  );
}
