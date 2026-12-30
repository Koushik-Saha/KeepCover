"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ExemptionType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteUpload, pickFile, saveUpload } from "@/lib/storage";

const TYPES = Object.values(ExemptionType) as string[];

function done(query = "") {
  revalidatePath("/exemptions");
  revalidatePath("/dashboard");
  redirect(`/exemptions${query}`);
}

export async function addExemptionAction(formData: FormData) {
  const user = await requireUser();
  const type = String(formData.get("type") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 280);
  const file = pickFile(formData.get("document"));

  if (!TYPES.includes(type)) redirect("/exemptions?error=type#add");
  const already = await prisma.exemption.findFirst({ where: { userId: user.id, type: type as ExemptionType } });
  if (already) redirect(`/exemptions?error=duplicate#ex-${already.id}`);

  let documentUrl: string | null = null;
  if (file) {
    const saved = await saveUpload(user.id, file);
    if (!saved.ok) redirect(`/exemptions?error=${saved.error}#add`);
    documentUrl = saved.key;
  }

  await prisma.exemption.create({
    data: {
      userId: user.id,
      type: type as ExemptionType,
      status: documentUrl ? "documented" : "claimed",
      note: note || null,
      documentUrl,
    },
  });
  done("?saved=1");
}

/** Attach or replace the supporting paper on an existing claim. */
export async function uploadExemptionDocAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const exemption = await prisma.exemption.findFirst({ where: { id, userId: user.id } });
  if (!exemption) redirect("/exemptions");
  const file = pickFile(formData.get("document"));
  if (!file) redirect(`/exemptions#ex-${id}`);
  const saved = await saveUpload(user.id, file);
  if (!saved.ok) redirect(`/exemptions?error=${saved.error}&for=${id}#ex-${id}`);
  await prisma.exemption.update({ where: { id }, data: { documentUrl: saved.key, status: "documented" } });
  await deleteUpload(exemption.documentUrl);
  done(`?doc=1#ex-${id}`);
}

export async function toggleSentAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const sent = formData.get("sent") === "1";
  await prisma.exemption.updateMany({ where: { id, userId: user.id }, data: { sentToStateAt: sent ? new Date() : null } });
  done(`#ex-${id}`);
}

export async function deleteExemptionAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const exemption = await prisma.exemption.findFirst({ where: { id, userId: user.id } });
  if (exemption) {
    await prisma.exemption.delete({ where: { id: exemption.id } });
    await deleteUpload(exemption.documentUrl);
  }
  done();
}
