import { openDB, type DBSchema, type IDBPDatabase } from "idb";

interface CoordinationDb extends DBSchema {
  locks: {
    key: string;
    value: { name: string; owner: string; expiresAt: number };
  };
}

interface CoordinationLockOptions {
  leaseMs: number;
  retryMs?: number;
  signal?: AbortSignal;
}

let dbPromise: Promise<IDBPDatabase<CoordinationDb>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<CoordinationDb>("cbm-coordination", 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("locks")) db.createObjectStore("locks");
      },
    });
  }
  return dbPromise;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Operation cancelled", "AbortError");
}

function waitBeforeRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);
    const timer = window.setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", abort);
      resolve();
    }
    function abort() {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("Operation cancelled", "AbortError"));
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function tryAcquire(name: string, owner: string, leaseMs: number): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction("locks", "readwrite");
  const current = await tx.store.get(name);
  if (current && current.expiresAt > Date.now()) {
    await tx.done;
    return false;
  }
  await tx.store.put({ name, owner, expiresAt: Date.now() + leaseMs }, name);
  await tx.done;
  return true;
}

async function renew(name: string, owner: string, leaseMs: number): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("locks", "readwrite");
  const current = await tx.store.get(name);
  if (current?.owner === owner && current.expiresAt > Date.now()) {
    await tx.store.put({ ...current, expiresAt: Date.now() + leaseMs }, name);
  }
  await tx.done;
}

async function release(name: string, owner: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("locks", "readwrite");
  const current = await tx.store.get(name);
  if (current?.owner === owner) await tx.store.delete(name);
  await tx.done;
}

/** IndexedDB transactions provide a same-origin lock when Web Locks are absent. */
export async function withIndexedDbLock<T>(
  name: string,
  options: CoordinationLockOptions,
  run: () => Promise<T>,
): Promise<T> {
  const { leaseMs, retryMs = 100, signal } = options;
  const owner = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  try {
    while (true) {
      throwIfAborted(signal);
      if (await tryAcquire(name, owner, leaseMs)) break;
      await waitBeforeRetry(retryMs, signal);
    }
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) throw error;
    // Storage can be disabled in private or restricted browser contexts.
    throwIfAborted(signal);
    return run();
  }

  let renewal = Promise.resolve();
  const heartbeat = window.setInterval(() => {
    renewal = renewal.then(() => renew(name, owner, leaseMs)).catch(() => undefined);
  }, Math.max(1_000, Math.floor(leaseMs / 3)));
  try {
    throwIfAborted(signal);
    return await run();
  } finally {
    window.clearInterval(heartbeat);
    await renewal;
    await release(name, owner).catch(() => undefined);
  }
}
