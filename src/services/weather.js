// @ts-check
/**
 * Optional weather service. Only called when the user enables weather.
 * Provider: wttr.in (no API key, no credentials).
 */

export const WEATHER_TTL_MS = 30 * 60 * 1000;
export const WEATHER_TIMEOUT_MS = 8000;
const CACHE_MAX_ENTRIES = 8;

export class WeatherError extends Error {
  /**
   * @param {string} code
   * @param {string} [message]
   * @param {{ cause?: any }} [options]
   */
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = 'WeatherError';
    this.code = code;
    this.cause = options.cause;
  }
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function toFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  if (typeof value === 'string') return value.slice(0, 200);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/**
 * Validate and normalize wttr.in `format=j1` payload. Rejects malformed data.
 * @param {unknown} raw
 */
export function normalizeWeatherData(raw) {
  if (!raw || typeof raw !== 'object') throw new WeatherError('weather.invalid_response');
  const data = /** @type {any} */ (raw);
  if (!Array.isArray(data.current_condition) || !data.current_condition.length) {
    throw new WeatherError('weather.invalid_response');
  }
  const current = data.current_condition[0];
  if (!current || typeof current !== 'object') throw new WeatherError('weather.invalid_response');
  const tempC = toFiniteNumber(current.temp_C);
  const tempF = toFiniteNumber(current.temp_F);
  if (tempC === null || tempF === null) throw new WeatherError('weather.invalid_response');
  const weatherDesc = Array.isArray(current.weatherDesc) ? text(current.weatherDesc[0]?.value) : '';
  const weatherCode = text(current.weatherCode ?? current.weatherCode ?? '');
  const humidity = toFiniteNumber(current.humidity);
  const windKmph = toFiniteNumber(current.windspeedKmph);
  const windMph = toFiniteNumber(current.windspeedMiles);
  const uvIndex = toFiniteNumber(current.uvIndex);

  let locationName = '';
  if (Array.isArray(data.nearest_area) && data.nearest_area[0]) {
    const area = data.nearest_area[0];
    const city = Array.isArray(area.areaName) ? text(area.areaName[0]?.value) : '';
    const country = Array.isArray(area.country) ? text(area.country[0]?.value) : '';
    locationName = [city, country].filter(Boolean).join(', ');
  }

  /** @type {any[]} */
  const forecast = [];
  if (Array.isArray(data.weather)) {
    for (const day of data.weather.slice(0, 3)) {
      if (!day || typeof day !== 'object') continue;
      const date = text(day.date);
      const avgC = toFiniteNumber(day.avgtempC);
      const avgF = toFiniteNumber(day.avgtempF);
      const maxC = toFiniteNumber(day.maxtempC);
      const minC = toFiniteNumber(day.mintempC);
      if (!date || avgC === null || avgF === null) continue;
      const hourly = Array.isArray(day.hourly) ? day.hourly : [];
      const midday = hourly[Math.min(4, Math.max(0, hourly.length - 1))] ?? {};
      forecast.push({
        date,
        avgC,
        avgF,
        maxC,
        minC,
        code: text(midday.weatherCode ?? ''),
        desc: Array.isArray(midday.weatherDesc) ? text(midday.weatherDesc[0]?.value) : ''
      });
    }
  }

  return {
    tempC,
    tempF,
    desc: weatherDesc,
    code: weatherCode,
    humidity,
    windKmph,
    windMph,
    uvIndex,
    locationName,
    forecast
  };
}

/**
 * @param {string} location
 */
export function weatherCacheKey(location, units = 'celsius') {
  return `${String(location ?? '')
    .trim()
    .toLowerCase()}|${units === 'fahrenheit' ? 'f' : 'c'}`;
}

/**
 * Build provider URL safely; location is encoded as a path segment.
 * @param {string} location
 */
export function buildWeatherUrl(location) {
  const clean = String(location ?? '')
    .trim()
    .slice(0, 120);
  if (clean && /[\u0000-\u001f\u007f]/.test(clean)) throw new WeatherError('weather.invalid_location');
  const encoded = clean ? encodeURIComponent(clean) : '';
  return `https://wttr.in/${encoded}?format=j1`;
}

/**
 * Fetch and validate weather data with timeout and abort support.
 * @param {{ location?: string, fetchImpl?: typeof fetch, timeoutMs?: number, signal?: AbortSignal }} options
 */
