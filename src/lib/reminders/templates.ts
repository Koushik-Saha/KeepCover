// Reminder message text for every channel, in the member's (or helper's)
// language. Pure: no database or network, so it is unit-tested directly.
//
// Rules for every message body:
//   - plain language, hours remaining + deadline date always included
//   - nothing sensitive: no program names (Medicaid/SNAP), no IDs, no health
//     or exemption details, no entry notes. SMS and lock screens are public.
import { formatDay, formatHours, formatMonth, lastDayOfMonth, type MonthKey } from "../dates";
import { getMessages, intlLocale, type Locale } from "../i18n/config";
import { createTranslator } from "../i18n/translate";
import type { ReminderKind } from "./rules";

export type EmailContent = {
  subject: string;
  heading: string;
  paragraphs: string[];
  ctaLabel: string;
  ctaUrl: string;
  footer: string[];
};

export type ReminderFacts = {
  locale: Locale;
  month: MonthKey;
  total: number;
  target: number;
  remaining: number;
  perWeek: number;
  daysUntilDue: number;
};

export type Links = {
  appUrl: string;
  /** One-click link that turns reminders off for this recipient. */
  stopUrl: string;
  /** Email replies are only advertised when inbound email is configured. */
  repliesEnabled?: boolean;
};

function vars(f: ReminderFacts) {
  const intl = intlLocale(f.locale);
  const due = lastDayOfMonth(f.month);
  return {
    hours: formatHours(f.total, intl),
    total: formatHours(f.total, intl),
    target: f.target,
    left: formatHours(f.remaining, intl),
    perWeek: formatHours(Math.ceil(f.perWeek * 2) / 2, intl),
    month: formatMonth(f.month, intl),
    date: formatDay(due, intl, { weekday: "long", month: "long" }),
    shortDate: formatDay(due, intl, { weekday: undefined, month: "short" }),
  };
}

export function memberReminder(type: ReminderKind, f: ReminderFacts, links: Links): { email: EmailContent; sms: string } {
  const t = createTranslator(getMessages(f.locale));
  const v = vars(f);
  const dashboard = `${links.appUrl}/dashboard`;
  const footer = [t("reminders.footerMember", { url: links.stopUrl }), t("footer.disclaimer")];
  const reply = links.repliesEnabled && type !== "goal_met" ? [t("reminders.replyHint")] : [];

  let email: EmailContent;
  let sms: string;
  switch (type) {
    case "nudge":
      email = {
        subject: t("reminders.nudgeSubject", { ...v, date: v.shortDate }),
        heading: t("reminders.nudgeHeading"),
        paragraphs: [t("reminders.nudgeBody", v), t("reminders.nudgePace", v), ...reply],
        ctaLabel: t("reminders.cta"),
        ctaUrl: dashboard,
        footer,
      };
      sms = t("reminders.smsNudge", { ...v, date: v.shortDate, url: dashboard });
      break;
    case "deadline_7":
      email = {
        subject: t("reminders.week7Subject", v),
        heading: t("reminders.week7Heading"),
        paragraphs: [t("reminders.week7Body", v), ...reply],
        ctaLabel: t("reminders.cta"),
        ctaUrl: dashboard,
        footer,
      };
      sms = t("reminders.smsWeek7", { ...v, date: v.shortDate, url: dashboard });
      break;
    case "deadline_2":
      email = {
        subject: t("reminders.day2Subject", { ...v, date: v.shortDate }),
        heading: t("reminders.day2Heading"),
        paragraphs: [t("reminders.day2Body", v), t("reminders.day2Tip"), ...reply],
        ctaLabel: t("reminders.cta"),
        ctaUrl: dashboard,
        footer,
      };
      sms = t("reminders.smsDay2", { ...v, date: v.shortDate, url: dashboard });
      break;
    case "goal_met":
      email = {
        subject: t("reminders.goalSubject", v),
        heading: t("reminders.goalHeading"),
        paragraphs: [t("reminders.goalBody", v), t("reminders.goalTip")],
        ctaLabel: t("reminders.cta"),
        ctaUrl: `${links.appUrl}/report`,
        footer,
      };
      sms = t("reminders.smsGoal", { ...v, date: v.shortDate });
      break;
  }
  return { email, sms: `${sms} ${t("reminders.smsStop")}` };
}

/** Copy of an at-risk alert for a trusted helper: remaining hours + deadline only. */
export function helperAlert(memberLabel: string, f: ReminderFacts, links: Links): EmailContent {
  const t = createTranslator(getMessages(f.locale));
  const v = { ...vars(f), member: memberLabel };
  return {
    subject: t("reminders.helperSubject", v),
    heading: t("reminders.helperHeading", v),
    paragraphs: [t("reminders.helperBody", v), t("reminders.helperTip")],
    ctaLabel: t("reminders.helperIntroCta"),
    ctaUrl: links.appUrl,
    footer: [t("reminders.helperFooter", { ...v, url: links.stopUrl }), t("footer.disclaimer")],
  };
}

export function helperIntro(memberLabel: string, locale: Locale, links: Links): EmailContent {
  const t = createTranslator(getMessages(locale));
  const v = { member: memberLabel };
  return {
    subject: t("reminders.helperIntroSubject", v),
    heading: t("reminders.helperIntroSubject", v),
    paragraphs: [t("reminders.helperIntroBody", v), t("reminders.helperIntroWhat")],
    ctaLabel: t("reminders.helperIntroCta"),
    ctaUrl: links.appUrl,
    footer: [t("reminders.helperFooter", { ...v, url: links.stopUrl }), t("footer.disclaimer")],
  };
}
