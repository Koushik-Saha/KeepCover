import "server-only";
import type { Metadata } from "next";
import { env } from "@/lib/env";
import type { Locale } from "@/lib/i18n/config";

/**
 * Metadata for a public page. Spanish has its own crawlable URL (/es/...) so
 * search engines can index both languages; hreflang ties them together.
 */
export function publicMetadata(opts: { path: string; title: string; description: string; locale: Locale; absoluteTitle?: boolean }): Metadata {
  const base = env.appUrl.replace(/\/$/, "");
  const en = `${base}${opts.path}`;
  const es = `${base}${esPath(opts.path)}`;
  const url = opts.locale === "es" ? es : en;
  // One text-only card for every page (src/app/opengraph-image.tsx).
  const images = [{ url: `${base}/opengraph-image`, width: 1200, height: 630, alt: "KeepCover" }];
  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    alternates: { canonical: url, languages: { "en-US": en, "es-US": es, "x-default": en } },
    openGraph: {
      type: "website",
      siteName: "KeepCover",
      url,
      title: opts.title,
      description: opts.description,
      locale: opts.locale === "es" ? "es_US" : "en_US",
      alternateLocale: opts.locale === "es" ? ["en_US"] : ["es_US"],
      images,
    },
    twitter: { card: "summary_large_image", title: opts.title, description: opts.description, images },
  };
}

export function siteUrl(): URL {
  return new URL(env.appUrl);
}

/** Spanish URL of a public page: "/" → "/es", "/pilot" → "/es/pilot" (see middleware). */
export function esPath(path: string): string {
  return path === "/" ? "/es" : `/es${path}`;
}
