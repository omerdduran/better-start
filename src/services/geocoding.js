// @ts-check
/**
 * Optional location autocomplete via Open-Meteo geocoding. Only called when
 * the user explicitly enables geocoding in privacy/widget settings.
 */

export const GEOCODING_TIMEOUT_MS = 6000;

export class GeocodingError extends Error {
  /**
   * @param {string} code
   * @param {string} [message]
   * @param {{ cause?: any }} [options]
   */
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = 'GeocodingError';
    this.code = code;
    this.cause = options.cause;
  }
}

/**
 * @param {unknown} raw
 */
export function normalizeGeocodingResults(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const results = /** @type {any} */ (raw).results;
  if (!Array.isArray(results)) return [];
  /** @type {Array<{ name: string, country: string, admin1: string, latitude: number, longitude: number, label: string }>} */
  const out = [];
  for (const item of results.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : '';
    const latitude = typeof item.latitude === 'number' && Number.isFinite(item.latitude) ? item.latitude : null;
    const longitude = typeof item.longitude === 'number' && Number.isFinite(item.longitude) ? item.longitude : null;
    if (!name || latitude === null || longitude === null) continue;
    const country = typeof item.country === 'string' ? item.country.slice(0, 80) : '';
    const admin1 = typeof item.admin1 === 'string' ? item.admin1.slice(0, 80) : '';
    const label = [name, admin1, country].filter(Boolean).join(', ');
    out.push({ name, country, admin1, latitude, longitude, label });
  }
  return out;
}

/**
 * @param {string} query
 * @param {{ fetchImpl?: typeof fetch, signal?: AbortSignal, timeoutMs?: number, language?: string }} [options]
 */
export async function searchLocations(query, options = {}) {
  const text = String(query ?? '').trim();
  if (text.length < 2) return [];
  if (text.length > 100) throw new GeocodingError('geocoding.query_too_long');
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new GeocodingError('geocoding.unavailable');
  const language = ['en', 'tr', 'de'].includes(options.language ?? '') ? options.language : 'en';
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=5&language=${language}&format=json`;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? GEOCODING_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new GeocodingError('geocoding.aborted');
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
      if (timedOut) throw new GeocodingError('geocoding.timeout', 'Location search timed out.', { cause: error });
      if (options.signal?.aborted) throw new GeocodingError('geocoding.aborted', 'Location search aborted.', { cause: error });
      throw new GeocodingError('geocoding.network', 'Location search failed.', { cause: error });
    }
    if (!response || !response.ok) {
      throw new GeocodingError('geocoding.http_error');
    }
    let json;
    try {
      json = await response.json();
    } catch (error) {
      throw new GeocodingError('geocoding.invalid_response', 'Location response was not JSON.', { cause: error });
    }
    return normalizeGeocodingResults(json);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}
