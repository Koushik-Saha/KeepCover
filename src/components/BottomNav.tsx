"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@prisma/client";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";

type Item = { href: string; label: MessageKey; icon: keyof typeof ICONS };

const ICONS = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v10h5v-6h3v6h5V10",
  add: "M12 5v14M5 12h14",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  report: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  people: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.4M15.5 3.6a3.5 3.5 0 0 1 0 6.8",
  shield: "M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
};

function itemsFor(role: Role): Item[] {
  if (role === "admin")
    return [
      { href: "/admin", label: "nav.admin", icon: "shield" },
      { href: "/navigator", label: "nav.navigator", icon: "people" },
      { href: "/navigator/invite", label: "nav.invite", icon: "qr" },
      { href: "/navigator/stats", label: "nav.stats", icon: "chart" },
      { href: "/settings", label: "nav.more", icon: "settings" },
    ];
  if (role === "navigator")
    return [
      { href: "/navigator", label: "nav.navigator", icon: "people" },
      { href: "/navigator/invite", label: "nav.invite", icon: "qr" },
      { href: "/navigator/stats", label: "nav.stats", icon: "chart" },
      { href: "/settings", label: "nav.more", icon: "settings" },
    ];
  return [
    { href: "/dashboard", label: "nav.home", icon: "home" },
    { href: "/hours/new", label: "nav.add", icon: "add" },
    { href: "/hours", label: "nav.history", icon: "list" },
    { href: "/report", label: "nav.report", icon: "report" },
    { href: "/settings", label: "nav.more", icon: "settings" },
  ];
}

export function BottomNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const items = itemsFor(role);
  const active = (href: string) =>
    href === "/hours"
      ? pathname === "/hours" || /^\/hours\/[^/]+\/edit/.test(pathname)
      : href === "/navigator"
        ? pathname === "/navigator" || pathname.startsWith("/navigator/members")
        : pathname.startsWith(href);

  return (
    <nav
      aria-label={t("nav.label")}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)] print:hidden"
    >
      <ul className="mx-auto flex max-w-2xl">
        {items.map((item) => {
          const isActive = active(item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 text-center text-[13px] font-semibold leading-tight no-underline ${
                  isActive ? "bg-brand-50 text-brand-800" : "text-ink-muted"
                }`}
              >
                <svg
                  aria-hidden="true"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={item.icon === "add" ? 2.6 : 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={ICONS[item.icon]} />
                </svg>
                {t(item.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
