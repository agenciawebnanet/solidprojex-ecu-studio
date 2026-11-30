export type StoredProject = {
  id: string;
  name: string;
  driverId: string | null;
  size: number;
  bytes: ArrayBuffer;
  createdAt: number;
  updatedAt: number;
};

export type SaveProjectInput = {
  id?: string;
  name: string;
  driverId: string | null;
  bytes: Uint8Array;
};

const DB_NAME = "solidprojex-ecu-studio";
const STORE_NAME = "projects";
const DB_VERSION = 1;
const MAX_PROJECTS = 12;

let dbPromise: Promise<IDBDatabase> | null = null;

export function isStorageAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  if (!isStorageAvailable()) {
    return Promise.reject(new Error("IndexedDB is not available in this browser"));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Cannot open IndexedDB"));
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

export async function saveProject(input: SaveProjectInput): Promise<StoredProject> {
  const db = await openDb();
  const now = Date.now();
  const id = input.id ?? `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const existing = await getProject(id);
  const bytes = input.bytes.slice();
  const record: StoredProject = {
    id,
    name: input.name,
    driverId: input.driverId,
    size: bytes.length,
    bytes: bytes.buffer as ArrayBuffer,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const transaction = db.transaction(STORE_NAME, "readwrite");
  transaction.objectStore(STORE_NAME).put(record);
  await transactionDone(transaction);
  await pruneProjects();
  return record;
}

export async function listProjects(): Promise<StoredProject[]> {
  const db = await openDb();
  const transaction = db.transaction(STORE_NAME, "readonly");
  const records = await requestResult(
    transaction.objectStore(STORE_NAME).getAll() as IDBRequest<StoredProject[]>,
  );
  return records.sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function getProject(id: string): Promise<StoredProject | null> {
  const db = await openDb();
  const transaction = db.transaction(STORE_NAME, "readonly");
  const record = await requestResult(
    transaction.objectStore(STORE_NAME).get(id) as IDBRequest<StoredProject | undefined>,
  );
  return record ?? null;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction(STORE_NAME, "readwrite");
  transaction.objectStore(STORE_NAME).delete(id);
  await transactionDone(transaction);
}

async function pruneProjects(): Promise<void> {
  const projects = await listProjects();
  if (projects.length <= MAX_PROJECTS) return;
  const db = await openDb();
  const transaction = db.transaction(STORE_NAME, "readwrite");
  for (const project of projects.slice(MAX_PROJECTS)) {
    transaction.objectStore(STORE_NAME).delete(project.id);
  }
  await transactionDone(transaction);
}
