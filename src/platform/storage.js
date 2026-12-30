// @ts-check
import { browserAdapter } from './browser.js';
import { DEFAULT_CONFIG, DEFAULT_LOCAL_DATA, SCHEMA_VERSION } from '../core/defaults.js';
import { validateConfig, validateLocalData } from '../core/validation.js';
import { detectFormat, migrateLegacy } from '../core/migrations.js';
import { deepClone, deepEqual, isPlainObject, stableStringify } from '../core/utils.js';

export const STORAGE_KEYS = {
  CONFIG: 'v2.config',
  LOCAL: 'v2.local',
  META: 'v2.meta',
  TX: 'v2.tx',
  CORRUPT_CONFIG: 'v2.corrupt.config',
  CORRUPT_LOCAL: 'v2.corrupt.local',
  CORRUPT_TX: 'v2.corrupt.tx',
  SYNC_MANIFEST: 'v2.sync.manifest',
  SYNC_CHUNK_PREFIX: 'v2.sync.chunk.'
};

export const SYNC_LIMITS = {
  /** Chrome storage.sync total quota in UTF-8 bytes. */
  bytes: 102400,
  /** Chrome storage.sync per-item quota in UTF-8 bytes. */
  bytesPerItem: 8192,
  /** Chrome storage.sync maximum item count. */
  items: 512,
  /** Base64 characters per chunk (multiple of 4, safely below per-item quota). */
  chunkChars: 7000
};

export const LEGACY_STORAGE_KEYS = [
  'theme',
  'defaultSearch',
  'customSearchEngines',
  'newTab',
  'focusPage',
  'pageTitle',
  'settingsIconHoverOnly',
  'weatherEnabled',
  'weatherLocation',
  'weatherF',
  'weatherHumidity',
  'weatherWind',
  'weatherUV',
  'clockEnabled',
  'clock24h',
  'clockShowDate',
  'clockShowSeconds',
  'clockSecondaryTimezones',
  'commandsColumns',
  'customCommands',
  'deletedCommands',
  'commandsOrder',
  'customThemeBackground',
  'customThemeText',
  'customThemeTextSubtle',
  'customThemeAccent'
];

export class StorageError extends Error {
  /**
   * @param {string} code
   * @param {string} [message]
   * @param {{ cause?: any, issues?: any[], details?: any }} [options]
   */
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = 'StorageError';
    this.code = code;
    this.cause = options.cause;
    this.issues = options.issues ?? [];
    this.details = options.details;
  }
}

/**
 * @param {any} error
 * @param {string} fallbackCode
 */
function normalizeError(error, fallbackCode = 'storage.error') {
  if (error instanceof StorageError) return error;
  const message = String(error?.message ?? error ?? '');
  const code = error?.code ?? '';
  if (code === 'storage.sync_capacity')
    return new StorageError('storage.sync_capacity', message, { cause: error, details: error?.details });
  if (code === 'storage.quota' || /quota|QUOTA_BYTES|exceeded/i.test(message)) {
    return new StorageError('storage.quota', 'Storage quota exceeded.', { cause: error });
  }
  if (code === 'storage.sync_unavailable') {
    return new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.', { cause: error });
  }
  if (code === 'storage.unavailable') {
    return new StorageError('storage.unavailable', 'Storage is unavailable.', { cause: error });
  }
  return new StorageError(fallbackCode, message || fallbackCode, { cause: error });
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** @param {string} text */
function utf8Encode(text) {
  return new TextEncoder().encode(text);
}

/** @param {Uint8Array} bytes */
function utf8Decode(bytes) {
  return new TextDecoder().decode(bytes);
}

/** @param {Uint8Array} bytes */
function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_ALPHABET[(triple >> 18) & 63];
    out += B64_ALPHABET[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64_ALPHABET[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_ALPHABET[triple & 63] : '=';
  }
  return out;
}

/** @param {string} text */
function base64ToBytes(text) {
  const clean = String(text).replace(/\s+/g, '');
  if (clean.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(clean)) throw new Error('Invalid base64');
  /** @type {number[]} */
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean[i];
    const c1 = clean[i + 1];
    const c2 = clean[i + 2];
    const c3 = clean[i + 3];
    if (c0 === '=' || c1 === '=') throw new Error('Invalid base64 padding');
    const v0 = B64_ALPHABET.indexOf(c0);
    const v1 = B64_ALPHABET.indexOf(c1);
    const v2 = c2 === '=' ? 0 : B64_ALPHABET.indexOf(c2);
    const v3 = c3 === '=' ? 0 : B64_ALPHABET.indexOf(c3);
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw new Error('Invalid base64');
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out.push((triple >> 16) & 255);
    if (c2 !== '=') out.push((triple >> 8) & 255);
    if (c3 !== '=') out.push(triple & 255);
  }
  return Uint8Array.from(out);
}

/** Pure JS SHA-256 for synchronous, dependency-free sync integrity checks. @param {Uint8Array} bytes */
function sha256Hex(bytes) {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
    0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
    0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
    0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(paddedLen - 4, bitLen >>> 0);
  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) W[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return [...H].map((value) => value.toString(16).padStart(8, '0')).join('');
}

/** @param {string} key @param {any} value */
export function syncItemBytes(key, value) {
  return utf8Encode(key).length + utf8Encode(JSON.stringify(value)).length;
}

/** @param {string} generation @param {number} index */
function syncChunkKey(generation, index) {
  return `${STORAGE_KEYS.SYNC_CHUNK_PREFIX}${generation}.${index}`;
}

/** @param {string} key */
function isSyncConfigKey(key) {
  return key === STORAGE_KEYS.CONFIG || key === STORAGE_KEYS.SYNC_MANIFEST || key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX);
}

const OWNED_LOCAL_KEYS = new Set([STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL, STORAGE_KEYS.META]);

/** @param {any} manifest */
function normalizeManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') return null;
  if (manifest.schema !== 1 || typeof manifest.generation !== 'string' || !manifest.generation) return null;
  if (!Number.isInteger(manifest.chunks) || manifest.chunks < 1 || manifest.chunks > 500) return null;
  if (!Number.isInteger(manifest.bytes) || manifest.bytes < 1) return null;
  if (typeof manifest.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(manifest.sha256)) return null;
  if (manifest.txId !== undefined && typeof manifest.txId !== 'string') return null;
  return manifest;
}

/** @param {any} ref */
function normalizeGenerationRef(ref) {
  if (!ref || typeof ref !== 'object') return null;
  if (typeof ref.generation !== 'string' || !ref.generation) return null;
  if (!Number.isInteger(ref.chunks) || ref.chunks < 1 || ref.chunks > 500) return null;
  if (!Number.isInteger(ref.bytes) || ref.bytes < 1) return null;
  if (typeof ref.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(ref.sha256)) return null;
  return { generation: ref.generation, chunks: ref.chunks, bytes: ref.bytes, sha256: ref.sha256 };
}

const processMutexes = new WeakMap();
const DEFAULT_LOCK_KEY = {};

/**
 * Fallback in-process mutex for environments without Web Locks (Node tests,
 * legacy browsers). Browser contexts are coordinated with navigator.locks.
 * @template T
 * @param {object} key
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
async function withProcessMutex(key, task) {
  const previous = processMutexes.get(key) ?? Promise.resolve();
  /** @type {() => void} */
  let release = () => {};
  const current = new Promise((resolve) => {
    release = () => resolve(undefined);
  });
  processMutexes.set(
    key,
    previous.then(() => current)
  );
  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    release();
  }
}

/**
 * Versioned, explicit-backend storage service.
 * - Configuration lives in one authoritative backend (local or sync).
 * - Sync configuration is stored as committed, chunked generations.
 * - Local-only user data always lives in local storage.
 * - Validation happens before any write.
 * - Cross-context writes are serialized with Web Locks where supported.
 * - Multi-key operations use a recoverable transaction journal.
 * - Legacy keys are never deleted automatically.
 */
export class StorageService {
  /**
   * @param {{ raw?: any, now?: () => number, legacyKeys?: string[], lockName?: string }} [options]
   */
  constructor(options = {}) {
    this.raw = options.raw ?? browserAdapter;
    this.now = options.now ?? (() => Date.now());
    this.legacyKeys = options.legacyKeys ?? LEGACY_STORAGE_KEYS;
    this.lockName = options.lockName ?? 'better-start-storage-v2';
    /** @type {'local' | 'sync'} */
    this.backend = 'local';
    this.syncAvailable = false;
    this.syncUnsupported = false;
    this.fallback = false;
    /** @type {any} */
    this.config = null;
    /** @type {any} */
    this.localData = null;
    /** @type {any} */
    this.meta = null;
    this.initialized = false;
    this.recovery = null;
    this.migrated = false;
    /** @type {any[]} */
    this.warnings = [];
    /** @type {Set<(state: any) => void>} */
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.unsubscribeRaw = null;
    /** @type {Promise<any> | null} */
    this.initPromise = null;
    /** @type {any} */
    this.initResult = null;
    this.destroyed = false;
    this.reloadScheduled = false;
  }

