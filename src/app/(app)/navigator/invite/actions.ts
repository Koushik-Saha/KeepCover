"use server";

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireNavigator } from "@/lib/navigator";
import { rotateJoinCode } from "@/lib/org";
import { limit } from "@/lib/rate-limit";
import { parseForm, schemas } from "@/lib/schemas";

export async function rotateJoinLinkAction(formData: FormData) {
  const { viewer, org } = await requireNavigator();
  if (!org) redirect("/navigator");
  if (!parseForm(schemas.rotateJoinLink, formData).ok || !limit("navigatorWrite", viewer.id)) redirect("/navigator/invite?error=confirm#rotate");
  await rotateJoinCode(org.id);
  await audit({ actorId: viewer.id, action: "rotate_join_link", organizationId: org.id });
  redirect("/navigator/invite?rotated=1");
}
