"use server";

import { redirect } from "next/navigation";
import { ExemptionType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { currentMonth } from "@/lib/dates";
import { syncDeadline } from "@/lib/deadlines";
import { parseForm, schemas } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { monthlyTargetFor, type StateCode } from "@/lib/state-rules";

export type OnboardingState = { error?: "state" | "hours" };

export async function finishOnboardingAction(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const user = await requireUser();
  const r = parseForm(schemas.onboarding, formData, ["exemptions"]);
  if (!r.ok) return { error: r.field === "state" ? "state" : "hours" };
  const { name, exemptions, incomePath, renewalMonth } = r.data;
  const state = r.data.state as StateCode;
  const weekly = r.data.weeklyHours as number;

  const monthlyTarget = monthlyTargetFor(state);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { state, name: name || null, usualWeeklyHours: weekly, monthlyTarget, incomePath, renewalMonth, onboardedAt: new Date() },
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
