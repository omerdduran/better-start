// @ts-check
/**
 * Unified browser API adapter for Chrome MV3, Firefox MV2 and standalone web.
 * Never mutates native browser/chrome objects.
 */

/**
 * @param {any} api
 * @param {boolean} nativePromise
 * @param {string} namespace
 * @param {string} method
 * @param {any[]} args
 */
function callApi(api, nativePromise, namespace, method, args) {
  const target = api?.[namespace];
  if (!target || typeof target[method] !== 'function') {
    const error = new Error(`${namespace}.${method} is not available`);
    // @ts-ignore
    error.code = 'api.unavailable';
    return Promise.reject(error);
  }
  if (nativePromise) {
    try {
      return Promise.resolve(target[method](...args));
    } catch (error) {
      return Promise.reject(error);
    }
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const callback = (/** @type {any} */ result) => {
      if (settled) return;
      settled = true;
      const lastError = api?.runtime?.lastError;
      if (lastError) {
        const error = new Error(lastError.message || 'Browser API error');
        // @ts-ignore
        error.code = 'api.error';
        reject(error);
      } else {
        resolve(result);
      }
    };
    try {
      const maybePromise = target[method](...args, callback);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(
          (/** @type {any} */ result) => {
            if (!settled) {
              settled = true;
              resolve(result);
            }
          },
          (/** @type {any} */ error) => {
            if (!settled) {
              settled = true;
              reject(error);
            }
          }
        );
      }
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(error);
      }
    }
  });
}

/**
 * LocalStorage-backed storage used in standalone mode (and memory fallback when
 * localStorage is unavailable). Mirrors the chrome.storage area API.
 */
