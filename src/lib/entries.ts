import "server-only";
import type { HourCategory, HourEntry } from "@prisma/client";
import { prisma } from "@/lib/db";
import { syncDeadline } from "@/lib/deadlines";
import { dateToDay, dayToDate, monthOf, todayISO } from "@/lib/dates";
import { parseHours, validateEntry, type EntryErrors } from "@/lib/entry-validation";
import { deleteUpload, pickFile, saveUpload } from "@/lib/storage";

export type EntryResult = { ok: true; entry: HourEntry; duplicate?: boolean } | { ok: false; errors: EntryErrors };

function readForm(form: FormData) {
  return {
    date: String(form.get("date") ?? ""),
    hours: parseHours(form.get("hours")),
    category: String(form.get("category") ?? ""),
    note: String(form.get("note") ?? "").trim(),
  };
}

async function dayTotalExcluding(userId: string, date: string, excludeId?: string) {
  const agg = await prisma.hourEntry.aggregate({
    where: { userId, date: dayToDate(date), ...(excludeId ? { id: { not: excludeId } } : {}) },
    _sum: { hours: true },
  });
  return agg._sum.hours ?? 0;
}

/** Create an entry from a multipart form. Re-sending the same clientId is a no-op. */
export async function createEntry(userId: string, form: FormData): Promise<EntryResult> {
  const clientId = String(form.get("clientId") ?? "").slice(0, 64) || null;
  if (clientId) {
    const existing = await prisma.hourEntry.findUnique({ where: { userId_clientId: { userId, clientId } } });
    if (existing) return { ok: true, entry: existing, duplicate: true };
  }

  const input = readForm(form);
  const errors = validateEntry(input, todayISO());
  if (!errors.date && !errors.hours && (await dayTotalExcluding(userId, input.date)) + input.hours > 24) {
    errors.hours = "dayTotal";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const file = pickFile(form.get("proof"));
  let proofFileUrl: string | null = null;
  if (file) {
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

  const input = readForm(form);
  const errors = validateEntry(input, todayISO());
  if (!errors.date && !errors.hours && (await dayTotalExcluding(userId, input.date, id)) + input.hours > 24) {
    errors.hours = "dayTotal";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const file = pickFile(form.get("proof"));
  let proofFileUrl: string | null | undefined;
  if (file) {
    const saved = await saveUpload(userId, file);
    if (!saved.ok) return { ok: false, errors: { proof: saved.error } };
    proofFileUrl = saved.key;
  } else if (form.get("removeProof") === "on") {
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
