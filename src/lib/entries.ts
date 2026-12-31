import "server-only";
import type { HourCategory, HourEntry } from "@prisma/client";
import { prisma } from "@/lib/db";
import { syncDeadline } from "@/lib/deadlines";
import { dateToDay, dayToDate, latestEntryDay, monthOf, todayISO } from "@/lib/dates";
import { parseHours, validateEntry, type EntryErrors } from "@/lib/entry-validation";
import { exceedsDay } from "@/lib/hours";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { deleteUpload, saveUpload } from "@/lib/storage";

export type EntryResult = { ok: true; entry: HourEntry; duplicate?: boolean } | { ok: false; errors: EntryErrors };

/**
 * Schema check at the boundary (types, lengths, file field), then the shared
 * rules from entry-validation.ts (the same ones the browser runs offline).
 */
function readForm(form: FormData) {
  const r = parseForm(schemas.entry, form);
  if (!r.ok) return null;
  const d = r.data;
  return {
    input: { date: d.date, hours: parseHours(d.hours), category: d.category, note: d.note.trim() },
    clientId: d.clientId || null,
    proof: d.proof,
    removeProof: d.removeProof,
  };
}

const BAD_FORM: EntryResult = { ok: false, errors: { form: "hours" } };
const RATE: EntryResult = { ok: false, errors: { form: "rate" } };

async function dayTotalExcluding(userId: string, date: string, excludeId?: string) {
  const agg = await prisma.hourEntry.aggregate({
    where: { userId, date: dayToDate(date), ...(excludeId ? { id: { not: excludeId } } : {}) },
    _sum: { hours: true },
  });
  return agg._sum.hours ?? 0;
}

/**
 * Create an entry from a multipart form. Re-sending the same clientId is a no-op.
 * `enteredById` marks an entry a navigator logged for the member (no file upload then).
 */
export async function createEntry(userId: string, form: FormData, opts: { enteredById?: string } = {}): Promise<EntryResult> {
  const parsed = readForm(form);
  if (!parsed) return BAD_FORM;
  const { input, clientId } = parsed;
  if (clientId) {
    const existing = await prisma.hourEntry.findUnique({ where: { userId_clientId: { userId, clientId } } });
    if (existing) return { ok: true, entry: existing, duplicate: true };
  }
  // Limit by the account the entry is for (also covers a navigator logging for a member).
  if (!limit("entryWrite", userId)) return RATE;

  const errors = validateEntry(input, todayISO(), latestEntryDay());
  if (!errors.date && !errors.hours && exceedsDay(await dayTotalExcluding(userId, input.date), input.hours)) {
    errors.hours = "dayTotal";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const file = opts.enteredById ? null : parsed.proof;
  let proofFileUrl: string | null = null;
  if (file) {
    if (!limit("upload", userId)) return RATE;
    const saved = await saveUpload(userId, file);
    if (!saved.ok) return { ok: false, errors: { proof: saved.error } };
    proofFileUrl = saved.key;
  }

  try {
    const entry = await prisma.hourEntry.create({
      data: {
        userId,
        clientId,
        date: dayToDate(input.date),
        hours: input.hours,
        category: input.category as HourCategory,
        note: input.note || null,
        proofFileUrl,
        enteredById: opts.enteredById ?? null,
      },
    });
    await syncDeadline(userId, monthOf(input.date));
    return { ok: true, entry };
  } catch (err) {
    // Two copies of the same offline entry raced each other.
    if ((err as { code?: string }).code === "P2002" && clientId) {
      await deleteUpload(proofFileUrl);
      const entry = await prisma.hourEntry.findUniqueOrThrow({ where: { userId_clientId: { userId, clientId } } });
      return { ok: true, entry, duplicate: true };
    }
    await deleteUpload(proofFileUrl);
    throw err;
  }
}

export async function updateEntry(userId: string, id: string, form: FormData): Promise<EntryResult> {
  const existing = await prisma.hourEntry.findFirst({ where: { id, userId } });
  if (!existing) return { ok: false, errors: { form: "notFound" } };
  const parsed = readForm(form);
  if (!parsed) return BAD_FORM;
  if (!limit("entryWrite", userId)) return RATE;
  const { input } = parsed;
  const errors = validateEntry(input, todayISO(), latestEntryDay());
  if (!errors.date && !errors.hours && exceedsDay(await dayTotalExcluding(userId, input.date, id), input.hours)) {
    errors.hours = "dayTotal";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const file = parsed.proof;
  let proofFileUrl: string | null | undefined;
  if (file) {
    if (!limit("upload", userId)) return RATE;
    const saved = await saveUpload(userId, file);
    if (!saved.ok) return { ok: false, errors: { proof: saved.error } };
    proofFileUrl = saved.key;
  } else if (parsed.removeProof) {
    proofFileUrl = null;
  }

  const entry = await prisma.hourEntry.update({
    where: { id },
    data: {
      date: dayToDate(input.date),
      hours: input.hours,
      category: input.category as HourCategory,
      note: input.note || null,
      ...(proofFileUrl !== undefined ? { proofFileUrl } : {}),
    },
  });
  if (proofFileUrl !== undefined) await deleteUpload(existing.proofFileUrl);

  const oldMonth = monthOf(dateToDay(existing.date));
  await syncDeadline(userId, monthOf(input.date));
  if (oldMonth !== monthOf(input.date)) await syncDeadline(userId, oldMonth);
  return { ok: true, entry };
}

export async function deleteEntry(userId: string, id: string): Promise<HourEntry | null> {
  const entry = await prisma.hourEntry.findFirst({ where: { id, userId } });
  if (!entry) return null;
  await prisma.hourEntry.delete({ where: { id } });
  await deleteUpload(entry.proofFileUrl);
  await syncDeadline(userId, monthOf(dateToDay(entry.date)));
  return entry;
}