export async function fetchWeather(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new WeatherError('weather.unavailable');
  const timeoutMs = options.timeoutMs ?? WEATHER_TIMEOUT_MS;
  const url = buildWeatherUrl(options.location ?? '');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new WeatherError('weather.aborted');
    }
    options.signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    let response;
    try {
      response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      });
    } catch (error) {
      if (timedOut) throw new WeatherError('weather.timeout', 'Weather request timed out.', { cause: error });
      if (options.signal?.aborted) throw new WeatherError('weather.aborted', 'Weather request aborted.', { cause: error });
      throw new WeatherError('weather.network', 'Weather request failed.', { cause: error });
    }
    if (!response || !response.ok) {
      throw new WeatherError('weather.http_error', `Weather provider returned ${response?.status ?? 'no response'}.`);
    }
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new WeatherError('weather.invalid_response', 'Weather response was not JSON.', { cause: error });
    }
    return normalizeWeatherData(payload);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

const weatherMutexes = new WeakMap();
const WEATHER_MUTEX_DEFAULT = {};

/**
 * @template T
 * @param {object} key
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
async function withWeatherProcessMutex(key, task) {
  const previous = weatherMutexes.get(key) ?? Promise.resolve();
  /** @type {() => void} */
  let release = () => {};
  const current = new Promise((resolve) => {
    release = () => resolve(undefined);
  });
  weatherMutexes.set(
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
 * Coordinate weather fetches across tabs/contexts using Web Locks where
 * supported, with a shared in-process mutex fallback for tests/older contexts.
 * Web Locks are released automatically if a tab terminates.
 * @template T
 * @param {any} storage
 * @param {string} key
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
async function withWeatherContextLock(storage, key, task) {
  const locks = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).locks : null;
  const lockName = `better-start-weather:${key}`;
  if (locks && typeof locks.request === 'function' && storage?.raw?.useWebLocks !== false) {
    let entered = false;
    try {
      return await locks.request(lockName, { mode: 'exclusive' }, () => {
        entered = true;
        return task();
      });
    } catch (error) {
      if (entered) throw error;
    }
  }
  const raw = storage?.raw;
  const mutexKey =
    raw?.lockScope && typeof raw.lockScope === 'object'
      ? raw.lockScope
      : raw?.backing && typeof raw.backing === 'object'
        ? raw.backing
        : raw && typeof raw === 'object'
          ? raw
          : storage && typeof storage === 'object'
            ? storage
            : WEATHER_MUTEX_DEFAULT;
  return withWeatherProcessMutex(/** @type {object} */ (mutexKey), task);
}

export class WeatherService {
  /**
   * @param {{ storage: any, fetchImpl?: typeof fetch, now?: () => number, ttlMs?: number, timeoutMs?: number }} options
   */
  constructor(options) {
    this.storage = options.storage;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.now = options.now ?? (() => Date.now());
    this.ttlMs = options.ttlMs ?? WEATHER_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? WEATHER_TIMEOUT_MS;
    /** @type {Map<string, any>} */
    this.inFlight = new Map();
  }

  /**
   * @param {Record<string, any>} cache
   * @param {string} key
   * @param {any} entry
   */
  static pruneCache(cache, key, entry) {
    const next = { ...cache, [key]: entry };
    const entries = Object.entries(next).sort((a, b) => (b[1]?.fetchedAt ?? 0) - (a[1]?.fetchedAt ?? 0));
    return Object.fromEntries(entries.slice(0, CACHE_MAX_ENTRIES));
  }

  /**
   * @param {Record<string, any>} cache
   * @param {string} key
   */
  getCachedFrom(cache, key) {
    const entry = cache?.[key];
    if (!entry || typeof entry.fetchedAt !== 'number' || !entry.data) return null;
    const age = this.now() - entry.fetchedAt;
    return { ...entry, stale: age > this.ttlMs, age };
  }

  /**
   * @param {string} key
   */
  getCached(key) {
    return this.getCachedFrom(this.storage.getLocalData()?.weatherCache, key);
  }

  /**
   * Read the latest persisted cache under the storage lock so another tab's
   * completed fetch is observed even before a storage event is delivered.
   * @param {string} key
   */
  async readCachedFresh(key) {
    let local;
    if (typeof this.storage?.withLock === 'function' && typeof this.storage?.readAuthoritativeLocalData === 'function') {
      local = await this.storage.withLock(() => this.storage.readAuthoritativeLocalData());
    } else {
      local = this.storage.getLocalData?.();
    }
    return this.getCachedFrom(local?.weatherCache, key);
  }

