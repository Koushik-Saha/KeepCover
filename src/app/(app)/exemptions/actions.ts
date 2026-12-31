"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { deleteUpload, saveUpload } from "@/lib/storage";

/** Signed-in member, within the exemption write limit. */
async function writer() {
  const user = await requireUser();
  if (!limit("exemptionWrite", user.id)) redirect("/exemptions?error=rate#add");
  return user;
}

function done(query = "") {
  revalidatePath("/exemptions");
  revalidatePath("/dashboard");
  redirect(`/exemptions${query}`);
}

export async function addExemptionAction(formData: FormData) {
  const user = await writer();
  const r = parseForm(schemas.exemptionAdd, formData);
  if (!r.ok) redirect("/exemptions?error=type#add");
  const { type, note, document: file } = r.data;
  const already = await prisma.exemption.findFirst({ where: { userId: user.id, type } });
  if (already) redirect(`/exemptions?error=duplicate#ex-${already.id}`);

  let documentUrl: string | null = null;
  if (file) {
    if (!limit("upload", user.id)) redirect("/exemptions?error=rate#add");
    const saved = await saveUpload(user.id, file);
    if (!saved.ok) redirect(`/exemptions?error=${saved.error}#add`);
    documentUrl = saved.key;
  }

  await prisma.exemption.create({
    data: {
      userId: user.id,
      type,
      status: documentUrl ? "documented" : "claimed",
      note: note || null,
      documentUrl,
    },
  });
  done("?saved=1");
}

/** Attach or replace the supporting paper on an existing claim. */
export async function uploadExemptionDocAction(formData: FormData) {
  const user = await writer();
  const r = parseForm(schemas.exemptionDoc, formData);
  if (!r.ok) redirect("/exemptions");
  const { id, document: file } = r.data;
  const exemption = await prisma.exemption.findFirst({ where: { id, userId: user.id } });
  if (!exemption) redirect("/exemptions");
  if (!file) redirect(`/exemptions#ex-${id}`);
  if (!limit("upload", user.id)) redirect(`/exemptions?error=rate&for=${id}#ex-${id}`);
  const saved = await saveUpload(user.id, file);
  if (!saved.ok) redirect(`/exemptions?error=${saved.error}&for=${id}#ex-${id}`);
  await prisma.exemption.update({ where: { id }, data: { documentUrl: saved.key, status: "documented" } });
  await deleteUpload(exemption.documentUrl);
  done(`?doc=1#ex-${id}`);
}

export async function toggleSentAction(formData: FormData) {
  const user = await writer();
  const r = parseForm(schemas.exemptionSent, formData);
  if (!r.ok) redirect("/exemptions");
  const { id, sent } = r.data;
  await prisma.exemption.updateMany({ where: { id, userId: user.id }, data: { sentToStateAt: sent ? new Date() : null } });
  done(`#ex-${id}`);
}

export async function deleteExemptionAction(formData: FormData) {
  const user = await writer();
  const r = parseForm(schemas.idOnly, formData);
  const exemption = r.ok ? await prisma.exemption.findFirst({ where: { id: r.data.id, userId: user.id } }) : null;
  if (exemption) {
    await prisma.exemption.delete({ where: { id: exemption.id } });
    await deleteUpload(exemption.documentUrl);
  }
  done();
}