export class WebStorage {
  /**
   * @param {{ prefix?: string, storage?: Storage | null }} [options]
   */
  constructor(options = {}) {
    this.prefix = options.prefix ?? 'betterStart:';
    /** @type {Storage | null} */
    this.storage = options.storage !== undefined ? options.storage : typeof localStorage !== 'undefined' ? localStorage : null;
    /** @type {Map<string, string>} */
    this.memory = new Map();
    /** @type {Set<Function>} */
    this.listeners = new Set();
    this.boundStorageListener = (/** @type {StorageEvent} */ event) => {
      if (!event.key || !event.key.startsWith(this.prefix)) return;
      const rest = event.key.slice(this.prefix.length);
      const sep = rest.indexOf(':');
      if (sep === -1) return;
      const area = rest.slice(0, sep);
      const key = rest.slice(sep + 1);
      const newValue = event.newValue === null ? undefined : this.parse(event.newValue);
      this.emit({ [key]: { oldValue: undefined, newValue } }, area);
    };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', this.boundStorageListener);
    }
  }

  /** @param {string} value */
  parse(value) {
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
  }

  /** @param {string} area @param {string} key */
  fullKey(area, key) {
    return `${this.prefix}${area}:${key}`;
  }

  /** @param {string} fullKey */
  readRaw(fullKey) {
    if (this.storage) return this.storage.getItem(fullKey);
    return this.memory.get(fullKey) ?? null;
  }

  /** @param {string} fullKey @param {string | null} value */
  writeRaw(fullKey, value) {
    if (value === null) {
      if (this.storage) this.storage.removeItem(fullKey);
      else this.memory.delete(fullKey);
    } else if (this.storage) {
      this.storage.setItem(fullKey, value);
    } else {
      this.memory.set(fullKey, value);
    }
  }

  /** @param {string} area */
  keys(area) {
    const prefix = `${this.prefix}${area}:`;
    /** @type {string[]} */
    const keys = [];
    if (this.storage) {
      for (let i = 0; i < this.storage.length; i += 1) {
        const key = this.storage.key(i);
        if (key && key.startsWith(prefix)) keys.push(key.slice(prefix.length));
      }
    } else {
      for (const key of this.memory.keys()) {
        if (key.startsWith(prefix)) keys.push(key.slice(prefix.length));
      }
    }
    return keys;
  }

  /**
   * @param {string} area
   * @param {any} keys
   */
  async get(area, keys) {
    /** @type {Record<string, any>} */
    const result = {};
    if (keys === null || keys === undefined) {
      for (const key of this.keys(area)) {
        const raw = this.readRaw(this.fullKey(area, key));
        if (raw !== null) result[key] = this.parse(raw);
      }
      return result;
    }
    if (typeof keys === 'string') {
      const raw = this.readRaw(this.fullKey(area, keys));
      if (raw !== null) result[keys] = this.parse(raw);
      return result;
    }
    if (Array.isArray(keys)) {
      for (const key of keys) {
        if (typeof key !== 'string') continue;
        const raw = this.readRaw(this.fullKey(area, key));
        if (raw !== null) result[key] = this.parse(raw);
      }
      return result;
    }
    if (typeof keys === 'object') {
      for (const [key, fallback] of Object.entries(keys)) {
        const raw = this.readRaw(this.fullKey(area, key));
        result[key] = raw === null ? fallback : this.parse(raw);
      }
    }
    return result;
  }

  /**
   * @param {string} area
   * @param {Record<string, any>} items
   */
  async set(area, items) {
    /** @type {Record<string, { oldValue?: any, newValue?: any }>} */
    const changes = {};
    for (const [key, value] of Object.entries(items)) {
      const fullKey = this.fullKey(area, key);
      const oldRaw = this.readRaw(fullKey);
      const oldValue = oldRaw === null ? undefined : this.parse(oldRaw);
      try {
        this.writeRaw(fullKey, JSON.stringify(value === undefined ? null : value));
      } catch (error) {
        const quota = new Error('Storage quota exceeded');
        // @ts-ignore
        quota.code = 'storage.quota';
        quota.cause = error;
        throw quota;
      }
      changes[key] = { oldValue, newValue: value };
    }
    this.emit(changes, area);
  }

  /**
   * @param {string} area
   * @param {string | string[]} keys
   */
  async remove(area, keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    /** @type {Record<string, { oldValue?: any, newValue?: any }>} */
    const changes = {};
    for (const key of list) {
      if (typeof key !== 'string') continue;
      const fullKey = this.fullKey(area, key);
      const oldRaw = this.readRaw(fullKey);
      if (oldRaw !== null) {
        changes[key] = { oldValue: this.parse(oldRaw), newValue: undefined };
        this.writeRaw(fullKey, null);
      }
    }
    if (Object.keys(changes).length) this.emit(changes, area);
  }

  /** @param {string} area */
  async clear(area) {
    for (const key of this.keys(area)) {
      this.writeRaw(this.fullKey(area, key), null);
    }
  }

  /**
   * @param {Record<string, any>} changes
   * @param {string} area
   */
  emit(changes, area) {
    queueMicrotask(() => {
      for (const listener of this.listeners) {
        try {
          listener(changes, area);
        } catch {
          // Listener errors must not break storage operations.
        }
      }
    });
  }

  /**
   * @param {(changes: Record<string, {oldValue?: any, newValue?: any}>, area: string) => void} listener
   */
  onChanged(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/**
 * @param {any} areaObject
 * @param {boolean} nativePromise
 * @param {string} area
 * @param {string} method
 * @param {any[]} args
 */
function callArea(areaObject, nativePromise, area, method, args) {
  if (nativePromise) {
    return Promise.resolve(areaObject[method](...args));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const callback = (/** @type {any} */ result) => {
      if (settled) return;
      settled = true;
      const lastError = globalThis.chrome?.runtime?.lastError;
      if (lastError) {
        const error = new Error(lastError.message || 'Storage error');
        // @ts-ignore
        error.area = area;
        reject(error);
      } else {
        resolve(result);
      }
    };
    try {
      const maybePromise = areaObject[method](...args, callback);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(
          (/** @type {any} */ value) => {
            if (!settled) {
              settled = true;
              resolve(value);
            }
          },
          (/** @type {any} */ error) => {
            if (!settled) {
              settled = true;
              reject(error);
            }
          }
        );
      }
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(error);
      }
    }
  });
}

/**
 * @param {{ raw?: any, forceExtension?: boolean, storage?: Storage | null, prefix?: string }} [options]
 */
