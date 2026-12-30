"use client";

import { signOut } from "next-auth/react";

async function clearPageCache() {
  try {
    navigator.serviceWorker?.controller?.postMessage("clear-pages");
    if ("caches" in window) await caches.delete("kc-pages-v1");
  } catch {
    /* ignore */
  }
}

export function SignOutButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        await clearPageCache();
        signOut({ callbackUrl: "/" });
      }}
      className="min-h-tap rounded-lg px-3 font-semibold text-white underline underline-offset-2 hover:bg-brand-800"
    >
      {label}
    </button>
  );
}
