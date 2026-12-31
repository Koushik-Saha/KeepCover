import "server-only";
import type { PilotRequest } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logError } from "@/lib/error-log";
import { renderEmail, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { getMessages, type Locale } from "@/lib/i18n/config";
import { createTranslator, type MessageKey } from "@/lib/i18n/translate";

/** Email the admin(s) about a new pilot request. Returns how many emails went out. */
export async function notifyAdminsOfPilot(r: PilotRequest): Promise<number> {
  const fromEnv = env.adminNotifyEmails.map((email) => ({ email, preferredLanguage: "en" as Locale }));
  const recipients = fromEnv.length
    ? fromEnv
    : await prisma.user.findMany({ where: { role: "admin" }, select: { email: true, preferredLanguage: true } });
  let sent = 0;
  for (const to of recipients) {
    const t = createTranslator(getMessages(to.preferredLanguage));
    const subject = t("pilot.emailSubject", { org: r.orgName });
    const { html, text } = renderEmail({
      lang: to.preferredLanguage,
      heading: subject,
      paragraphs: [
        t("pilot.emailIntro"),
        `${t("pilot.orgName")}: ${r.orgName} (${t(`orgTypes.${r.orgType}` as MessageKey)})`,
        `${t("pilot.city")}: ${r.city}, ${r.state}`,
        `${t("pilot.contactName")}: ${r.contactName}`,
        `${t("pilot.contactEmail")}: ${r.contactEmail}`,
        ...(r.contactPhone ? [`${t("pilot.contactPhone")}: ${r.contactPhone}`] : []),
        `${t("pilot.membersServed")} ${t(`pilot.sizes.${r.membersServed}` as MessageKey)}`,
        ...(r.message ? [`${t("pilot.message")} ${r.message}`] : []),
      ],
      ctaLabel: t("pilot.emailCta"),
      ctaUrl: `${env.appUrl}/admin#pilots`,
      footer: [t("footer.disclaimer")],
    });
    try {
      await sendEmail({ to: to.email, subject, html, text, replyTo: r.contactEmail });
      sent += 1;
    } catch (err) {
      await logError({ source: "email", where: "pilot notify", error: err });
    }
  }
  return sent;
}
