import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createEntry } from "@/lib/entries";
import { isSameOrigin } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Create an hour entry (multipart form). Used online and by the offline queue. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ errors: { form: "fileSize" } }, { status: 400 });
  }
  const result = await createEntry(user.id, form);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: 400 });

  revalidatePath("/dashboard");
  revalidatePath("/hours");
  return NextResponse.json(
    { id: result.entry.id, duplicate: !!result.duplicate },
    { status: result.duplicate ? 200 : 201 },
  );
}
