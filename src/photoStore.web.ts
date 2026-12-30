// Web: IndexedDB (hundreds of MB, vs ~5 MB for localStorage).
const DB = 'ourdays';
const STORE = 'photos';

let dbp: Promise<IDBDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        // ask the browser not to evict our data when storage runs low
        navigator.storage?.persist?.().catch(() => {});
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const putPhoto = async (id: string, dataUrl: string) => { await run('readwrite', (s) => s.put(dataUrl, id)); };
export const getPhoto = async (id: string): Promise<string | undefined> => {
  try { return (await run('readonly', (s) => s.get(id))) as string | undefined; } catch { return undefined; }
};
export const deletePhoto = async (id: string) => { await run('readwrite', (s) => s.delete(id)).catch(() => {}); };
