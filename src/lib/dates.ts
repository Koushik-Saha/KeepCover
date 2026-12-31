// Date helpers. Dates for hour entries are calendar days (no time), stored as
// UTC midnight in a Postgres DATE column. "Today" is computed in APP_TIMEZONE.

export type MonthKey = string; // "YYYY-MM"

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function appTimeZone(): string {
  return process.env.APP_TIMEZONE || "America/New_York";
}

/** Today's date as "YYYY-MM-DD" in the app time zone. */
/** The latest date a member may log hours for: the server's today + 1 (time zones). */
export function latestEntryDay(now: Date = new Date()): string {
  return new Date(Date.parse(`${todayISO(now)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

export function todayISO(now: Date = new Date(), timeZone = appTimeZone()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isISODay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isMonthKey(value: string | undefined | null): value is MonthKey {
  return !!value && ISO_MONTH.test(value);
}

/** "YYYY-MM-DD" -> Date at UTC midnight (for DATE columns). */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** Date (UTC midnight) -> "YYYY-MM-DD". */
export function dateToDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function monthOf(day: string): MonthKey {
  return day.slice(0, 7);
}

export function currentMonth(): MonthKey {
  return monthOf(todayISO());
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** First and last day of a month as UTC-midnight Dates (inclusive range). */
export function monthRange(month: MonthKey): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return {
    start: new Date(Date.UTC(y, m - 1, 1)),
    end: new Date(Date.UTC(y, m - 1, daysInMonth(month))),
  };
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function lastDayOfMonth(month: MonthKey): Date {
  return monthRange(month).end;
}

/** Format a calendar Date (UTC midnight) for display, e.g. "Mon, Jan 6". */
export function formatDay(date: Date, locale: string, opts?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    ...opts,
  }).format(date);
}

export function formatMonth(month: MonthKey, locale: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** Format an hour total, dropping needless decimals: 4 -> "4", 2.5 -> "2.5". */
export function formatHours(hours: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(hours);
}
