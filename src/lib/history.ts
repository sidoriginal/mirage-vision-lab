import type { HistoryRecord } from "./types";

const DB_NAME = "mirage-lab";
const DB_VERSION = 1;
const STORE = "runs";
export const HISTORY_LIMIT = 50;
const SIZE_BUDGET = 150 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser does not expose IndexedDB, so history will not persist."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("at", "at");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("The local history database could not be opened."));
    request.onblocked = () =>
      reject(new Error("The local history database is locked by another tab."));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function readAll(db: IDBDatabase): Promise<HistoryRecord[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as HistoryRecord[]);
    request.onerror = () => reject(request.error ?? new Error("History could not be read."));
  });
}

async function prune(db: IDBDatabase): Promise<void> {
  const rows = (await readAll(db)).sort((a, b) => b.at - a.at);
  const drop: number[] = [];
  let budget = 0;

  rows.forEach((row, index) => {
    if (row.id == null) return;
    const size = row.thumb?.size ?? JSON.stringify(row.result).length;
    const fits = index < HISTORY_LIMIT && budget + size <= SIZE_BUDGET;
    if (fits) budget += size;
    else drop.push(row.id);
  });

  if (!drop.length) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const id of drop) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Old history entries could not be removed."));
  });
}

export async function saveRun(record: HistoryRecord): Promise<number> {
  const db = await openDb();
  const id = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const request = tx.objectStore(STORE).add(record);
    request.onsuccess = () => resolve(Number(request.result));
    request.onerror = () => reject(request.error ?? new Error("This run could not be saved."));
  });
  await prune(db);
  return id;
}

export async function listRuns(limit = HISTORY_LIMIT): Promise<HistoryRecord[]> {
  const db = await openDb();
  const rows = await readAll(db);
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

export async function clearRuns(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("History could not be cleared."));
  });
}

export async function allRuns(): Promise<HistoryRecord[]> {
  const db = await openDb();
  return (await readAll(db)).sort((a, b) => b.at - a.at);
}
