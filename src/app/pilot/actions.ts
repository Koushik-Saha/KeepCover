"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { notifyAdminsOfPilot } from "@/lib/pilot-notify";
import { readPilot, validatePilot } from "@/lib/pilot";
import type { PilotField, PilotValues } from "@/lib/pilot-fields";
import { ipFrom, limit } from "@/lib/rate-limit";

export type PilotState =
  | { status: "idle" }
  | { status: "error"; errors: Partial<Record<PilotField | "rate", true>>; values: PilotValues }
  | { status: "sent"; org: string; email: string };

export async function submitPilotAction(_prev: PilotState, form: FormData): Promise<PilotState> {
  const values = readPilot(form);
  // Bots fill every field; people never see this one. Pretend it worked.
  if (String(form.get("website") ?? "") !== "") return { status: "sent", org: values.orgName, email: values.contactEmail };

  const v = validatePilot(values);
  if (!v.ok) return { status: "error", errors: v.errors, values };

  if (!limit("pilotIp", ipFrom(await headers()))) return { status: "error", errors: { rate: true }, values };

  const saved = await prisma.pilotRequest.create({ data: { ...v.data, language: await getLocale() } });
  const sent = await notifyAdminsOfPilot(saved);
  if (sent > 0) await prisma.pilotRequest.update({ where: { id: saved.id }, data: { notifiedAt: new Date() } });
  return { status: "sent", org: saved.orgName, email: saved.contactEmail };
}
