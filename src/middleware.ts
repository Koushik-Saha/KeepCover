import { NextResponse, type NextRequest } from "next/server";

// Pages that need a signed-in user. The real session check happens on the
// server (requireUser); this just sends signed-out visitors to /login fast.
const PROTECTED = ["/dashboard", "/hours", "/exemptions", "/report", "/settings", "/navigator", "/admin", "/onboarding"];
const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (SESSION_COOKIES.some((c) => req.cookies.has(c))) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
