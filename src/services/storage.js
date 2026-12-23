// IndexedDB for frame data JSONs (handles multi-MB SF6 + GGST easily)
// localStorage for lightweight memos & app state (instant synchronous load)

const DB_NAME = 'fglab_db_v1';
const DB_VERSION = 1;
const STORE_FRAMES = 'frame_datasets';

export const STATE_KEY = 'fglab_state_v1';
// Snapshot of the pre-restore state, written before a backup import overwrites.
export const STATE_BACKUP_KEY = 'fglab_state_backup_v1';
// Quarantine for unparseable persisted state, so it is not silently lost.
export const STATE_CORRUPT_KEY = 'fglab_state_corrupt_v1';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FRAMES)) {
        db.createObjectStore(STORE_FRAMES, { keyPath: 'game' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGetFrameDataset(game) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FRAMES, 'readonly');
      const req = tx.objectStore(STORE_FRAMES).get(game);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function idbPutFrameDataset(record) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FRAMES, 'readwrite');
      tx.objectStore(STORE_FRAMES).put(record);
      // Resolve on transaction completion, not just request success, so a
      // quota/abort failure is reported to the caller.
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  } catch {
    return false;
  }
}

export async function idbDeleteFrameDataset(game) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FRAMES, 'readwrite');
      tx.objectStore(STORE_FRAMES).delete(game);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  } catch {
    return false;
  }
}

export function loadLocalState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STATE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Quarantine the corrupt payload instead of silently discarding it;
    // the next save would otherwise overwrite the only copy.
    try {
      localStorage.setItem(STATE_CORRUPT_KEY, raw);
    } catch {
      // Storage unavailable/full: nothing more we can do.
    }
    return null;
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Quarantine a structurally broken saved state before falling back. */
export function quarantineLocalState(value) {
  try {
    localStorage.setItem(
      STATE_CORRUPT_KEY,
      typeof value === 'string' ? value : JSON.stringify(value)
    );
    return true;
  } catch {
    return false;
  }
}

/** Snapshot current state before a destructive restore. Returns success. */
export function backupLocalState(state) {
  try {
    localStorage.setItem(
      STATE_BACKUP_KEY,
      JSON.stringify({ backedUpAt: new Date().toISOString(), state })
    );
    return true;
  } catch {
    return false;
  }
}
