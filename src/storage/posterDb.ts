const DB_NAME = 'prompt_arena_posters_v1';
const STORE_NAME = 'posters';

function openPosterDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function savePosterImage(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openPosterDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write poster image'));
    });
    db.close();
  } catch {
    // Graceful fallback: keep in-memory cache if IndexedDB is blocked
    memoryPosterCache.set(key, dataUrl);
  }
}

export async function loadPosterImage(key: string): Promise<string | null> {
  if (memoryPosterCache.has(key)) {
    return memoryPosterCache.get(key) ?? null;
  }
  try {
    const db = await openPosterDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read poster image'));
    });
    db.close();
    if (result) {
      memoryPosterCache.set(key, result);
    }
    return result;
  } catch {
    return memoryPosterCache.get(key) ?? null;
  }
}

export async function clearAllPosterImages(): Promise<void> {
  memoryPosterCache.clear();
  try {
    const db = await openPosterDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear poster store'));
    });
    db.close();
  } catch {
    // ignore
  }
}

const memoryPosterCache = new Map<string, string>();