  /**
   * @param {string} key
   * @param {any} data
   */
  async storeCache(key, data) {
    try {
      await this.storage.updateLocalData((/** @type {any} */ draft) => {
        draft.weatherCache = WeatherService.pruneCache(draft.weatherCache ?? {}, key, {
          data,
          fetchedAt: this.now()
        });
      });
    } catch {
      // Cache write failure must not break weather display.
    }
  }

  /**
   * @param {{ location?: string, units?: 'celsius' | 'fahrenheit', force?: boolean, signal?: AbortSignal }} options
   * @returns {Promise<{ data: any, cached: boolean, stale: boolean, fetchedAt: number, error?: any }>}
   */
  async getWeather(options = {}) {
    const location = options.location ?? '';
    const units = options.units === 'fahrenheit' ? 'fahrenheit' : 'celsius';
    const key = weatherCacheKey(location, units);
    if (!options.force) {
      const cached = this.getCached(key);
      if (cached && !cached.stale) {
        return { data: cached.data, cached: true, stale: false, fetchedAt: cached.fetchedAt };
      }
    }
    return this.fetchShared(key, location, options.signal, options.force === true);
  }

  /**
   * Deduplicate concurrent fetches for the same cache key across service
   * instances/tabs. The underlying request is aborted only when every local
   * waiter has aborted; cross-tab waiters re-check fresh cache after acquiring
   * the context lock and never duplicate a completed request.
   * @param {string} key
   * @param {string} location
   * @param {AbortSignal | undefined} signal
   * @param {boolean} [force]
   */
  fetchShared(key, location, signal, force = false) {
    let entry = this.inFlight.get(key);
    if (!entry) {
      const controller = new AbortController();
      const created = {
        controller,
        waiters: 0,
        aborted: 0,
        promise: null
      };
      created.promise = withWeatherContextLock(this.storage, key, async () => {
        const fresh = await this.readCachedFresh(key);
        if (!force && fresh && !fresh.stale) {
          return { data: fresh.data, cached: true, stale: false, fetchedAt: fresh.fetchedAt };
        }
        try {
          const data = await fetchWeather({
            location,
            fetchImpl: this.fetchImpl,
            timeoutMs: this.timeoutMs,
            signal: controller.signal
          });
          await this.storeCache(key, data);
          return { data, cached: false, stale: false, fetchedAt: this.now() };
        } catch (error) {
          const stale = await this.readCachedFresh(key);
          if (stale) {
            return { data: stale.data, cached: true, stale: true, fetchedAt: stale.fetchedAt, error };
          }
          throw error;
        }
      }).finally(() => {
        if (this.inFlight.get(key) === created) this.inFlight.delete(key);
      });
      this.inFlight.set(key, created);
      entry = created;
    }

    if (!signal) return entry.promise;
    entry.waiters += 1;
    if (signal.aborted) {
      entry.aborted += 1;
      if (entry.aborted >= entry.waiters) entry.controller.abort();
      return Promise.reject(new WeatherError('weather.aborted'));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        entry.aborted += 1;
        if (entry.aborted >= entry.waiters) entry.controller.abort();
        reject(new WeatherError('weather.aborted'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      entry.promise.then(
        (/** @type {any} */ value) => {
          if (settled) return;
          settled = true;
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (/** @type {any} */ error) => {
          if (settled) return;
          settled = true;
          signal.removeEventListener('abort', onAbort);
          reject(error);
        }
      );
    });
  }

  /**
   * Cancel all in-flight requests (used on teardown/tests).
   */
  cancelAll() {
    for (const entry of this.inFlight.values()) entry.controller.abort();
    this.inFlight.clear();
  }

  clearCache() {
    return this.storage.updateLocalData((/** @type {any} */ draft) => {
      draft.weatherCache = {};
    });
  }
}

const WEATHER_ICON_GLYPHS = {
  113: '☀',
  116: '⛅',
  119: '☁',
  122: '☁',
  176: '🌦',
  200: '⛈',
  266: '🌧',
  293: '🌧',
  296: '🌧',
  299: '🌧',
  302: '🌧',
  353: '🌦',
  356: '🌧',
  371: '❄',
  377: '🌨',
  386: '⛈',
  389: '⛈'
};

/**
 * @param {string} code
 */
export function weatherGlyph(code) {
  return /** @type {any} */ (WEATHER_ICON_GLYPHS)[String(code)] ?? '☀';
}
