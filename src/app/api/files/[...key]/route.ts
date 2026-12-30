import { NextResponse } from "next/server";
import { canNavigatorView } from "@/lib/access";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { parseKey, readUpload } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Serve a proof file only to its owner, or to a navigator the owner is
 * currently sharing with. Everyone else gets 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const notFound = () => new NextResponse("Not found", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return notFound();

  const key = (await params).key.join("/");
  const parsed = parseKey(key);
  if (!parsed) return notFound();

  const allowed = parsed.ownerId === user.id || (await canNavigatorView(user, parsed.ownerId));
  if (!allowed) return notFound();

  // The key must still be attached to one of the owner's records.
  const [entry, exemption] = await Promise.all([
    prisma.hourEntry.findFirst({ where: { userId: parsed.ownerId, proofFileUrl: key }, select: { id: true } }),
    prisma.exemption.findFirst({ where: { userId: parsed.ownerId, documentUrl: key }, select: { id: true } }),
  ]);
  if (!entry && !exemption) return notFound();

  const data = await readUpload(key);
  if (!data) return notFound();

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": parsed.contentType,
      "Content-Length": String(data.length),
      "Content-Disposition": `inline; filename="proof.${key.split(".").pop()}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
    },
  });
}
