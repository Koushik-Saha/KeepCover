// Validation for hour entries, shared by the browser (so offline entries are
// checked before they are queued) and the server.
import { isISODay } from "./dates";

export const CATEGORIES = ["work", "volunteering", "education", "caregiving", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type EntryInput = { date: string; hours: number; category: string; note: string };
export type EntryErrorKey =
  | "date"
  | "future"
  | "tooOld"
  | "hours"
  | "hoursStep"
  | "dayTotal"
  | "category"
  | "note"
  | "fileType"
  | "fileSize"
  | "notFound"
  | "rate";
export type EntryErrors = Partial<Record<"date" | "hours" | "category" | "note" | "proof" | "form", EntryErrorKey>>;

export function parseHours(raw: unknown): number {
  return Number(String(raw ?? "").trim().replace(",", "."));
}

/**
 * `today` is the member's "today". `latest` is the latest allowed date; the
 * server passes one day more than its own date, because a member's phone can
 * be in a time zone ahead of APP_TIMEZONE (e.g. Puerto Rico vs. New York).
 */
export function validateEntry(input: EntryInput, today: string, latest: string = today): EntryErrors {
  const errors: EntryErrors = {};
  const oneYearAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 366 * 86_400_000).toISOString().slice(0, 10);

  if (!isISODay(input.date)) errors.date = "date";
  else if (input.date > (latest > today ? latest : today)) errors.date = "future";
  else if (input.date < oneYearAgo) errors.date = "tooOld";

  if (!Number.isFinite(input.hours) || input.hours < 0.25 || input.hours > 24) errors.hours = "hours";
  else if (Math.round(input.hours * 4) !== input.hours * 4) errors.hours = "hoursStep";

  if (!(CATEGORIES as readonly string[]).includes(input.category)) errors.category = "category";
  if (input.note.length > 280) errors.note = "note";
  return errors;
}
