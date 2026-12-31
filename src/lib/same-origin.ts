import "server-only";

/**
 * CSRF guard for JSON/multipart API routes that use the session cookie:
 * the browser must say the request came from our own origin.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * For GET downloads (packet, CSV, flyer, files, data export): refuse requests
 * another website started (Sec-Fetch-Site: cross-site), so a hostile page
 * can't make a signed-in browser fetch them. Typed URLs, bookmarks and our own
 * links are allowed.
 */
export function notCrossSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  return site !== "cross-site";
}
