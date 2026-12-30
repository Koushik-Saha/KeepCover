"use server";

import { redirect } from "next/navigation";
import { ExemptionType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { currentMonth } from "@/lib/dates";
import { syncDeadline } from "@/lib/deadlines";
import { requireUser } from "@/lib/session";
import { isStateCode, monthlyTargetFor } from "@/lib/state-rules";

export type OnboardingState = { error?: "state" | "hours" };

const TYPES = Object.values(ExemptionType) as string[];

export async function finishOnboardingAction(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const user = await requireUser();
  const state = String(formData.get("state") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const weeklyRaw = String(formData.get("weeklyHours") ?? "").trim().replace(",", ".");
  const weekly = weeklyRaw === "" ? NaN : Number(weeklyRaw);
  const exemptions = formData.getAll("exemptions").map(String).filter((x) => TYPES.includes(x));

  if (!isStateCode(state)) return { error: "state" };
  if (!Number.isFinite(weekly) || weekly < 0 || weekly > 100) return { error: "hours" };

  const monthlyTarget = monthlyTargetFor(state);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { state, name: name || null, usualWeeklyHours: weekly, monthlyTarget, onboardedAt: new Date() },
    });
    const have = new Set(
      (await tx.exemption.findMany({ where: { userId: user.id }, select: { type: true } })).map((e) => e.type),
    );
    const toAdd = exemptions.filter((x) => !have.has(x as ExemptionType));
    if (toAdd.length) {
      await tx.exemption.createMany({
        data: toAdd.map((type) => ({ userId: user.id, type: type as ExemptionType, status: "claimed" as const })),
      });
    }
  });
  // This month's deadline picks up the new target (unless already created with one).
  await prisma.deadline.updateMany({
    where: { userId: user.id, month: currentMonth(), status: { not: "submitted" } },
    data: { requiredHours: monthlyTarget },
  });
  await syncDeadline(user.id);
  redirect("/dashboard?welcome=1");
}
