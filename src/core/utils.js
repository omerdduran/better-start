// @ts-check
/**
 * Small shared pure helpers. No DOM or browser API usage.
 */

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function deepClone(value) {
  if (value === undefined) return /** @type {any} */ (undefined);
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fall through to JSON clone for non-cloneable values.
    }
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      // @ts-ignore index access on generic object
      deepFreeze(value[key]);
    }
  }
  return value;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  const aObj = /** @type {Record<string, unknown>} */ (a);
  const bObj = /** @type {Record<string, unknown>} */ (b);
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.prototype.hasOwnProperty.call(bObj, key) && deepEqual(aObj[key], bObj[key]));
}

/**
 * Deterministic JSON serialization with sorted object keys.
 * @param {unknown} value
 * @param {number} [indent]
 * @returns {string}
 */
export function stableStringify(value, indent = 2) {
  const seen = new WeakSet();
  const normalize = (/** @type {unknown} */ val) => {
    if (val === null || typeof val !== 'object') {
      if (typeof val === 'number' && !Number.isFinite(val)) return null;
      return val;
    }
    if (seen.has(val)) throw new TypeError('Cannot serialize circular structure');
    seen.add(val);
    if (Array.isArray(val)) {
      const arr = val.map(normalize);
      seen.delete(val);
      return arr;
    }
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.keys(/** @type {Record<string, unknown>} */ (val)).sort()) {
      // @ts-ignore index access
      const item = val[key];
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
      out[key] = normalize(item);
    }
    seen.delete(val);
    return out;
  };
  return JSON.stringify(normalize(value), null, indent);
}

/**
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * @param {unknown} value
 * @param {number} max
 * @returns {string}
 */
export function truncate(value, max) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/**
 * Normalize text for case/diacritic-insensitive matching, including Turkish.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text ?? '')
    .replaceAll('İ', 'i')
    .replaceAll('I', 'i')
    .replaceAll('ı', 'i')
    .replaceAll('Ş', 's')
    .replaceAll('ş', 's')
    .replaceAll('Ğ', 'g')
    .replaceAll('ğ', 'g')
    .replaceAll('Ü', 'u')
    .replaceAll('ü', 'u')
    .replaceAll('Ö', 'o')
    .replaceAll('ö', 'o')
    .replaceAll('Ç', 'c')
    .replaceAll('ç', 'c')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Basic debounce with cancel/flush helpers.
 * @template {(...args: any[]) => any} F
 * @param {F} fn
 * @param {number} wait
 */
export function debounce(fn, wait) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  /** @type {any[]} */
  let lastArgs = [];
  /** @type {any} */
  let lastThis;
  const wrapped = function (/** @type {any[]} */ ...args) {
    lastArgs = args;
    // @ts-ignore
    lastThis = this;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(lastThis, lastArgs);
    }, wait);
  };
  // @ts-ignore
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  // @ts-ignore
  wrapped.flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      fn.apply(lastThis, lastArgs);
    }
  };
  // @ts-ignore
  wrapped.pending = () => timer !== null;
  return /** @type {F & {cancel: () => void, flush: () => void, pending: () => boolean}} */ (wrapped);
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
