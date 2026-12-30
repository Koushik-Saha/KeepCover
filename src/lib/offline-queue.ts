// Browser-only queue of hour entries that could not be sent (no connection).
// Stored in IndexedDB so entries — including the proof photo — survive a
// reload or the phone killing the tab. Each item is tagged with the user id,
// so a shared phone never uploads one person's hours to another's account.

export type QueuedEntry = {
  clientId: string;
  userId: string;
  date: string;
  hours: string;
  category: string;
  note: string;
  proof?: Blob | null;
  proofName?: string;
  queuedAt: number;
  /** Set when the server rejected the entry (e.g. over 24 hours that day). */
  error?: string;
};

const DB = "keepcover";
const STORE = "entryQueue";
export const QUEUE_EVENT = "keepcover:queue-changed";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "clientId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

function changed() {
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export async function enqueue(item: QueuedEntry) {
  await tx("readwrite", (s) => s.put(item));
  changed();
}

export async function listQueue(userId: string): Promise<QueuedEntry[]> {
  const all = await tx<QueuedEntry[]>("readonly", (s) => s.getAll() as IDBRequest<QueuedEntry[]>);
  return all.filter((i) => i.userId === userId).sort((a, b) => a.queuedAt - b.queuedAt);
}

export async function removeQueued(clientId: string) {
  await tx("readwrite", (s) => s.delete(clientId));
  changed();
}

export async function markFailed(item: QueuedEntry, error: string) {
  await tx("readwrite", (s) => s.put({ ...item, error }));
  changed();
}

export function newClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function toFormData(item: Pick<QueuedEntry, "clientId" | "date" | "hours" | "category" | "note" | "proof" | "proofName">) {
  const fd = new FormData();
  fd.set("clientId", item.clientId);
  fd.set("date", item.date);
  fd.set("hours", item.hours);
  fd.set("category", item.category);
  fd.set("note", item.note);
  if (item.proof) fd.set("proof", item.proof, item.proofName || "proof.jpg");
  return fd;
}

export type SendResult = "ok" | "offline" | { errors: Record<string, string> } | "auth" | "server";

/** POST one entry. "offline" means try again later; errors mean fix or discard. */
export async function sendEntry(fd: FormData): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch("/api/entries", { method: "POST", body: fd, credentials: "same-origin" });
  } catch {
    return "offline";
  }
  if (res.ok) return "ok";
  if (res.status === 401) return "auth";
  if (res.status === 400) {
    const body = await res.json().catch(() => ({}));
    return { errors: body.errors ?? {} };
  }
  return "server";
}
