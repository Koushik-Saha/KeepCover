import { getI18n } from "@/lib/i18n/server";
import { verifyStopToken } from "@/lib/reminders/tokens";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t("reminders.unsubTitle"), robots: { index: false } };
}

export default async function StopPage({ searchParams }: { searchParams: Promise<{ k?: string; done?: string }> }) {
  const { t } = await getI18n();
  const { k, done } = await searchParams;
  const token = verifyStopToken(k);

  return (
    <div className="card mx-auto max-w-md space-y-4">
      <h1>{t("reminders.unsubTitle")}</h1>
      {!token || done === "0" ? (
        <p role="alert">{t("reminders.unsubInvalid")}</p>
      ) : done === "1" ? (
        <p role="status" className="text-lg font-semibold">
          {t("reminders.unsubDone")}
        </p>
      ) : (
        <form method="post" action={`/api/reminders/stop?k=${encodeURIComponent(k ?? "")}`} className="space-y-4">
          <input type="hidden" name="from" value="page" />
          <p className="text-lg">{token.kind === "m" ? t("reminders.unsubMember") : t("reminders.unsubHelper")}</p>
          <p className="text-ink-muted">{token.kind === "m" ? t("reminders.unsubMemberHint") : t("reminders.unsubHelperHint")}</p>
          <button type="submit" className="btn-danger w-full">
            {t("reminders.unsubButton")}
          </button>
        </form>
      )}
    </div>
  );
}
