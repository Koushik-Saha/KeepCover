import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { deleteEntry, updateEntry } from "@/lib/entries";
import { isSameOrigin } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await updateEntry(user.id, (await params).id, await req.formData());
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: result.errors.form ? 404 : 400 });
  revalidatePath("/dashboard");
  revalidatePath("/hours");
  return NextResponse.json({ id: result.entry.id, month: result.entry.date.toISOString().slice(0, 7) });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const entry = await deleteEntry(user.id, (await params).id);
  if (!entry) return NextResponse.json({ error: "not found" }, { status: 404 });
  revalidatePath("/dashboard");
  revalidatePath("/hours");
  return NextResponse.json({ ok: true });
}
