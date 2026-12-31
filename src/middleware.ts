import { NextResponse, type NextRequest } from "next/server";

// Pages that need a signed-in user. The real session check happens on the
// server (requireUser); this just sends signed-out visitors to /login fast.
const PROTECTED = ["/dashboard", "/hours", "/exemptions", "/report", "/settings", "/navigator", "/admin", "/onboarding", "/join"];
const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

/** Public pages that also have a Spanish URL under /es (for search engines). */
const PUBLIC_ES = new Set(["/", "/pilot", "/privacy", "/terms", "/security", "/delete-data"]);

/**
 * Content Security Policy with a fresh nonce per request. Next.js reads the
 * nonce from this header and adds it to its own scripts; anything else
 * (injected or third-party) is blocked. Only self-hosted Plausible, if set,
 * may load (it gets the nonce too, see PublicAnalytics).
 */
function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  const plausible = process.env.PLAUSIBLE_SRC ? new URL(process.env.PLAUSIBLE_SRC).origin : "";
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (progress bar width, PDF previews) need this; styles can't run code.
    `style-src 'self' 'unsafe-inline'`,
    // blob: for photo previews before upload; data: for tiny inline icons.
    `img-src 'self' data: blob:`,
    `font-src 'self'`,
    `connect-src 'self'${plausible ? ` ${plausible}` : ""}${dev ? " ws:" : ""}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `frame-src 'self'`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...((process.env.NEXTAUTH_URL ?? "").startsWith("https://") ? [`upgrade-insecure-requests`] : []),
  ].join("; ");
}

type Ctx = { req: NextRequest; headers: Headers; csp: string };

function finish(ctx: Ctx, res: NextResponse): NextResponse {
  res.headers.set("Content-Security-Policy", ctx.csp);
  return res;
}
const next = (ctx: Ctx) => finish(ctx, NextResponse.next({ request: { headers: ctx.headers } }));

/** Serve this request in `lang` and remember the choice in the kc_lang cookie. */
function inLang(ctx: Ctx, lang: "en" | "es", opts: { rewriteTo?: URL; redirectTo?: URL } = {}): NextResponse {
  const cookies = (ctx.headers.get("cookie") ?? "").split(/;\s*/).filter((c) => c && !c.startsWith("kc_lang="));
  ctx.headers.set("cookie", [...cookies, `kc_lang=${lang}`].join("; "));
  const res = opts.redirectTo
    ? NextResponse.redirect(opts.redirectTo)
    : opts.rewriteTo
      ? finish(ctx, NextResponse.rewrite(opts.rewriteTo, { request: { headers: ctx.headers } }))
      : next(ctx);
  res.cookies.set("kc_lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

/**
 * Language from the URL, for visitors and crawlers without cookies:
 * /es and /es/<page> serve the Spanish version of a public page (rewrite, not
 * redirect); ?lang=en|es on any page switches language in place.
 */
function withLang(ctx: Ctx): NextResponse | null {
  const { pathname } = ctx.req.nextUrl;
  if (pathname === "/es" || pathname.startsWith("/es/")) {
    const target = pathname === "/es" ? "/" : pathname.slice(3);
    if (!PUBLIC_ES.has(target)) {
      // No Spanish URL for app pages (e.g. /es/login): send them to the real
      // page with ?lang=es instead of a 404, keeping any other query params.
      const url = ctx.req.nextUrl.clone();
      url.pathname = target;
      url.searchParams.set("lang", "es");
      return inLang(ctx, "es", { redirectTo: url });
    }
    const url = ctx.req.nextUrl.clone();
    url.pathname = target;
    // "Switch to English" on a Spanish URL: go to the English URL.
    if (url.searchParams.get("lang") === "en") return inLang(ctx, "en", { redirectTo: url });
    url.searchParams.delete("lang");
    return inLang(ctx, "es", { rewriteTo: url });
  }
  const lang = ctx.req.nextUrl.searchParams.get("lang");
  return lang === "en" || lang === "es" ? inLang(ctx, lang) : null;
}

export function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const ctx: Ctx = { req, headers, csp };

  const { pathname } = req.nextUrl;
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return withLang(ctx) ?? next(ctx);
  if (SESSION_COOKIES.some((c) => req.cookies.has(c))) return next(ctx);
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname.startsWith("/join/") ? `?next=${encodeURIComponent(pathname)}` : "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|apple-icon.png|manifest.webmanifest|sw.js|robots.txt|sitemap.xml|opengraph-image).*)"],
};
