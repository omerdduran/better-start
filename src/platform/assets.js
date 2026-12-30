// @ts-check
/**
 * Local background media storage via IndexedDB. Large assets never enter
 * storage.sync or localStorage. Object URLs are managed by callers.
 */

export const DB_NAME = 'better-start-assets';
export const DB_VERSION = 1;
export const STORE_NAME = 'assets';
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm'];

/**
 * @param {{ type?: string, size?: number }} file
 * @param {'image' | 'video'} kind
 */
export function validateAssetFile(file, kind) {
  const type = String(file?.type ?? '').toLowerCase();
  const size = Number(file?.size ?? 0);
  const allowed = kind === 'video' ? VIDEO_TYPES : IMAGE_TYPES;
  if (!allowed.includes(type)) return { ok: false, code: 'asset.unsupported' };
  const max = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!Number.isFinite(size) || size <= 0 || size > max) return { ok: false, code: 'asset.too_large', max };
  return { ok: true, kind };
}

/** @type {Promise<IDBDatabase> | null} */
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(Object.assign(new Error('IndexedDB unavailable'), { code: 'asset.unavailable' }));
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(Object.assign(new Error('IndexedDB unavailable'), { code: 'asset.unavailable', cause: error }));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open asset database'));
    request.onblocked = () => reject(new Error('Asset database is blocked'));
  });
  return dbPromise;
}

/**
 * @param {IDBRequest} request
 */
function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

/**
 * @param {string} id
 * @param {any} value
 */
async function recordMeta(id, value) {
  return { id, type: value.type, size: value.size, kind: value.kind, name: value.name, createdAt: value.createdAt };
}

export function generateAssetId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replaceAll('-', '').slice(0, 24);
  }
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * @param {Blob} blob
 * @param {{ name?: string }} [options]
 */
export async function putAsset(blob, options = {}) {
  const kind = String(blob?.type ?? '').startsWith('video/') ? 'video' : 'image';
  const validation = validateAssetFile({ type: blob?.type, size: blob?.size }, kind);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.code), { code: validation.code });
  }
  const id = generateAssetId();
  const record = {
    id,
    type: blob.type,
    size: blob.size,
    kind,
    name: String(options.name ?? '').slice(0, 120),
    createdAt: Date.now(),
    blob
  };
  let db;
  try {
    db = await openDb();
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) throw error;
    throw Object.assign(new Error('asset.unavailable'), { code: 'asset.unavailable', cause: error });
  }
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error ?? new Error('Asset write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('Asset write aborted'));
    });
  } catch (error) {
    const name = error?.name ?? '';
    if (name === 'QuotaExceededError' || /quota/i.test(String(error?.message ?? ''))) {
      throw Object.assign(new Error('asset.quota'), { code: 'asset.quota', cause: error });
    }
    throw Object.assign(new Error('asset.write_failed'), { code: 'asset.write_failed', cause: error });
  }
  return recordMeta(id, record);
}

/**
 * @param {string} id
 */
export async function getAssetRecord(id) {
  if (!id) return null;
  let db;
  try {
    db = await openDb();
  } catch {
    return null;
  }
  const tx = db.transaction(STORE_NAME, 'readonly');
  const record = await reqToPromise(tx.objectStore(STORE_NAME).get(id));
  return record ?? null;
}

/**
 * @param {string} id
 * @returns {Promise<Blob | null>}
 */
export async function getAssetBlob(id) {
  const record = await getAssetRecord(id);
  return record?.blob instanceof Blob ? record.blob : null;
}

/**
 * @param {string} id
 */
export async function deleteAsset(id) {
  if (!id) return;
  let db;
  try {
    db = await openDb();
  } catch {
    return;
  }
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).delete(id);
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(undefined);
    tx.onerror = () => reject(tx.error ?? new Error('Asset delete failed'));
  });
}

/**
 * Delete assets not present in the used id set. Returns removed count.
 * @param {Set<string>} usedIds
 */
export async function cleanupUnusedAssets(usedIds) {
  let db;
  try {
    db = await openDb();
  } catch {
    return 0;
  }
  const tx = db.transaction(STORE_NAME, 'readandwrite' in IDBTransaction.prototype ? 'readwrite' : 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  const records = await reqToPromise(store.getAll());
  let removed = 0;
  for (const record of records) {
    if (!usedIds.has(record.id)) {
      store.delete(record.id);
      removed += 1;
    }
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(undefined);
    tx.onerror = () => reject(tx.error ?? new Error('Asset cleanup failed'));
  });
  return removed;
}

/**
 * @returns {Promise<Array<{ id: string, type: string, size: number, kind: string, name: string, createdAt: number }>>}
 */
export async function listAssets() {
  let db;
  try {
    db = await openDb();
  } catch {
    return [];
  }
  const tx = db.transaction(STORE_NAME, 'readonly');
  const records = await reqToPromise(tx.objectStore(STORE_NAME).getAll());
  return records.map((record) => ({
    id: record.id,
    type: record.type,
    size: record.size,
    kind: record.kind,
    name: record.name,
    createdAt: record.createdAt
  }));
}
