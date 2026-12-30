"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { listQueue, markFailed, QUEUE_EVENT, removeQueued, sendEntry, toFormData, type QueuedEntry } from "@/lib/offline-queue";

const RETRY_MS = 30_000;

/**
 * Shows connection status and uploads entries saved while offline.
 * Mounted once in the signed-in layout.
 */
export function OfflineSync({ userId }: { userId: string }) {
  const { t, intl } = useI18n();
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [items, setItems] = useState<QueuedEntry[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const running = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setItems(await listQueue(userId));
    } catch {
      /* IndexedDB unavailable (private mode) — nothing queued */
    }
  }, [userId]);

  const sync = useCallback(async () => {
    if (running.current || !navigator.onLine) return;
    running.current = true;
    let uploaded = 0;
    try {
      const queue = (await listQueue(userId)).filter((i) => !i.error);
      if (queue.length) setSyncing(true);
      for (const item of queue) {
        const result = await sendEntry(toFormData(item));
        if (result === "ok") {
          await removeQueued(item.clientId);
          uploaded += 1;
        } else if (result === "offline" || result === "auth" || result === "server") {
          break; // try again later
        } else {
          const key = Object.values(result.errors)[0] ?? "date";
          await markFailed(item, key);
        }
      }
    } catch {
      /* ignore; next retry will pick it up */
    } finally {
      running.current = false;
      setSyncing(false);
      await refresh();
      if (uploaded > 0) {
        setJustSynced(true);
        router.refresh();
        setTimeout(() => setJustSynced(false), 6000);
      }
    }
  }, [userId, refresh, router]);

  useEffect(() => {
    setOnline(navigator.onLine);
    refresh().then(sync);
    const goOnline = () => {
      setOnline(true);
      sync();
    };
    const goOffline = () => setOnline(false);
    const onQueue = () => {
      refresh();
      sync();
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener(QUEUE_EVENT, onQueue);
    const timer = setInterval(sync, RETRY_MS);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener(QUEUE_EVENT, onQueue);
      clearInterval(timer);
    };
  }, [refresh, sync]);

  const pending = items.filter((i) => !i.error);
  const failed = items.filter((i) => i.error);
  const fmtDay = (d: string) =>
    new Intl.DateTimeFormat(intl, { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${d}T00:00:00Z`));

  if (online && !pending.length && !failed.length && !justSynced) return null;

  return (
    <div className="mb-4 space-y-2 print:hidden" aria-live="polite">
      {!online ? (
        <p className="rounded-xl bg-ink px-4 py-3 font-semibold text-white">
          <span aria-hidden="true">⚡ </span>
          {t("offline.banner")}
        </p>
      ) : null}
      {pending.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warn-50 px-4 py-3 text-warn-800">
          <p className="font-semibold">
            {syncing
              ? t("offline.syncing")
              : pending.length === 1
                ? t("offline.pendingOne")
                : t("offline.pending", { count: pending.length })}
          </p>
          {online && !syncing ? (
            <button type="button" className="btn-link text-warn-800" onClick={sync}>
              {t("offline.retry")}
            </button>
          ) : null}
        </div>
      ) : null}
      {failed.map((item) => (
        <div key={item.clientId} role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-danger-700">
          <p className="font-semibold">
            {t("offline.failed", {
              date: fmtDay(item.date),
              reason: t(`hours.errors.${item.error}` as MessageKey),
            })}
          </p>
          <button type="button" className="btn-link text-danger-700" onClick={() => removeQueued(item.clientId)}>
            {t("offline.discard")}
          </button>
        </div>
      ))}
      {justSynced && online && !pending.length ? (
        <p className="rounded-xl bg-ok-50 px-4 py-3 font-semibold text-ok-700">{t("offline.synced")}</p>
      ) : null}
    </div>
  );
}