export function createBrowserAdapter(options = {}) {
  const native =
    options.raw ??
    (typeof globalThis !== 'undefined' && (globalThis.browser?.runtime?.id || globalThis.chrome?.runtime?.id)
      ? {
          api: globalThis.browser?.runtime?.id ? globalThis.browser : globalThis.chrome,
          nativePromise: Boolean(globalThis.browser?.runtime?.id)
        }
      : null);
  const isExtension = options.forceExtension === true ? true : Boolean(native);
  const api = native?.api ?? null;
  const nativePromise = native?.nativePromise ?? false;
  const platform = !isExtension
    ? 'web'
    : /Firefox\//.test(typeof navigator !== 'undefined' ? navigator.userAgent : '')
      ? 'firefox'
      : 'chrome';
  const webStorage = isExtension ? null : new WebStorage({ storage: options.storage, prefix: options.prefix });

  /** @param {'local' | 'sync'} area */
  const areaApi = (area) => api?.storage?.[area] ?? null;

  return {
    platform,
    isExtension,
    nativePromise,
    raw: api,
    storage: {
      /**
       * @param {'local' | 'sync'} area
       * @param {any} keys
       */
      async get(area, keys) {
        if (!isExtension) return webStorage.get(area, keys);
        const entry = areaApi(area);
        if (!entry) throw Object.assign(new Error('Storage unavailable'), { code: 'storage.unavailable' });
        return callArea(entry, nativePromise, area, 'get', keys === undefined || keys === null ? [null] : [keys]);
      },
      /**
       * @param {'local' | 'sync'} area
       * @param {Record<string, any>} items
       */
      async set(area, items) {
        if (!isExtension) return webStorage.set(area, items);
        const entry = areaApi(area);
        if (!entry) throw Object.assign(new Error('Storage unavailable'), { code: 'storage.unavailable' });
        return callArea(entry, nativePromise, area, 'set', [items]);
      },
      /**
       * @param {'local' | 'sync'} area
       * @param {string | string[]} keys
       */
      async remove(area, keys) {
        if (!isExtension) return webStorage.remove(area, keys);
        const entry = areaApi(area);
        if (!entry) throw Object.assign(new Error('Storage unavailable'), { code: 'storage.unavailable' });
        return callArea(entry, nativePromise, area, 'remove', [keys]);
      },
      /** @param {'local' | 'sync'} area */
      async clear(area) {
        if (!isExtension) return webStorage.clear(area);
        const entry = areaApi(area);
        if (!entry) throw Object.assign(new Error('Storage unavailable'), { code: 'storage.unavailable' });
        return callArea(entry, nativePromise, area, 'clear', []);
      },
      /**
       * @param {(changes: Record<string, {oldValue?: any, newValue?: any}>, area: string) => void} listener
       * @returns {() => void}
       */
      onChanged(listener) {
        if (!isExtension) return webStorage.onChanged(listener);
        const event = api?.storage?.onChanged;
        if (!event || typeof event.addListener !== 'function') return () => {};
        const wrapped = (/** @type {any} */ changes, /** @type {string} */ areaName) => listener(changes, areaName);
        event.addListener(wrapped);
        return () => {
          if (typeof event.removeListener === 'function') event.removeListener(wrapped);
        };
      }
    },
    runtime: {
      id: api?.runtime?.id ?? null,
      getURL: (/** @type {string} */ path) => {
        if (typeof api?.runtime?.getURL === 'function') return api.runtime.getURL(path);
        return new URL(path, typeof location !== 'undefined' ? location.href : 'http://localhost/').href;
      },
      getManifest: () => (typeof api?.runtime?.getManifest === 'function' ? api.runtime.getManifest() : null)
    },
    tabs: {
      async getCurrent() {
        if (!isExtension) throw Object.assign(new Error('tabs.getCurrent unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'getCurrent', []);
      },
      async get(/** @type {number} */ tabId) {
        if (!isExtension) throw Object.assign(new Error('tabs.get unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'get', [tabId]);
      },
      async create(/** @type {any} */ properties) {
        if (!isExtension) throw Object.assign(new Error('tabs.create unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'create', [properties]);
      },
      async remove(/** @type {number | number[]} */ ids) {
        if (!isExtension) throw Object.assign(new Error('tabs.remove unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'remove', [ids]);
      },
      async query(/** @type {any} */ queryInfo) {
        if (!isExtension) throw Object.assign(new Error('tabs.query unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'query', [queryInfo]);
      },
      async update(/** @type {number} */ tabId, /** @type {any} */ props) {
        if (!isExtension) throw Object.assign(new Error('tabs.update unavailable'), { code: 'tabs.unavailable' });
        return callApi(api, nativePromise, 'tabs', 'update', [tabId, props]);
      }
    },
    windows: {
      async getLastFocused() {
        if (!isExtension) return null;
        try {
          return await callApi(api, nativePromise, 'windows', 'getLastFocused', []);
        } catch {
          return null;
        }
      },
      async update(/** @type {number} */ windowId, /** @type {any} */ props) {
        if (!isExtension) return undefined;
        return callApi(api, nativePromise, 'windows', 'update', [windowId, props]);
      },
      async create(/** @type {any} */ props) {
        if (!isExtension) throw Object.assign(new Error('windows.create unavailable'), { code: 'windows.unavailable' });
        return callApi(api, nativePromise, 'windows', 'create', [props]);
      }
    },
    permissions: {
      /** @param {{ permissions?: string[] }} perms */
      async contains(perms) {
        if (!isExtension) return false;
        try {
          return Boolean(await callApi(api, nativePromise, 'permissions', 'contains', [perms]));
        } catch {
          return false;
        }
      },
      /** @param {{ permissions?: string[] }} perms */
      async request(perms) {
        if (!isExtension) {
          const error = new Error('Permissions are unavailable in standalone mode');
          // @ts-ignore
          error.code = 'permissions.unavailable';
          throw error;
        }
        return callApi(api, nativePromise, 'permissions', 'request', [perms]);
      },
      /** @param {{ permissions?: string[] }} perms */
      async remove(perms) {
        if (!isExtension) return false;
        return callApi(api, nativePromise, 'permissions', 'remove', [perms]);
      },
      /**
       * Request optional Firefox built-in data collection categories before
       * enabling opt-in features that transmit user-provided location/search
       * terms. Chrome and older Firefox versions without built-in data consent
       * require no such permission.
       * @param {string[]} types
       */
      async requestDataCollection(types) {
        if (!isExtension) return { granted: true, required: false };
        if (platform !== 'firefox') return { granted: true, required: false };
        const target = api?.permissions;
        if (!target || typeof target.request !== 'function') return { granted: true, required: false };
        try {
          let all = null;
          if (typeof target.getAll === 'function') all = await target.getAll();
          if (all && !Object.prototype.hasOwnProperty.call(all, 'data_collection')) {
            return { granted: true, required: false };
          }
          const current = Array.isArray(all?.data_collection) ? all.data_collection : [];
          if (types.every((type) => current.includes(type))) return { granted: true, required: false };
          const granted = Boolean(await target.request({ data_collection: types }));
          return { granted, required: true };
        } catch (error) {
          return { granted: false, required: true, error };
        }
      },
      /** @param {(perms: any) => void} listener */
      onAdded(listener) {
        const event = api?.permissions?.onAdded;
        if (!event) return () => {};
        event.addListener(listener);
        return () => event.removeListener?.(listener);
      },
      /** @param {(perms: any) => void} listener */
      onRemoved(listener) {
        const event = api?.permissions?.onRemoved;
        if (!event) return () => {};
        event.addListener(listener);
        return () => event.removeListener?.(listener);
      }
    },
    bookmarks: {
      /** @param {string} query */
      async search(query) {
        if (!isExtension) throw Object.assign(new Error('bookmarks unavailable'), { code: 'bookmarks.unavailable' });
        if (typeof api?.bookmarks?.search === 'function') {
          return callApi(api, nativePromise, 'bookmarks', 'search', [query]);
        }
        const tree = await callApi(api, nativePromise, 'bookmarks', 'getTree', []);
        /** @type {any[]} */
        const flat = [];
        const walk = (/** @type {any[]} */ nodes) => {
          for (const node of nodes ?? []) {
            if (node.url) flat.push(node);
            if (node.children) walk(node.children);
          }
        };
        walk(tree);
        const needle = String(query ?? '').toLowerCase();
        return flat.filter(
          (node) =>
            !needle ||
            String(node.title ?? '')
              .toLowerCase()
              .includes(needle) ||
            String(node.url ?? '')
              .toLowerCase()
              .includes(needle)
        );
      }
    },
    search: {
      /** @param {{ text: string, disposition?: 'CURRENT_TAB' | 'NEW_TAB' | 'NEW_WINDOW', tabId?: number }} queryInfo */
      async query(queryInfo) {
        if (!isExtension) {
          throw Object.assign(new Error('Browser search API is unavailable in standalone mode'), { code: 'search.unavailable' });
        }
        const target = api?.search;
        if (!target || typeof target.query !== 'function') {
          throw Object.assign(new Error('Browser search API is unavailable'), { code: 'search.unavailable' });
        }
        const result = target.query(queryInfo);
        if (result && typeof result.then === 'function') await result;
        return { ok: true };
      }
    }
  };
}

export const browserAdapter = createBrowserAdapter();
