import { NextResponse } from "next/server";
import { canNavigatorView } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { check, schemas } from "@/lib/schemas";
import { notCrossSite } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";
import { parseKey, readUpload, verifyFileUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Serve a proof file. All of these must hold, or the answer is 404:
 *  1. the link is signed for this viewer and not expired (see fileUrl());
 *  2. the viewer is signed in;
 *  3. the viewer owns the file, or is a navigator the owner shares with right now;
 *  4. the file is still attached to one of the owner's records.
 * Files are never served from a public path.
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!notCrossSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return notFound();

  const k = check(schemas.fileKey, (await params).key.join("/"));
  const parsed = k.ok ? parseKey(k.data) : null;
  if (!k.ok || !parsed) return notFound();
  const key = k.data;

  const q = new URL(req.url).searchParams;
  const sig = verifyFileUrl(key, user.id, q.get("exp"), q.get("sig"));
  if (sig === "expired") {
    return new NextResponse("This link has expired. Go back and refresh the page to open the file.", {
      status: 410,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (sig !== "ok") return notFound();

  const allowed = parsed.ownerId === user.id || (await canNavigatorView(user, parsed.ownerId));
  if (!allowed) return notFound();

  const [entry, exemption] = await Promise.all([
    prisma.hourEntry.findFirst({ where: { userId: parsed.ownerId, proofFileUrl: key }, select: { id: true } }),
    prisma.exemption.findFirst({ where: { userId: parsed.ownerId, documentUrl: key }, select: { id: true } }),
  ]);
  if (!entry && !exemption) return notFound();

  const data = await readUpload(key);
  if (!data) return notFound();
  if (parsed.ownerId !== user.id) {
    await audit({ actorId: user.id, action: "view_proof_file", organizationId: user.membership?.organizationId, memberId: parsed.ownerId });
  }

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": parsed.contentType,
      "Content-Length": String(data.length),
      "Content-Disposition": `inline; filename="proof.${key.split(".").pop()}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