  /**
   * Local per-instance queue. Cross-instance coordination is handled by
   * withLock() before tasks enter this queue.
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  enqueue(task) {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Run a task under the cross-context exclusive storage lock, then the local
   * queue. Recursive locking is never used by internal helpers.
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  async withLock(task) {
    const run = () => this.enqueue(task);
    const raw = /** @type {any} */ (this.raw);
    const locks = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).locks : null;
    if (locks && typeof locks.request === 'function' && raw?.useWebLocks !== false) {
      let entered = false;
      try {
        return await locks.request(this.lockName, { mode: 'exclusive' }, () => {
          entered = true;
          return run();
        });
      } catch (error) {
        if (entered) throw error;
        // Web Locks unavailable or denied: use process-local fallback below.
      }
    }
    const key =
      raw?.lockScope && typeof raw.lockScope === 'object'
        ? raw.lockScope
        : raw?.backing && typeof raw.backing === 'object'
          ? raw.backing
          : raw && typeof raw === 'object'
            ? raw
            : DEFAULT_LOCK_KEY;
    return withProcessMutex(/** @type {object} */ (key), run);
  }

  /**
   * Probe browser sync availability without distinguishing unsupported
   * standalone environments from temporary extension failures.
   */
  async probeSyncStatus() {
    if (this.raw?.isExtension === false) return { available: false, unsupported: true };
    try {
      await this.raw.storage.get('sync', '__better_start_probe__');
      return { available: true, unsupported: false };
    } catch {
      return { available: false, unsupported: false };
    }
  }

  async probeSync() {
    const status = await this.probeSyncStatus();
    return status.available;
  }

  /**
   * Strict key read used for authoritative state and recovery. Unlike
   * readKey(), failures are never collapsed into "missing".
   * @param {'local' | 'sync'} area
   * @param {string} key
   */
  async readKeyStrict(area, key) {
    try {
      const result = await this.raw.storage.get(area, key);
      return result?.[key];
    } catch (error) {
      if (area === 'sync') {
        throw new StorageError('storage.sync_unavailable', 'Browser sync storage is temporarily unavailable.', { cause: error });
      }
      throw normalizeError(error, 'storage.unavailable');
    }
  }

  /**
   * Strict area read used for authoritative state, recovery and transactions.
   * @param {'local' | 'sync'} area
   * @returns {Promise<Record<string, any>>}
   */
  async readAreaStrict(area) {
    try {
      const value = await this.raw.storage.get(area, null);
      return value && typeof value === 'object' ? value : {};
    } catch (error) {
      if (area === 'sync') {
        throw new StorageError('storage.sync_unavailable', 'Browser sync storage is temporarily unavailable.', { cause: error });
      }
      throw normalizeError(error, 'storage.unavailable');
    }
  }

  /**
   * @param {'local' | 'sync'} area
   * @param {string} key
   */
  async readKey(area, key) {
    try {
      const result = await this.raw.storage.get(area, key);
      return result?.[key];
    } catch {
      return undefined;
    }
  }

  /**
   * @param {'local' | 'sync'} area
   * @param {Record<string, any>} items
   */
  async writeItems(area, items) {
    try {
      await this.raw.storage.set(area, items);
    } catch (error) {
      throw normalizeError(error);
    }
  }

  /**
   * @param {'local' | 'sync'} area
   * @param {string | string[]} keys
   */
  async removeKeys(area, keys) {
    try {
      await this.raw.storage.remove(area, keys);
    } catch (error) {
      throw normalizeError(error);
    }
  }

  /**
   * @param {'local' | 'sync'} area
   * @returns {Promise<Record<string, any>>}
   */
  async readArea(area) {
    try {
      const value = await this.raw.storage.get(area, null);
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  /**
   * Read legacy keys from both backends.
   */
  async readLegacy() {
    let syncLegacy = {};
    let localLegacy = {};
    try {
      syncLegacy = (await this.raw.storage.get('sync', this.legacyKeys)) ?? {};
    } catch {
      syncLegacy = {};
    }
    try {
      localLegacy = (await this.raw.storage.get('local', this.legacyKeys)) ?? {};
    } catch {
      localLegacy = {};
    }
    return { syncLegacy, localLegacy };
  }

  // ---------- Chunked browser sync representation ----------

  /**
   * @param {Record<string, any>} areas
   * @param {any} ref
   */
  decodeSyncGeneration(areas, ref) {
    const normalized = normalizeGenerationRef(ref);
    if (!normalized) return { ok: false, error: 'invalid-generation' };
    let encoded = '';
    for (let index = 0; index < normalized.chunks; index += 1) {
      const chunk = areas[syncChunkKey(normalized.generation, index)];
      if (typeof chunk !== 'string') return { ok: false, error: 'missing-chunk', index };
      encoded += chunk;
    }
    try {
      const bytes = base64ToBytes(encoded);
      if (bytes.length !== normalized.bytes) return { ok: false, error: 'size-mismatch' };
      if (sha256Hex(bytes) !== normalized.sha256) return { ok: false, error: 'digest-mismatch' };
      const parsed = JSON.parse(utf8Decode(bytes));
      const validation = validateConfig(parsed);
      if (!validation.ok || !validation.config) return { ok: false, error: 'invalid-config', issues: validation.errors };
      return { ok: true, config: validation.config, warningList: validation.warnings };
    } catch {
      return { ok: false, error: 'decode-failed' };
    }
  }

  /**
   * @param {Record<string, any>} areas
   */
  decodeSyncAreas(areas) {
    const manifestRaw = areas[STORAGE_KEYS.SYNC_MANIFEST];
    if (manifestRaw !== undefined) {
      const manifest = normalizeManifest(manifestRaw);
      if (!manifest) {
        if (areas[STORAGE_KEYS.CONFIG] !== undefined) return { status: 'legacy', raw: areas[STORAGE_KEYS.CONFIG] };
        return { status: 'corrupt', error: 'invalid-manifest' };
      }
      const latest = this.decodeSyncGeneration(areas, manifest);
      if (latest.ok && latest.config) {
        return { status: 'ok', config: latest.config, manifest, warnings: latest.warningList ?? [] };
      }
      const previousRef = normalizeGenerationRef(manifest.previous);
      if (previousRef) {
        const previous = this.decodeSyncGeneration(areas, previousRef);
        if (previous.ok && previous.config) {
          return {
            status: 'fallback_previous',
            config: previous.config,
            manifest,
            warnings: previous.warningList ?? [],
            error: latest.error
          };
        }
      }
      if (areas[STORAGE_KEYS.CONFIG] !== undefined) {
        return { status: 'legacy', raw: areas[STORAGE_KEYS.CONFIG], incomplete: true };
      }
      return { status: 'corrupt', error: latest.error ?? 'corrupt-generation', manifest };
    }
    if (areas[STORAGE_KEYS.CONFIG] !== undefined) return { status: 'legacy', raw: areas[STORAGE_KEYS.CONFIG] };
    return { status: 'empty' };
  }

  async readSyncConfig() {
    if (!this.syncAvailable) return { status: 'empty' };
    const areas = await this.readAreaStrict('sync');
    return this.decodeSyncAreas(areas);
  }

  /**
   * Write a complete new generation, committing via the manifest last.
   * Previous valid generation chunks are retained as a fallback.
   * @param {any} config
   * @param {{ txId?: string }} [options]
   */
  async writeSyncConfig(config, options = {}) {
    if (!this.syncAvailable) {
      throw new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.');
    }
    const json = stableStringify(config, 0);
    const bytes = utf8Encode(json);
    const encoded = bytesToBase64(bytes);
    const chunks = [];
    for (let offset = 0; offset < encoded.length; offset += SYNC_LIMITS.chunkChars) {
      chunks.push(encoded.slice(offset, offset + SYNC_LIMITS.chunkChars));
    }
    const generation = `${this.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const digest = sha256Hex(bytes);
    let areas = await this.readAreaStrict('sync');
    const existingManifest = normalizeManifest(areas[STORAGE_KEYS.SYNC_MANIFEST]);

    // Resolve the currently valid generation to retain as fallback and remove
    // orphan chunks left by interrupted writes.
    let fallbackRef = null;
    if (existingManifest) {
      const latestOk = this.decodeSyncGeneration(areas, existingManifest).ok;
      if (latestOk) {
        fallbackRef = normalizeGenerationRef(existingManifest);
      } else {
        fallbackRef = normalizeGenerationRef(existingManifest.previous);
      }
    }
    const keepGenerations = new Set(fallbackRef ? [fallbackRef.generation] : []);
    const staleKeys = Object.keys(areas).filter((key) => {
      if (!key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)) return false;
      return ![...keepGenerations].some((gen) => key.startsWith(`${STORAGE_KEYS.SYNC_CHUNK_PREFIX}${gen}.`));
    });
    if (staleKeys.length) {
      try {
        await this.removeKeys('sync', staleKeys);
        for (const key of staleKeys) delete areas[key];
      } catch {
        // Best effort cleanup before preflight; quota check below sees remaining bytes.
      }
    }

    const manifest = {
      schema: 1,
      encoding: 'base64-utf8-json',
      generation,
      chunks: chunks.length,
      bytes: bytes.length,
      sha256: digest,
      updatedAt: this.now(),
      previous: fallbackRef
    };
    if (options.txId) manifest.txId = options.txId;
    /** @type {Record<string, any>} */
    const chunkItems = {};
    /** @type {Record<string, any>} */
    const newItems = {};
    for (let index = 0; index < chunks.length; index += 1) {
      const key = syncChunkKey(generation, index);
      chunkItems[key] = chunks[index];
      newItems[key] = chunks[index];
    }
    newItems[STORAGE_KEYS.SYNC_MANIFEST] = manifest;

    const itemSizes = Object.entries(newItems).map(([key, value]) => ({ key, bytes: syncItemBytes(key, value) }));
    const tooLarge = itemSizes.find((item) => item.bytes > SYNC_LIMITS.bytesPerItem);
    if (tooLarge) {
      throw new StorageError('storage.sync_capacity', 'Configuration item exceeds the browser sync per-item quota.', {
        details: {
          item: tooLarge.key,
          requiredBytes: tooLarge.bytes,
          availableBytes: SYNC_LIMITS.bytesPerItem,
          reason: 'item'
        }
      });
    }

    // Peak usage includes the previous retained generation and all new chunks.
    const existingOtherBytes = Object.entries(areas).reduce((sum, [key, value]) => {
      if (key === STORAGE_KEYS.SYNC_MANIFEST) return sum;
      return sum + syncItemBytes(key, value);
    }, 0);
    const newBytes = itemSizes.reduce((sum, item) => sum + item.bytes, 0);
    const requiredBytes = existingOtherBytes + newBytes;
    const existingOtherCount = Object.keys(areas).filter((key) => key !== STORAGE_KEYS.SYNC_MANIFEST).length;
    const requiredItems = existingOtherCount + itemSizes.length;
    if (requiredBytes > SYNC_LIMITS.bytes || requiredItems > SYNC_LIMITS.items) {
      throw new StorageError('storage.sync_capacity', 'Browser sync storage capacity is insufficient for this configuration.', {
        details: {
          requiredBytes,
          availableBytes: SYNC_LIMITS.bytes,
          requiredItems,
          availableItems: SYNC_LIMITS.items,
          reason: requiredBytes > SYNC_LIMITS.bytes ? 'bytes' : 'items'
        }
      });
    }

    let wroteChunks = false;
    try {
      if (Object.keys(chunkItems).length) {
        await this.writeItems('sync', chunkItems);
        wroteChunks = true;
      }
      await this.writeItems('sync', { [STORAGE_KEYS.SYNC_MANIFEST]: manifest });
    } catch (error) {
      if (wroteChunks) {
        await this.removeKeys('sync', Object.keys(chunkItems)).catch(() => {});
      }
      throw normalizeError(error);
    }

    // Cleanup keys outside the new generation and its retained previous generation.
    const keepKeys = new Set(Object.keys(newItems));
    if (fallbackRef) {
      for (let index = 0; index < fallbackRef.chunks; index += 1) keepKeys.add(syncChunkKey(fallbackRef.generation, index));
    }
    const cleanupKeys = Object.keys(areas).filter((key) => {
      if (key === STORAGE_KEYS.CONFIG) return true;
      if (key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)) return !keepKeys.has(key);
      return false;
    });
    if (cleanupKeys.length) {
      try {
        await this.removeKeys('sync', cleanupKeys);
      } catch {
        // The new generation is fully committed; leftover old chunks are
        // cleaned on the next write or init and do not invalidate it.
      }
    }
    return manifest;
  }

  /** Remove all sync configuration records after a committed replacement. */
  async deleteSyncConfig() {
    if (!this.syncAvailable) return;
    const areas = await this.readAreaStrict('sync');
    const keys = Object.keys(areas).filter(
      (key) => key === STORAGE_KEYS.CONFIG || key === STORAGE_KEYS.SYNC_MANIFEST || key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)
    );
    if (keys.length) await this.removeKeys('sync', keys);
  }

  // ---------- Transaction journal ----------

  /**
   * Capture only the transaction-owned local records and, when required, all
   * synchronized configuration records for rollback/recovery.
   * @param {boolean} includeSync
   * @param {string[]} ownedLocal
   */
  async captureSnapshot(includeSync, ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL, STORAGE_KEYS.META]) {
    const localAll = await this.readAreaStrict('local');
    /** @type {Record<string, any>} */
    const local = {};
    for (const key of ownedLocal) {
      if (key in localAll && OWNED_LOCAL_KEYS.has(key)) local[key] = deepClone(localAll[key]);
    }
    /** @type {Record<string, any>} */
    const sync = {};
    if (includeSync) {
      if (!this.syncAvailable) {
        throw new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.');
      }
      const syncAll = await this.readAreaStrict('sync');
      for (const [key, value] of Object.entries(syncAll)) {
        if (isSyncConfigKey(key)) sync[key] = deepClone(value);
      }
    }
    return { local, sync, includeSync: Boolean(includeSync) };
  }

  /**
   * Infer ownership for journals produced by the previous release candidate
   * (version 1, full-area snapshot). New journals use explicit metadata.
   * @param {any} journal
   */
  legacyJournalPlan(journal) {
    const snapshot = journal.snapshot;
    const op = journal.operation;
    let ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.META];
    let syncTouched = false;
    if (op === 'replace-config') {
      ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL];
      syncTouched =
        Object.keys(snapshot.sync ?? {}).length > 0 ||
        snapshot.local?.[STORAGE_KEYS.META]?.backend === 'sync' ||
        snapshot.local?.[STORAGE_KEYS.CONFIG]?.privacy?.sync === true;
    } else if (op === 'reset-config') {
      ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL, STORAGE_KEYS.META];
      syncTouched = Object.keys(snapshot.sync ?? {}).length > 0 || snapshot.local?.[STORAGE_KEYS.META]?.backend === 'sync';
    } else if (op === 'switch-backend') {
      ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.META];
      syncTouched = snapshot.includeSync === true || Object.keys(snapshot.sync ?? {}).length > 0;
    } else {
      ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL, STORAGE_KEYS.META];
      syncTouched = snapshot.includeSync === true || Object.keys(snapshot.sync ?? {}).length > 0;
    }
    return {
      legacy: true,
      ownedLocal,
      syncTouched,
      syncMode: syncTouched ? 'write' : 'none'
    };
  }

  /**
   * Validate and normalize a prepared journal without modifying storage.
   * @param {any} journal
   */
  inspectJournal(journal) {
    if (!isPlainObject(journal)) return { valid: false, reason: 'not-object' };
    if (journal.state === 'committed') return { valid: true, committed: true };
    if (!isPlainObject(journal.snapshot) || !isPlainObject(journal.snapshot.local) || !isPlainObject(journal.snapshot.sync)) {
      return { valid: false, reason: 'invalid-snapshot' };
    }
    const version = Number.isInteger(journal.version) ? journal.version : 1;
    if (version < 1 || version > 2) return { valid: false, reason: 'unsupported-version' };
    if (journal.state !== 'prepared' && journal.state !== 'recovering') {
      return { valid: false, reason: 'invalid-state' };
    }
    if (version >= 2) {
      if (
        !isPlainObject(journal.owned) ||
        !Array.isArray(journal.owned.local) ||
        typeof journal.owned.sync !== 'boolean' ||
        journal.owned.local.some((/** @type {any} */ key) => typeof key !== 'string' || !OWNED_LOCAL_KEYS.has(key)) ||
        Object.keys(journal.snapshot.local).some((key) => !journal.owned.local.includes(key)) ||
        Object.keys(journal.snapshot.sync).some((key) => !isSyncConfigKey(key))
      ) {
        return { valid: false, reason: 'invalid-ownership' };
      }
      if (journal.syncMode !== undefined && !['none', 'write', 'delete'].includes(journal.syncMode)) {
        return { valid: false, reason: 'invalid-sync-mode' };
      }
      return {
        valid: true,
        committed: false,
        version,
        ownedLocal: [...new Set(journal.owned.local)],
        syncTouched: journal.owned.sync,
        syncMode: journal.syncMode ?? (journal.owned.sync ? 'write' : 'none'),
        legacy: false
      };
    }
    const legacy = this.legacyJournalPlan(journal);
    if (
      legacy.ownedLocal.some((key) => !OWNED_LOCAL_KEYS.has(key)) ||
      Object.keys(journal.snapshot.sync).some((key) => !key.startsWith('v2.'))
    ) {
      return { valid: false, reason: 'invalid-legacy-snapshot' };
    }
    return { valid: true, committed: false, version: 1, ...legacy };
  }

  /** @param {Record<string, any>} syncSnapshot */
  validateSyncSnapshot(syncSnapshot) {
    if (syncSnapshot[STORAGE_KEYS.SYNC_MANIFEST] !== undefined) {
      const decoded = this.decodeSyncAreas(syncSnapshot);
      if (decoded.status !== 'ok' && decoded.status !== 'fallback_previous') {
        throw new StorageError('storage.recovery_failed', 'Synchronized recovery data is incomplete or invalid.', {
          details: { reason: 'incomplete-sync-snapshot', decodeError: decoded.error ?? decoded.status }
        });
      }
      return;
    }
    if (syncSnapshot[STORAGE_KEYS.CONFIG] !== undefined) {
      const validation = validateConfig(syncSnapshot[STORAGE_KEYS.CONFIG]);
      if (!validation.ok) {
        throw new StorageError('storage.recovery_failed', 'Synchronized recovery data is invalid.', {
          details: { reason: 'invalid-sync-snapshot-config' }
        });
      }
    }
  }

  /**
   * Restore owned local keys to the snapshot state without touching unrelated
   * local records. Writes precede removals so interruption is retry-safe.
   * @param {string[]} ownedLocal
   * @param {Record<string, any>} expectedLocal
   */
  async restoreLocalOwned(ownedLocal, expectedLocal) {
    const current = await this.readAreaStrict('local');
    /** @type {Record<string, any>} */
    const items = {};
    for (const key of ownedLocal) {
      if (key in expectedLocal) items[key] = deepClone(expectedLocal[key]);
    }
    if (Object.keys(items).length) await this.writeItems('local', items);
    const toRemove = ownedLocal.filter((key) => key in current && !(key in expectedLocal));
    if (toRemove.length) await this.removeKeys('local', toRemove);
  }

  /**
   * Restore synchronized configuration records exactly to the snapshot state.
   * Owned sync keys are the committed/legacy config keys only; legacy v1 keys
   * and unrelated records are untouched.
   * @param {Record<string, any>} expectedSync
   */
  async restoreSyncOwned(expectedSync) {
    const current = await this.readAreaStrict('sync');
    const currentKeys = Object.keys(current).filter(isSyncConfigKey);
    const toRemove = currentKeys.filter((key) => !(key in expectedSync));
    if (toRemove.length) await this.removeKeys('sync', toRemove);
    /** @type {Record<string, any>} */
    const items = {};
    const ordered = [
      ...Object.keys(expectedSync).filter((key) => key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)),
      ...Object.keys(expectedSync).filter((key) => key === STORAGE_KEYS.CONFIG),
      ...Object.keys(expectedSync).filter((key) => key === STORAGE_KEYS.SYNC_MANIFEST)
    ];
    for (const key of ordered) {
      if (!deepEqual(current[key], expectedSync[key])) items[key] = deepClone(expectedSync[key]);
    }
    if (Object.keys(items).length) await this.writeItems('sync', items);
  }

  /**
   * @param {{ local: Record<string, any>, sync: Record<string, any> }} snapshot
   * @param {{ ownedLocal: string[], syncTouched: boolean }} plan
   */
  async restoreSnapshot(snapshot, plan) {
    const expectedLocal = {};
    for (const key of plan.ownedLocal) {
      if (key in snapshot.local) expectedLocal[key] = snapshot.local[key];
    }
    if (plan.syncTouched) {
      this.validateSyncSnapshot(snapshot.sync);
      await this.restoreSyncOwned(snapshot.sync);
    }
    await this.restoreLocalOwned(plan.ownedLocal, expectedLocal);
  }

  /**
   * Detect whether sync contains a newer generation not owned by this journal.
   * Snapshots without a manifest (empty/legacy) and journals that already
   * recorded the generation id are unambiguous.
   * @param {any} journal
   * @param {{ legacy?: boolean, syncTouched: boolean }} plan
   * @param {Record<string, any>} expectedSync
   * @param {Record<string, any>} currentSync
   */
  detectSyncConflict(journal, plan, expectedSync, currentSync) {
    if (!plan.syncTouched || plan.legacy) return false;
    const currentManifestRaw = currentSync[STORAGE_KEYS.SYNC_MANIFEST];
    if (currentManifestRaw === undefined) return false;
    const currentManifest = normalizeManifest(currentManifestRaw);
    const expectedManifestRaw = expectedSync[STORAGE_KEYS.SYNC_MANIFEST];
    const expectedManifest = normalizeManifest(expectedManifestRaw);
    if (currentManifest && currentManifest.txId === journal.id) return false;
    if (deepEqual(currentManifestRaw, expectedManifestRaw)) return false;
    if (journal.state === 'recovering') {
      const started = Number(journal.recoveryStartedAt) || 0;
      if (currentManifest && Number.isFinite(currentManifest.updatedAt) && currentManifest.updatedAt > started) return true;
      return false;
    }
    if (expectedManifest === null && currentManifest) return true;
    return true;
  }

  /**
   * Recover an interrupted multi-key transaction. Never deletes the journal
   * until all required areas are restored (or an invalid/conflicting journal
   * has been preserved in the recovery-copy key).
   * @param {{ allowSyncProbe?: boolean }} [options]
   */
  async recoverPendingTransactionLocked(options = {}) {
    const journal = await this.readKeyStrict('local', STORAGE_KEYS.TX);
    if (journal === undefined) return false;
    if (!isPlainObject(journal)) {
      await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_TX, journal);
      await this.removeKeys('local', STORAGE_KEYS.TX);
      this.warnings.push({ code: 'storage.tx_invalid' });
      return false;
    }
    const inspected = this.inspectJournal(journal);
    if (!inspected.valid) {
      await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_TX, journal);
      await this.removeKeys('local', STORAGE_KEYS.TX);
      this.warnings.push({ code: 'storage.tx_invalid' });
      return false;
    }
    if (inspected.committed) {
      try {
        await this.removeKeys('local', STORAGE_KEYS.TX);
      } catch (error) {
        throw new StorageError('storage.recovery_failed', 'Could not clear a committed storage transaction journal.', {
          cause: error,
          details: { operation: journal.operation ?? 'unknown', reason: 'journal-clear-failed' }
        });
      }
      return false;
    }
    const plan = /** @type {{ ownedLocal: string[], syncTouched: boolean, syncMode: string, legacy: boolean }} */ (inspected);
    if (plan.syncTouched && !this.syncAvailable) {
      if (this.syncUnsupported) {
        throw new StorageError(
          'storage.recovery_failed',
          'Recovery requires synchronized storage that is unavailable in this environment.',
          {
            details: { operation: journal.operation ?? 'unknown', reason: 'sync-unsupported' }
          }
        );
      }
      if (options.allowSyncProbe) {
        const status = await this.probeSyncStatus();
        this.syncAvailable = status.available;
        this.syncUnsupported = status.unsupported;
        if (status.available) this.fallback = false;
      }
      if (!this.syncAvailable) {
        throw new StorageError('storage.recovery_pending', 'Browser sync storage is temporarily unavailable; recovery will retry.', {
          details: { operation: journal.operation ?? 'unknown', requiredAreas: ['local', 'sync'] }
        });
      }
    }
    try {
      if (plan.syncTouched) this.validateSyncSnapshot(journal.snapshot.sync);
      const currentSync = plan.syncTouched ? await this.readAreaStrict('sync') : {};
      const conflict = this.detectSyncConflict(journal, plan, journal.snapshot.sync, currentSync);
      if (conflict) {
        await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_TX, journal);
        const expectedLocal = {};
        for (const key of plan.ownedLocal) {
          if (key in journal.snapshot.local) expectedLocal[key] = journal.snapshot.local[key];
        }
        await this.restoreLocalOwned(plan.ownedLocal, expectedLocal);
        await this.removeKeys('local', STORAGE_KEYS.TX);
        this.warnings.push({ code: 'storage.recovery_conflict' });
        return false;
      }
      // Mark recovery as in progress before mutating any area. This keeps
      // retries idempotent if interrupted during restoration.
      const recovering = { ...journal, state: 'recovering', recoveryStartedAt: this.now() };
      await this.writeItems('local', { [STORAGE_KEYS.TX]: recovering });
      await this.restoreSnapshot(journal.snapshot, plan);
      await this.removeKeys('local', STORAGE_KEYS.TX);
      this.warnings.push({ code: 'storage.recovered_transaction' });
      return true;
    } catch (error) {
      if (error instanceof StorageError && error.code === 'storage.recovery_failed') throw error;
      if (error instanceof StorageError && error.code === 'storage.sync_unavailable') {
        this.syncAvailable = false;
        throw new StorageError('storage.recovery_pending', 'Browser sync storage is temporarily unavailable; recovery will retry.', {
          cause: error,
          details: { operation: journal.operation ?? 'unknown', requiredAreas: ['local', 'sync'] }
        });
      }
      throw new StorageError('storage.recovery_failed', 'Could not recover an interrupted storage transaction.', {
        cause: error,
        details: { operation: journal.operation ?? 'unknown' }
      });
    }
  }

  /**
   * Compatibility entry point used by initialization.
   */
  async recoverPendingTransaction() {
    return this.recoverPendingTransactionLocked();
  }

  /**
   * Ensure a journal from a crashed context is resolved before any mutation.
   * Retries sync probing if the pending journal requires sync and it was
   * temporarily unavailable.
   */
  async ensureRecoveryResolvedLocked() {
    const journal = await this.readKeyStrict('local', STORAGE_KEYS.TX);
    if (journal === undefined) return;
    const inspected = this.inspectJournal(journal);
    const needsSync = inspected.valid && !inspected.committed && inspected.syncTouched === true;
    if (needsSync && !this.syncAvailable && !this.syncUnsupported) {
      const status = await this.probeSyncStatus();
      this.syncAvailable = status.available;
      this.syncUnsupported = status.unsupported;
      if (status.available) this.fallback = false;
    }
    await this.recoverPendingTransactionLocked();
  }

  /**
   * Execute an operation with a persistent rollback journal.
   * @template T
   * @param {string} operation
   * @param {(context: { id: string }) => Promise<T>} fn
   * @param {{ ownedLocal?: string[], syncTouched?: boolean, syncMode?: 'none' | 'write' | 'delete' }} [options]
   * @returns {Promise<T>}
   */
  async runTransaction(operation, fn, options = {}) {
    const ownedLocal = [...new Set(options.ownedLocal ?? [STORAGE_KEYS.CONFIG, STORAGE_KEYS.LOCAL, STORAGE_KEYS.META])];
    if (ownedLocal.some((key) => !OWNED_LOCAL_KEYS.has(key))) {
      throw new StorageError('storage.invalid', 'Invalid transaction ownership.');
    }
    const syncTouched = options.syncTouched === true;
    const syncMode = options.syncMode ?? (syncTouched ? 'write' : 'none');
    if ((await this.readKeyStrict('local', STORAGE_KEYS.TX)) !== undefined) {
      throw new StorageError('storage.recovery_pending', 'An unresolved storage transaction must be recovered first.');
    }
    const snapshot = await this.captureSnapshot(syncTouched, ownedLocal);
    const id = `${this.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const baseJournal = {
      version: 2,
      state: 'prepared',
      operation,
      id,
      createdAt: this.now(),
      owned: { local: ownedLocal, sync: syncTouched },
      syncMode,
      snapshot
    };
    try {
      await this.writeItems('local', { [STORAGE_KEYS.TX]: baseJournal });
    } catch (error) {
      throw new StorageError('storage.transaction_journal_failed', 'Could not prepare storage transaction.', {
        cause: error
      });
    }
    let committed = false;
    try {
      const result = await fn({ id });
      await this.writeItems('local', {
        [STORAGE_KEYS.TX]: { ...baseJournal, state: 'committed', committedAt: this.now() }
      });
      committed = true;
      try {
        await this.removeKeys('local', STORAGE_KEYS.TX);
      } catch {
        // Committed marker remains for the next initialization to clear.
      }
      return result;
    } catch (error) {
      if (committed) throw error;
      const original = normalizeError(error);
      try {
        await this.restoreSnapshot(snapshot, { ownedLocal, syncTouched });
        await this.removeKeys('local', STORAGE_KEYS.TX).catch(() => {});
      } catch (rollbackError) {
        const rollbackNormalized = normalizeError(rollbackError, 'storage.rollback_failed');
        throw new StorageError(
          'storage.rollback_failed',
          'Storage transaction failed and rollback could not be completed; recovery will retry on restart.',
          {
            cause: error,
            details: {
              originalCode: original.code,
              rollbackCode: rollbackNormalized.code,
              operation
            }
          }
        );
      }
      throw original;
    }
  }

  // ---------- Initialization ----------

  init() {
    if (this.initialized) return Promise.resolve(this.initResult ?? this.buildInitResult());
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.withLock(() => this.initLocked()).catch((error) => {
      this.initPromise = null;
      throw error;
    });
    return this.initPromise;
  }

  buildInitResult() {
    return {
      config: this.getConfig(),
      localData: this.getLocalData(),
      status: this.getStatus(),
      migrated: this.migrated,
      warnings: this.warnings,
      recovery: this.recovery
    };
  }

  async initLocked() {
    if (this.initialized) return this.buildInitResult();
    const syncStatus = await this.probeSyncStatus();
    this.syncAvailable = syncStatus.available;
    this.syncUnsupported = syncStatus.unsupported;
    await this.recoverPendingTransactionLocked();
    this.meta = await this.readKeyStrict('local', STORAGE_KEYS.META);
    const localRaw = await this.readKeyStrict('local', STORAGE_KEYS.CONFIG);
    const syncState = await this.readSyncConfig();
    const metaBackend = this.meta?.backend === 'sync' ? 'sync' : this.meta?.backend === 'local' ? 'local' : null;
    let selectedBackend = /** @type {'local' | 'sync'} */ (metaBackend === 'sync' ? 'sync' : 'local');
    let syncRaw = undefined;
    let syncConfig = null;
    if (syncState.status === 'ok' || syncState.status === 'fallback_previous') {
      syncConfig = syncState.config;
      syncRaw = syncState.config;
    } else if (syncState.status === 'legacy') {
      syncRaw = syncState.raw;
    }

    if (selectedBackend === 'sync' && !this.syncAvailable) {
      this.fallback = true;
      selectedBackend = 'local';
      this.warnings.push({ code: 'storage.sync_fallback' });
    }

    if (syncState.status === 'fallback_previous') {
      this.warnings.push({ code: 'storage.sync_incomplete' });
    }

    let selectedRaw = selectedBackend === 'sync' ? syncRaw : localRaw;
    if (selectedRaw === undefined) {
      if (selectedBackend === 'sync' && localRaw !== undefined) {
        selectedBackend = 'local';
        selectedRaw = localRaw;
      } else if (selectedBackend === 'local' && localRaw === undefined && metaBackend === null && syncRaw !== undefined) {
        selectedBackend = 'sync';
        selectedRaw = syncRaw;
      }
    }

    if (selectedRaw !== undefined) {
      const validation =
        syncConfig && selectedBackend === 'sync' ? { ok: true, config: syncConfig, warnings: [] } : validateConfig(selectedRaw);
      if (validation.ok && validation.config) {
        this.backend = selectedBackend;
        this.config = validation.config;
        this.config.privacy.sync = this.backend === 'sync';
        this.warnings.push(...(validation.warnings ?? []));
        if (this.backend === 'sync' && syncState.status === 'legacy') {
          // Migrate old single-document sync storage into chunked generations.
          try {
            await this.writeSyncConfig(this.config);
            if (!this.meta || this.meta.backend !== 'sync') {
              this.meta = { schemaVersion: SCHEMA_VERSION, backend: 'sync', updatedAt: this.now() };
              await this.writeItems('local', { [STORAGE_KEYS.META]: this.meta });
            }
          } catch (error) {
            this.warnings.push({ code: 'storage.sync_migration_failed', message: String(error?.message ?? error) });
          }
        }
      } else {
        await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_CONFIG, selectedRaw);
        this.backend = 'local';
        this.config = deepClone(DEFAULT_CONFIG);
        this.recovery = { code: 'storage.corrupt_config', issues: /** @type {any} */ (validation).errors };
      }
    } else {
      const { syncLegacy, localLegacy } = await this.readLegacy();
      const hasSyncLegacy = Object.keys(syncLegacy).length > 0;
      const hasLocalLegacy = Object.keys(localLegacy).length > 0;
      if (hasSyncLegacy || hasLocalLegacy) {
        const combined = { ...localLegacy, ...syncLegacy };
        for (const key of this.legacyKeys) {
          if (syncLegacy[key] !== undefined) combined[key] = syncLegacy[key];
          else if (localLegacy[key] !== undefined) combined[key] = localLegacy[key];
        }
        const migration = /** @type {any} */ (migrateLegacy(combined));
        if (migration.ok && migration.config) {
          this.config = migration.config;
          this.migrated = true;
          this.warnings.push(...migration.warnings);
          const preferSync = hasSyncLegacy && this.syncAvailable;
          let target = /** @type {'local' | 'sync'} */ (preferSync ? 'sync' : 'local');
          this.config.privacy.sync = target === 'sync';
          try {
            if (target === 'sync') await this.writeSyncConfig(this.config);
            else await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: this.config });
          } catch (error) {
            if (target === 'sync') {
              target = 'local';
              this.config.privacy.sync = false;
              this.warnings.push({ code: 'storage.migration_sync_failed', message: String(error?.message ?? error) });
              try {
                await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: this.config });
              } catch (localError) {
                this.warnings.push({ code: 'storage.migration_write_failed', message: String(localError?.message ?? localError) });
              }
            } else {
              this.warnings.push({ code: 'storage.migration_write_failed', message: String(error?.message ?? error) });
            }
          }
          this.backend = target;
          try {
            this.meta = {
              schemaVersion: SCHEMA_VERSION,
              backend: this.backend,
              migratedAt: this.now(),
              migratedFromLegacy: true
            };
            await this.writeItems('local', { [STORAGE_KEYS.META]: this.meta });
          } catch {
            // Meta is advisory; config remains discoverable in chosen backend.
          }
        } else {
          await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_CONFIG, { legacy: combined });
          this.config = deepClone(DEFAULT_CONFIG);
          this.backend = 'local';
          this.recovery = { code: 'storage.migration_failed', issues: migration.errors ?? [] };
        }
      } else {
        this.config = deepClone(DEFAULT_CONFIG);
        this.backend = 'local';
        if (this.meta?.backend === 'sync' && this.syncAvailable) {
          // External deletion of sync data: remain safe locally with defaults.
          try {
            this.meta = { schemaVersion: SCHEMA_VERSION, backend: 'local', updatedAt: this.now() };
            await this.writeItems('local', { [STORAGE_KEYS.META]: this.meta });
          } catch {
            // ignore advisory meta failure
          }
        }
      }
    }

    if (!this.config) this.config = deepClone(DEFAULT_CONFIG);
    this.config.privacy.sync = this.backend === 'sync';
    if (!this.localData) {
      const rawLocal = await this.readKeyStrict('local', STORAGE_KEYS.LOCAL);
      if (rawLocal !== undefined) {
        const localValidation = validateLocalData(rawLocal);
        if (localValidation.ok && localValidation.data) {
          this.localData = localValidation.data;
        } else {
          await this.preserveCorrupt(STORAGE_KEYS.CORRUPT_LOCAL, rawLocal);
          this.localData = deepClone(DEFAULT_LOCAL_DATA);
          this.recovery = this.recovery ?? { code: 'storage.corrupt_local', issues: localValidation.errors };
        }
      } else {
        this.localData = deepClone(DEFAULT_LOCAL_DATA);
      }
    }

    if (!this.unsubscribeRaw) {
      this.unsubscribeRaw = this.raw.storage.onChanged((changes, area) => {
        this.onRawChange(changes, area).catch(() => {});
      });
    }
    this.initialized = true;
    this.initResult = this.buildInitResult();
    this.initPromise = null;
    return this.initResult;
  }

  /**
   * @param {string} key
   * @param {any} value
   */
  async preserveCorrupt(key, value) {
    try {
      const existing = await this.readKey('local', key);
      const records = Array.isArray(existing) ? existing.slice(-2) : existing ? [existing] : [];
      records.push({ at: this.now(), value });
      await this.writeItems('local', { [key]: records });
    } catch {
      // Preserving recovery data is best-effort; never block startup.
    }
  }

  /**
   * Schedule an authoritative reconciliation from storage. Running this under
   * the cross-context lock prevents stale storage events from overwriting a
   * committed or rolled-back transaction.
   */
  scheduleReconcile() {
    if (this.destroyed) return;
    this.reconcileAgain = true;
    if (this.reconcileScheduled) return;
    this.reconcileScheduled = true;
    const run = async () => {
      try {
        while (this.reconcileAgain && !this.destroyed) {
          this.reconcileAgain = false;
          await this.withLock(() => this.reconcileFromStorageLocked()).catch(() => {});
        }
      } finally {
        this.reconcileScheduled = false;
      }
    };
    queueMicrotask(() => {
      run().catch(() => {});
    });
  }

  /**
   * @param {Record<string, any>} changes
   * @param {string} area
   */
  async onRawChange(changes, area) {
    if (!this.initialized || this.destroyed) return;
    const keys = Object.keys(changes ?? {});
    if (!keys.length) return;
    const relevantLocal =
      area === 'local' && keys.some((key) => key === STORAGE_KEYS.CONFIG || key === STORAGE_KEYS.LOCAL || key === STORAGE_KEYS.META);
    const relevantSync =
      area === 'sync' &&
      keys.some(
        (key) => key === STORAGE_KEYS.CONFIG || key === STORAGE_KEYS.SYNC_MANIFEST || key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)
      );
    if (!relevantLocal && !relevantSync) return;
    this.scheduleReconcile();
  }

  async reconcileFromStorageLocked() {
    if (!this.initialized || this.destroyed) return;
    try {
      const pending = await this.readKeyStrict('local', STORAGE_KEYS.TX);
      if (pending !== undefined) {
        await this.recoverPendingTransactionLocked({ allowSyncProbe: true });
        if (this.recovery) this.recovery = null;
      }
      const meta = await this.readKeyStrict('local', STORAGE_KEYS.META);
      const localRaw = await this.readKeyStrict('local', STORAGE_KEYS.CONFIG);
      if (meta?.backend === 'sync' && !this.syncAvailable) return;
      const syncState = this.syncAvailable ? await this.readSyncConfig() : { status: 'empty' };
      let syncRaw;
      if (syncState.status === 'ok' || syncState.status === 'fallback_previous') syncRaw = syncState.config;
      else if (syncState.status === 'legacy') syncRaw = syncState.raw;

      const metaBackend = meta?.backend === 'sync' ? 'sync' : meta?.backend === 'local' ? 'local' : null;
      /** @type {'local' | 'sync'} */
      let backend = metaBackend === 'sync' && this.syncAvailable ? 'sync' : 'local';
      let raw = backend === 'sync' ? syncRaw : localRaw;
      if (raw === undefined) {
        if (backend === 'sync' && localRaw !== undefined) {
          backend = 'local';
          raw = localRaw;
        } else if (backend === 'local' && syncRaw !== undefined && metaBackend === null) {
          backend = 'sync';
          raw = syncRaw;
        }
      }

      let changed = false;
      if (raw !== undefined) {
        const validation =
          backend === 'sync' && syncState.status !== 'legacy'
            ? { ok: true, config: syncRaw, warnings: syncState.warnings ?? [] }
            : validateConfig(raw);
        if (validation.ok && validation.config) {
          const next = deepClone(validation.config);
          next.privacy.sync = backend === 'sync';
          if (!deepEqual(next, this.config) || backend !== this.backend) {
            this.config = next;
            this.backend = backend;
            changed = true;
          }
          this.warnings.push(...(validation.warnings ?? []));
        } else {
          if (this.recovery?.code !== 'storage.corrupt_config') changed = true;
          this.recovery = { code: 'storage.corrupt_config', issues: 'errors' in validation ? validation.errors : [] };
        }
      } else if (this.backend === 'sync' || metaBackend === 'sync') {
        // The authoritative backend no longer has a configuration document.
        // Stay on validated defaults locally rather than retaining stale data.
        const next = deepClone(DEFAULT_CONFIG);
        next.privacy.sync = false;
        if (!deepEqual(next, this.config) || this.backend !== 'local') {
          this.config = next;
          this.backend = 'local';
          changed = true;
        }
      }
      if (this.config) this.config.privacy.sync = this.backend === 'sync';
      if (syncState.status === 'fallback_previous' && !this.warnings.some((warning) => warning.code === 'storage.sync_incomplete')) {
        this.warnings.push({ code: 'storage.sync_incomplete' });
      }
      this.meta = meta ?? null;

      const rawLocal = await this.readKeyStrict('local', STORAGE_KEYS.LOCAL);
      if (rawLocal !== undefined) {
        const localValidation = validateLocalData(rawLocal);
        if (localValidation.ok && localValidation.data && !deepEqual(localValidation.data, this.localData)) {
          this.localData = localValidation.data;
          changed = true;
        }
      } else if (!deepEqual(this.localData, DEFAULT_LOCAL_DATA)) {
        this.localData = deepClone(DEFAULT_LOCAL_DATA);
        changed = true;
      }
      if (changed) this.emit();
    } catch {
      // Temporary read failures or an unresolved recovery must never overwrite
      // in-memory authoritative state from a stale notification.
    }
  }

  getConfig() {
    return deepClone(this.config ?? DEFAULT_CONFIG);
  }

  getLocalData() {
    return deepClone(this.localData ?? DEFAULT_LOCAL_DATA);
  }

  getStatus() {
    return {
      backend: this.backend,
      syncAvailable: this.syncAvailable,
      fallback: this.fallback,
      migrated: this.migrated,
      recovery: this.recovery,
      warnings: this.warnings
    };
  }

  /**
   * @param {(state: { config: any, localData: any, status: any }) => void} listener
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const state = { config: this.getConfig(), localData: this.getLocalData(), status: this.getStatus() };
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // Isolate listener failures.
      }
    }
  }

  /**
   * Apply freshly loaded authoritative state to this instance.
   * @param {any} auth
   * @param {any} [configOverride]
   */
  applyAuthoritativeStateLocked(auth, configOverride) {
    this.backend = auth.backend;
    this.config = deepClone(configOverride ?? auth.config);
    if (this.config) this.config.privacy.sync = this.backend === 'sync';
    this.meta = auth.meta ?? null;
  }

  /**
   * Load persistent authoritative backend selection and configuration from
   * storage. Must be called inside the cross-context lock. Never relies on
   * cached backend state or delayed change notifications.
   * @returns {Promise<{ backend: 'local' | 'sync', config: any, meta: any, syncState: any }>}
   */
  async loadAuthoritativeStateLocked() {
    const meta = await this.readKeyStrict('local', STORAGE_KEYS.META);
    const localRaw = await this.readKeyStrict('local', STORAGE_KEYS.CONFIG);
    const metaBackend = meta?.backend === 'sync' ? 'sync' : meta?.backend === 'local' ? 'local' : null;
    const localValidation = localRaw !== undefined ? validateConfig(localRaw) : null;
    let syncState = { status: 'empty' };
    if (this.syncAvailable) {
      syncState = await this.readSyncConfig();
    } else if (metaBackend === 'sync' && !this.syncUnsupported) {
      throw new StorageError('storage.sync_unavailable', 'Browser sync storage is temporarily unavailable.');
    }
    let syncConfig = null;
    let syncRaw;
    if (syncState.status === 'ok' || syncState.status === 'fallback_previous') syncConfig = syncState.config;
    else if (syncState.status === 'legacy') syncRaw = syncState.raw;

    const localResult = () => {
      if (localValidation?.ok && localValidation.config) {
        return { backend: /** @type {'local'} */ ('local'), config: localValidation.config, meta, syncState };
      }
      throw new StorageError('storage.unavailable', 'Saved local configuration could not be read.');
    };
    const syncResult = (/** @type {any} */ config) => ({ backend: /** @type {'sync'} */ ('sync'), config, meta, syncState });

    if (metaBackend === 'local') {
      if (localRaw !== undefined) return localResult();
      return { backend: /** @type {'local'} */ ('local'), config: deepClone(DEFAULT_CONFIG), meta, syncState };
    }
    if (metaBackend === 'sync') {
      if (!this.syncAvailable) {
        throw new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.');
      }
      if (syncConfig) return syncResult(syncConfig);
      if (syncState.status === 'legacy' && syncRaw !== undefined) {
        const validation = validateConfig(syncRaw);
        if (validation.ok && validation.config) return syncResult(validation.config);
        throw new StorageError('storage.unavailable', 'Synchronized configuration could not be read.');
      }
      if (syncState.status === 'corrupt') {
        throw new StorageError('storage.unavailable', 'Synchronized configuration could not be read.');
      }
      if (localRaw !== undefined) return localResult();
      return { backend: /** @type {'local'} */ ('local'), config: deepClone(DEFAULT_CONFIG), meta, syncState };
    }
    if (localRaw !== undefined) return localResult();
    if (this.syncAvailable) {
      if (syncConfig) return syncResult(syncConfig);
      if (syncState.status === 'legacy' && syncRaw !== undefined) {
        const validation = validateConfig(syncRaw);
        if (validation.ok && validation.config) return syncResult(validation.config);
        throw new StorageError('storage.unavailable', 'Synchronized configuration could not be read.');
      }
      if (syncState.status === 'corrupt') {
        throw new StorageError('storage.unavailable', 'Synchronized configuration could not be read.');
      }
    }
    return { backend: /** @type {'local'} */ ('local'), config: deepClone(DEFAULT_CONFIG), meta, syncState };
  }

  /**
   * Read the latest persisted config for a read-modify-write mutation.
   * Kept as a compatibility wrapper; callers must hold the lock.
   */
  async readAuthoritativeConfig() {
    const authoritative = await this.loadAuthoritativeStateLocked();
    this.applyAuthoritativeStateLocked(authoritative);
    return { backend: authoritative.backend, config: deepClone(authoritative.config) };
  }

  async readAuthoritativeLocalData() {
    const raw = await this.readKeyStrict('local', STORAGE_KEYS.LOCAL);
    if (raw !== undefined) {
      const validation = validateLocalData(raw);
      if (validation.ok && validation.data) return validation.data;
      throw new StorageError('storage.unavailable', 'Saved local data could not be read.');
    }
    return deepClone(DEFAULT_LOCAL_DATA);
  }

  /**
   * Write a configuration to its already-authoritative backend without
   * changing backend selection. Caller must hold the lock.
   * @param {any} validatedConfig
   * @param {'local' | 'sync'} backend
   * @param {{ txId?: string }} [options]
   */
  async writeConfigSameBackendLocked(validatedConfig, backend, options = {}) {
    if (backend === 'sync') {
      await this.writeSyncConfig(validatedConfig, options);
    } else {
      await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: validatedConfig });
    }
  }

  /**
   * Explicit backend switch with recoverable journal. Caller must hold the lock.
   * @param {any} authoritative
   * @param {'local' | 'sync'} target
   * @param {any} validatedConfig
   */
  async switchBackendLocked(authoritative, target, validatedConfig) {
    const previousBackend = authoritative.backend;
    if (target === 'sync' && !this.syncAvailable) {
      throw new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.');
    }
    const result = await this.runTransaction(
      'switch-backend',
      async ({ id }) => {
        if (target === 'sync') {
          await this.writeSyncConfig(validatedConfig, { txId: id });
        } else {
          await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: validatedConfig });
        }
        const nextMeta = {
          schemaVersion: SCHEMA_VERSION,
          backend: target,
          updatedAt: this.now()
        };
        await this.writeItems('local', { [STORAGE_KEYS.META]: nextMeta });
        if (previousBackend === 'local' && target === 'sync') {
          await this.removeKeys('local', STORAGE_KEYS.CONFIG);
        } else if (previousBackend === 'sync' && target === 'local') {
          await this.deleteSyncConfig();
        }
        return { meta: nextMeta };
      },
      { ownedLocal: [STORAGE_KEYS.CONFIG, STORAGE_KEYS.META], syncTouched: true, syncMode: target === 'sync' ? 'write' : 'delete' }
    );
    return result;
  }

  /**
   * Replace configuration on the ordinary mutation path. Backend selection and
   * privacy decisions are preserved from authoritative state so stale complete
   * documents cannot switch backends or revert newer privacy choices.
   * @param {any} config
   * @returns {Promise<any>}
   */
  saveConfig(config) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const validation = validateConfig(config);
      if (!validation.ok || !validation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: validation.errors });
      }
      const authoritative = await this.loadAuthoritativeStateLocked();
      this.applyAuthoritativeStateLocked(authoritative);
      const next = deepClone(validation.config);
      next.privacy = deepClone(authoritative.config.privacy);
      next.privacy.sync = authoritative.backend === 'sync';
      if (next.privacy.weather !== true && next.widgets?.weather) next.widgets.weather.enabled = false;
      const finalValidation = validateConfig(next);
      if (!finalValidation.ok || !finalValidation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: finalValidation.errors });
      }
      const saved = finalValidation.config;
      await this.writeConfigSameBackendLocked(saved, authoritative.backend);
      this.applyAuthoritativeStateLocked(authoritative, saved);
      this.emit();
      return deepClone(saved);
    });
  }

  /**
   * Atomic read-modify-write update from the latest authoritative state.
   * Independent fields from concurrent contexts are preserved in lock order.
   * Ordinary mutations never switch storage backends.
   * @param {(draft: any) => void | Promise<void>} mutator
   */
  updateConfig(mutator) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const authoritative = await this.loadAuthoritativeStateLocked();
      this.applyAuthoritativeStateLocked(authoritative);
      const draft = deepClone(authoritative.config);
      draft.privacy.sync = authoritative.backend === 'sync';
      await mutator(draft);
      draft.privacy.sync = authoritative.backend === 'sync';
      const validation = validateConfig(draft);
      if (!validation.ok || !validation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: validation.errors });
      }
      const saved = validation.config;
      await this.writeConfigSameBackendLocked(saved, authoritative.backend);
      this.applyAuthoritativeStateLocked(authoritative, saved);
      this.emit();
      return deepClone(saved);
    });
  }

  /**
   * @param {any} localData
   */
  saveLocalData(localData) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const validation = validateLocalData(localData);
      if (!validation.ok || !validation.data) {
        throw new StorageError('storage.invalid', 'Local data is invalid.', { issues: validation.errors });
      }
      try {
        await this.writeItems('local', { [STORAGE_KEYS.LOCAL]: validation.data });
      } catch (error) {
        throw normalizeError(error);
      }
      this.localData = validation.data;
      this.emit();
      return deepClone(validation.data);
    });
  }

  /**
   * Atomic read-modify-write local data update from the latest authoritative
   * state. Personal categories are serialized together per network storage write.
   * @param {(draft: any) => void | Promise<void>} mutator
   */
  updateLocalData(mutator) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const authoritative = await this.readAuthoritativeLocalData();
      const draft = deepClone(authoritative);
      await mutator(draft);
      const validation = validateLocalData(draft);
      if (!validation.ok || !validation.data) {
        throw new StorageError('storage.invalid', 'Local data is invalid.', { issues: validation.errors });
      }
      try {
        await this.writeItems('local', { [STORAGE_KEYS.LOCAL]: validation.data });
      } catch (error) {
        throw normalizeError(error);
      }
      this.localData = validation.data;
      this.emit();
      return deepClone(validation.data);
    });
  }

  /**
   * Sanitize imported network capabilities: an import cannot enable sync,
   * weather, geocoding, remote suggestions/favicons or optional permission
   * features that were previously disabled. Those require explicit user action.
   * @param {any} config
   * @param {any} previousConfig
   * @param {'local' | 'sync'} [authoritativeBackend]
   */
  sanitizeImportedConfig(config, previousConfig, authoritativeBackend) {
    const next = deepClone(config);
    const warnings = [];
    const preserveBackend = authoritativeBackend === 'sync';
    if (next.privacy.sync !== preserveBackend) {
      next.privacy.sync = preserveBackend;
      warnings.push({ code: 'import.sync_preserved' });
    }
    for (const key of ['weather', 'geocoding', 'remoteSuggestions', 'remoteFavicons', 'tabSearch', 'bookmarkSearch']) {
      if (next.privacy[key] === true && previousConfig?.privacy?.[key] !== true) {
        next.privacy[key] = false;
        warnings.push({ code: 'import.network_disabled', params: { feature: key } });
      }
    }
    if (next.privacy.weather !== true && next.widgets?.weather?.enabled === true) {
      next.widgets.weather.enabled = false;
      warnings.push({ code: 'import.network_disabled', params: { feature: 'weatherWidget' } });
    }
    if (next.privacy.tabSearch === false) {
      if (previousConfig?.privacy?.tabSearch !== true) next.privacy.tabSearch = false;
    }
    return { config: next, warnings };
  }

  /**
   * Transactionally replace config (and optionally local data) after full
   * validation. Backend selection is taken from authoritative storage inside
   * the lock and is always preserved.
   * @param {any} config
   * @param {{ localData?: any }} [options]
   */
  replaceConfig(config, options = {}) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const validation = validateConfig(config);
      if (!validation.ok || !validation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: validation.errors });
      }
      let localValidation = null;
      if (options.localData !== undefined) {
        localValidation = validateLocalData(options.localData);
        if (!localValidation.ok || !localValidation.data) {
          throw new StorageError('storage.invalid', 'Local data is invalid.', { issues: localValidation.errors });
        }
      }
      const authoritative = await this.loadAuthoritativeStateLocked();
      this.applyAuthoritativeStateLocked(authoritative);
      const sanitized = this.sanitizeImportedConfig(validation.config, authoritative.config, authoritative.backend);
      const finalValidation = validateConfig(sanitized.config);
      if (!finalValidation.ok || !finalValidation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: finalValidation.errors });
      }
      const nextConfig = finalValidation.config;
      const nextLocalData = localValidation?.data ?? null;
      const target = authoritative.backend;
      const ownedLocal = [STORAGE_KEYS.CONFIG];
      if (nextLocalData) ownedLocal.push(STORAGE_KEYS.LOCAL);
      const syncTouched = target === 'sync';
      await this.runTransaction(
        'replace-config',
        async ({ id }) => {
          if (target === 'sync') await this.writeSyncConfig(nextConfig, { txId: id });
          else await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: nextConfig });
          if (nextLocalData) await this.writeItems('local', { [STORAGE_KEYS.LOCAL]: nextLocalData });
        },
        { ownedLocal, syncTouched, syncMode: syncTouched ? 'write' : 'none' }
      );
      this.applyAuthoritativeStateLocked(authoritative, nextConfig);
      if (nextLocalData) this.localData = deepClone(nextLocalData);
      this.emit();
      return { config: deepClone(this.config), localData: this.getLocalData(), warnings: sanitized.warnings };
    });
  }

  /**
   * Reset configuration to defaults transactionally. Intentionally selects the
   * local backend and removes synchronized configuration.
   * @param {{ includeLocal?: boolean }} [options]
   */
  resetConfig(options = {}) {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const authoritative = await this.loadAuthoritativeStateLocked();
      const previousLocalData = await this.readAuthoritativeLocalData();
      this.applyAuthoritativeStateLocked(authoritative);
      this.localData = deepClone(previousLocalData);
      const defaults = deepClone(DEFAULT_CONFIG);
      const meta = { schemaVersion: SCHEMA_VERSION, backend: 'local', updatedAt: this.now() };
      const ownedLocal = [STORAGE_KEYS.CONFIG, STORAGE_KEYS.META];
      if (options.includeLocal) ownedLocal.push(STORAGE_KEYS.LOCAL);
      const syncTouched = this.syncAvailable === true;
      await this.runTransaction(
        'reset-config',
        async () => {
          await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: defaults });
          await this.writeItems('local', { [STORAGE_KEYS.META]: meta });
          if (this.syncAvailable) await this.deleteSyncConfig();
          if (options.includeLocal) await this.removeKeys('local', STORAGE_KEYS.LOCAL);
        },
        { ownedLocal, syncTouched, syncMode: syncTouched ? 'delete' : 'none' }
      );
      this.backend = 'local';
      this.config = defaults;
      this.meta = meta;
      if (options.includeLocal) this.localData = deepClone(DEFAULT_LOCAL_DATA);
      this.recovery = null;
      this.migrated = false;
      this.emit();
      return { config: this.getConfig(), localData: this.getLocalData() };
    });
  }

  /**
   * Explicitly select a storage backend. This is the only ordinary API that
   * switches between local and synchronized configuration storage.
   * @param {'local' | 'sync'} target
   */
  setBackend(target) {
    if (target !== 'local' && target !== 'sync') {
      return Promise.reject(new StorageError('storage.invalid', 'Invalid storage backend.'));
    }
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      const authoritative = await this.loadAuthoritativeStateLocked();
      this.applyAuthoritativeStateLocked(authoritative);
      if (target === 'sync' && !this.syncAvailable) {
        throw new StorageError('storage.sync_unavailable', 'Browser sync storage is not available.');
      }
      const next = deepClone(authoritative.config);
      next.privacy.sync = target === 'sync';
      const validation = validateConfig(next);
      if (!validation.ok || !validation.config) {
        throw new StorageError('storage.invalid', 'Configuration is invalid.', { issues: validation.errors });
      }
      const validated = validation.config;
      if (target === authoritative.backend) {
        if (authoritative.meta?.backend !== target) {
          const meta = { schemaVersion: SCHEMA_VERSION, backend: target, updatedAt: this.now() };
          await this.runTransaction(
            'set-backend-metadata',
            async () => {
              if (target === 'local') await this.writeItems('local', { [STORAGE_KEYS.CONFIG]: validated });
              await this.writeItems('local', { [STORAGE_KEYS.META]: meta });
            },
            { ownedLocal: [STORAGE_KEYS.CONFIG, STORAGE_KEYS.META], syncTouched: false, syncMode: 'none' }
          );
          this.meta = meta;
        }
        this.applyAuthoritativeStateLocked(authoritative, validated);
        this.emit();
        return deepClone(this.config);
      }
      const switched = await this.switchBackendLocked(authoritative, target, validated);
      this.backend = target;
      this.config = validated;
      this.config.privacy.sync = target === 'sync';
      this.meta = switched.meta;
      this.emit();
      return deepClone(this.config);
    });
  }

  /** @param {boolean} enabled */
  setSyncEnabled(enabled) {
    return this.setBackend(enabled ? 'sync' : 'local');
  }

  /**
   * Remove config from sync storage (used by privacy controls).
   */
  removeSyncConfig() {
    return this.withLock(async () => {
      await this.ensureRecoveryResolvedLocked();
      if (!this.syncAvailable) return;
      try {
        await this.deleteSyncConfig();
      } catch (error) {
        throw normalizeError(error);
      }
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.unsubscribeRaw) {
      this.unsubscribeRaw();
      this.unsubscribeRaw = null;
    }
    this.listeners.clear();
  }
}

/**
 * Apply legacy export format through validation/migration with size guards.
 * Returns `{ ok, config?, migrated?, errors?, warnings? }`.
 * @param {unknown} data
 */
export function prepareImportedConfig(data) {
  const format = detectFormat(data);
  if (format === 'v2') {
    const validation = validateConfig(data);
    return {
      ok: validation.ok,
      config: validation.config,
      migrated: false,
      errors: validation.errors,
      warnings: validation.warnings
    };
  }
  if (format === 'legacy-export' || format === 'legacy-flat') {
    const result = /** @type {any} */ (migrateLegacy(/** @type {Record<string, any>} */ (data)));
    return {
      ok: result.ok,
      config: result.ok ? result.config : null,
      migrated: true,
      errors: result.ok ? [] : result.errors,
      warnings: result.warnings
    };
  }
  return {
    ok: false,
    config: null,
    migrated: false,
    errors: [{ path: 'schemaVersion', code: 'schema.version', message: 'Unrecognized configuration format.' }],
    warnings: []
  };
}

export { isPlainObject };
