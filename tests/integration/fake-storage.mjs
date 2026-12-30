function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function itemBytes(key, value) {
  return byteLength(key) + byteLength(JSON.stringify(value));
}

const DEFAULT_LIMITS = {
  local: { bytes: 10 * 1024 * 1024, perItem: Infinity, items: Infinity },
  sync: { bytes: 102400, perItem: 8192, items: 512 }
};

export class FakeBacking {
  constructor(options = {}) {
    this.areas = { local: {}, sync: {} };
    this.listeners = new Set();
    this.limits = {
      local: { ...DEFAULT_LIMITS.local, ...(options.local ?? {}) },
      sync: { ...DEFAULT_LIMITS.sync, ...(options.sync ?? {}) }
    };
  }

  validateArea(area, nextArea) {
    const limits = this.limits[area] ?? DEFAULT_LIMITS.local;
    const entries = Object.entries(nextArea);
    if (entries.length > limits.items) {
      const error = quotaError();
      error.message = `MAX_ITEMS quota exceeded for ${area}`;
      throw error;
    }
    let total = 0;
    for (const [key, value] of entries) {
      const bytes = itemBytes(key, value);
      if (bytes > limits.perItem) {
        const error = quotaError();
        error.message = `QUOTA_BYTES_PER_ITEM quota exceeded for ${key}`;
        throw error;
      }
      total += bytes;
    }
    if (total > limits.bytes) {
      const error = quotaError();
      error.message = `QUOTA_BYTES quota exceeded for ${area}`;
      throw error;
    }
  }

  async get(area, keys) {
    const store = this.areas[area];
    const result = {};
    if (keys === null || keys === undefined) {
      for (const [key, value] of Object.entries(store)) result[key] = clone(value);
      return result;
    }
    if (typeof keys === 'string') {
      if (keys in store) result[keys] = clone(store[keys]);
      return result;
    }
    if (Array.isArray(keys)) {
      for (const key of keys) if (key in store) result[key] = clone(store[key]);
      return result;
    }
    if (typeof keys === 'object') {
      for (const [key, fallback] of Object.entries(keys)) result[key] = key in store ? clone(store[key]) : clone(fallback);
    }
    return result;
  }

  async set(area, items) {
    const store = this.areas[area];
    const next = { ...store };
    const changes = {};
    for (const [key, value] of Object.entries(items)) {
      const oldValue = key in store ? clone(store[key]) : undefined;
      next[key] = clone(value);
      changes[key] = { oldValue, newValue: clone(value) };
    }
    this.validateArea(area, next);
    this.areas[area] = next;
    queueMicrotask(() => {
      for (const listener of this.listeners) listener(clone(changes), area);
    });
  }

  async remove(area, keys) {
    const store = this.areas[area];
    const list = Array.isArray(keys) ? keys : [keys];
    const changes = {};
    for (const key of list) {
      if (key in store) {
        changes[key] = { oldValue: clone(store[key]), newValue: undefined };
        delete store[key];
      }
    }
    if (Object.keys(changes).length) {
      queueMicrotask(() => {
        for (const listener of this.listeners) listener(clone(changes), area);
      });
    }
  }

  async clear(area) {
    this.areas[area] = {};
  }

  onChanged(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export class FakeRaw {
  constructor(backing = new FakeBacking(), options = {}) {
    this.backing = backing;
    this.isExtension = options.isExtension ?? true;
    this.platform = options.platform ?? 'chrome';
    this.failSet = options.failSet ?? null;
    this.failRemove = options.failRemove ?? null;
    this.syncUnavailable = options.syncUnavailable ?? false;
    const fail = (area, items, action) => {
      if (area === 'sync' && this.syncUnavailable) {
        const error = new Error('Sync storage unavailable');
        error.code = 'storage.sync_unavailable';
        throw error;
      }
      if (this.failSet) {
        const error = this.failSet(area, items, action);
        if (error) throw error;
      }
    };
    const raw = this;
    this.storage = {
      async get(area, keys) {
        if (area === 'sync' && raw.syncUnavailable) throw new Error('Sync storage unavailable');
        return backing.get(area, keys);
      },
      async set(area, items) {
        fail(area, items, 'set');
        return backing.set(area, items);
      },
      async remove(area, keys) {
        if (area === 'sync' && raw.syncUnavailable) throw new Error('Sync storage unavailable');
        if (raw.failRemove) {
          const error = raw.failRemove(area, keys);
          if (error) throw error;
        }
        return backing.remove(area, keys);
      },
      async clear(area) {
        if (area === 'sync' && raw.syncUnavailable) throw new Error('Sync storage unavailable');
        return backing.clear(area);
      },
      onChanged(listener) {
        return backing.onChanged(listener);
      }
    };
  }
}

export function quotaError() {
  const error = new Error('QUOTA_BYTES quota exceeded');
  error.name = 'QuotaExceededError';
  return error;
}
