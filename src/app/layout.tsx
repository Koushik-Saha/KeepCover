import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/session";
import { siteUrl } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return {
    metadataBase: siteUrl(),
    title: { default: t("meta.title"), template: `%s · ${t("common.appName")}` },
    description: t("meta.description"),
    applicationName: "KeepCover",
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: { capable: true, title: "KeepCover", statusBarStyle: "default" },
    robots: { index: true, follow: true },
    openGraph: { type: "website", siteName: "KeepCover", locale: locale === "es" ? "es_US" : "en_US" },
    twitter: { card: "summary_large_image" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b5642",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ locale, messages, t }, user] = await Promise.all([getI18n(), getCurrentUser()]);
  return (
    <html lang={locale}>
      <body className="min-h-screen">
        <a
          href="#main"
          className="sr-only z-50 bg-white px-4 py-3 font-bold focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
        >
          {t("common.skipToContent")}
        </a>
        <I18nProvider locale={locale} messages={messages}>
          <SiteHeader t={t} locale={locale} signedIn={!!user} />
          <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 pt-5 focus:outline-none">
            {children}
          </main>
          <SiteFooter t={t} />
        </I18nProvider>
      </body>
    </html>
  );
}
