import type { NextConfig } from "next";

// Sent on every response. Pages also get a nonce-based Content-Security-Policy
// from src/middleware.ts; API responses get this strict fallback.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  // Browsers only honor this over HTTPS, so it's safe to always send.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];
const apiHeaders = [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }];

const nextConfig: NextConfig = {
  output: "standalone",
  // Put <title>/description/Open Graph in <head> for every visitor, not just
  // known bots: link previews and audits read the head only.
  htmlLimitedBots: /.*/,
  // Lets a dev server run beside a production build without sharing files.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Proof uploads are capped at 5 MB in the app; leave headroom for form fields.
      bodySizeLimit: "6mb",
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Files set their own CSP (they must render images/PDFs inline).
      { source: "/api/((?!files/).*)", headers: apiHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
