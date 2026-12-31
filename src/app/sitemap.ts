import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { esPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PAGES = [
  { path: "/", priority: 1 },
  { path: "/pilot", priority: 0.8 },
  { path: "/privacy", priority: 0.5 },
  { path: "/security", priority: 0.5 },
  { path: "/terms", priority: 0.4 },
  { path: "/delete-data", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = env.appUrl;
  // Each language URL is its own entry, and each lists both versions.
  return PAGES.flatMap(({ path, priority }) => {
    const languages = { "en-US": `${base}${path}`, "es-US": `${base}${esPath(path)}` };
    return [languages["en-US"], languages["es-US"]].map((url) => ({
      url,
      changeFrequency: "monthly" as const,
      priority,
      alternates: { languages },
    }));
  });
}
