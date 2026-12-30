import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WeatherService,
  WeatherError,
  fetchWeather,
  normalizeWeatherData,
  buildWeatherUrl,
  weatherCacheKey,
  weatherGlyph
} from '../../src/services/weather.js';
import { GeocodingError, normalizeGeocodingResults, searchLocations } from '../../src/services/geocoding.js';
import { StorageService } from '../../src/platform/storage.js';
import { FakeBacking, FakeRaw } from './fake-storage.mjs';

function payload(overrides = {}) {
  return {
    current_condition: [
      {
        temp_C: '10',
        temp_F: '50',
        weatherDesc: [{ value: 'Sunny' }],
        weatherCode: '113',
        humidity: '70',
        windspeedKmph: '12',
        windspeedMiles: '7',
        uvIndex: '4'
      }
    ],
    nearest_area: [{ areaName: [{ value: 'Berlin' }], country: [{ value: 'Germany' }] }],
    weather: [
      {
        date: '2026-01-01',
        avgtempC: '9',
        avgtempF: '48',
        mintempC: '5',
        maxtempC: '11',
        hourly: [
          { weatherCode: '113' },
          { weatherCode: '113' },
          { weatherCode: '116' },
          { weatherCode: '116' },
          { weatherCode: '119', weatherDesc: [{ value: 'Cloudy' }] }
        ]
      }
    ],
    ...overrides
  };
}

test('weather response normalization validates shape and sanitizes values', () => {
  const data = normalizeWeatherData(payload());
  assert.equal(data.tempC, 10);
  assert.equal(data.tempF, 50);
  assert.equal(data.locationName, 'Berlin, Germany');
  assert.equal(data.humidity, 70);
  assert.equal(data.windKmph, 12);
  assert.equal(data.uvIndex, 4);
  assert.equal(data.forecast.length, 1);
  assert.equal(data.forecast[0].code, '119');
  assert.equal(data.code, '113');
  assert.throws(() => normalizeWeatherData(null), WeatherError);
  assert.throws(
    () => normalizeWeatherData({}),
    (error) => error.code === 'weather.invalid_response'
  );
  assert.throws(
    () => normalizeWeatherData({ current_condition: [{ temp_C: 'nope', temp_F: 'x' }] }),
    (error) => error.code === 'weather.invalid_response'
  );
  assert.equal(buildWeatherUrl('New York'), 'https://wttr.in/New%20York?format=j1');
  assert.equal(buildWeatherUrl('Berlin/?x=1'), 'https://wttr.in/Berlin%2F%3Fx%3D1?format=j1');
  assert.throws(
    () => buildWeatherUrl('Berlin\nBad'),
    (error) => error.code === 'weather.invalid_location'
  );
  assert.equal(weatherCacheKey(' Berlin ', 'fahrenheit'), 'berlin|f');
  assert.ok(weatherGlyph('113'));
  assert.ok(weatherGlyph('unknown'));
});

test('weather fetch checks HTTP status, JSON, timeout and abort', async () => {
  const ok = await fetchWeather({ location: 'Berlin', fetchImpl: async () => ({ ok: true, status: 200, json: async () => payload() }) });
  assert.equal(ok.tempC, 10);

  await assert.rejects(
    () => fetchWeather({ location: 'Berlin', fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) }),
    (error) => error.code === 'weather.http_error'
  );
  await assert.rejects(
    () =>
      fetchWeather({
        location: 'Berlin',
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => {
            throw new Error('bad json');
          }
        })
      }),
    (error) => error.code === 'weather.invalid_response'
  );
  await assert.rejects(
    () =>
      fetchWeather({
        location: 'Berlin',
        fetchImpl: async () => {
          throw new Error('offline');
        }
      }),
    (error) => error.code === 'weather.network'
  );

  const hangingFetch = (/** @type {string} */ _url, /** @type {any} */ options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
    });
  await assert.rejects(
    () => fetchWeather({ location: 'Berlin', fetchImpl: hangingFetch, timeoutMs: 15 }),
    (error) => error.code === 'weather.timeout'
  );
  const controller = new AbortController();
  const pending = fetchWeather({ location: 'Berlin', fetchImpl: hangingFetch, timeoutMs: 5000, signal: controller.signal });
  controller.abort();
  await assert.rejects(
    () => pending,
    (error) => error.code === 'weather.aborted'
  );
});

test('weather service caches, deduplicates, prunes and falls back to stale cache', async () => {
  const backing = new FakeBacking();
  const storage = new StorageService({ raw: new FakeRaw(backing) });
  await storage.init();
  let now = 1000000;
  let calls = 0;
  let shouldFail = false;
  let release = null;
  const fetchImpl = async () => {
    calls += 1;
    if (shouldFail) throw new Error('network down');
    if (release) {
      await new Promise((resolve) => {
        const previous = release;
        release = () => {
          previous?.();
          resolve(undefined);
        };
      });
    }
    return { ok: true, status: 200, json: async () => payload() };
  };
  const service = new WeatherService({ storage, fetchImpl, now: () => now, ttlMs: 1000 });
  const first = await service.getWeather({ location: 'Berlin', units: 'celsius' });
  assert.equal(first.cached, false);
  assert.equal(first.data.tempC, 10);
  assert.equal(calls, 1);

  const cached = await service.getWeather({ location: 'Berlin', units: 'celsius' });
  assert.equal(cached.cached, true);
  assert.equal(calls, 1);

  // force bypasses cache
  await service.getWeather({ location: 'Berlin', units: 'celsius', force: true });
  assert.equal(calls, 2);

  // concurrent calls share one request
  calls = 0;
  release = () => {};
  const p1 = service.getWeather({ location: 'Paris', units: 'celsius' });
  const p2 = service.getWeather({ location: 'Paris', units: 'celsius' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls, 1);
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.data.tempC, 10);
  assert.equal(r2.data.tempC, 10);
  assert.equal(calls, 1);
  release = null;

  // stale cache fallback when network fails
  now += 5000;
  shouldFail = true;
  const stale = await service.getWeather({ location: 'Berlin', units: 'celsius' });
  assert.equal(stale.cached, true);
  assert.equal(stale.stale, true);
  assert.ok(stale.error);
  assert.equal(stale.data.tempC, 10);

  // cache pruning to 8 entries
  shouldFail = false;
  for (let i = 0; i < 10; i += 1) {
    now += 1;
    await service.getWeather({ location: `City${i}`, units: 'celsius' });
  }
  const cache = storage.getLocalData().weatherCache;
  assert.ok(Object.keys(cache).length <= 8);
  await service.clearCache();
  assert.equal(Object.keys(storage.getLocalData().weatherCache).length, 0);
  storage.destroy();
});

test('weather service abort signal rejects waiter and cancels underlying when all waiters abort', async () => {
  const backing = new FakeBacking();
  const storage = new StorageService({ raw: new FakeRaw(backing) });
  await storage.init();
  let aborted = false;
  const pendingFetch = (/** @type {string} */ _url, /** @type {any} */ options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        aborted = true;
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      });
      setTimeout(() => resolve({ ok: true, status: 200, json: async () => payload() }), 40);
    });
  const service = new WeatherService({ storage, fetchImpl: pendingFetch });
  const c1 = new AbortController();
  const c2 = new AbortController();
  const p1 = service.getWeather({ location: 'X', signal: c1.signal });
  const p2 = service.getWeather({ location: 'X', signal: c2.signal });
  c1.abort();
  await assert.rejects(
    () => p1,
    (error) => error.code === 'weather.aborted'
  );
  assert.equal(aborted, false);
  const result = await p2;
  assert.equal(result.data.tempC, 10);
  assert.equal(aborted, false);

  const c3 = new AbortController();
  const p3 = service.getWeather({ location: 'Y', signal: c3.signal });
  // Allow the coordinated fetch to start, then abort the only waiter.
  await new Promise((resolve) => setTimeout(resolve, 10));
  c3.abort();
  await assert.rejects(
    () => p3,
    (error) => error.code === 'weather.aborted'
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(aborted, true);

  // Aborting before the fetch starts must reject without issuing a request.
  let lateStarted = false;
  const service2 = new WeatherService({
    storage,
    fetchImpl: async () => {
      lateStarted = true;
      return { ok: true, status: 200, json: async () => payload() };
    }
  });
  const c4 = new AbortController();
  const p4 = service2.getWeather({ location: 'Z', signal: c4.signal });
  c4.abort();
  await assert.rejects(
    () => p4,
    (error) => error.code === 'weather.aborted'
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(lateStarted, false);
  storage.destroy();
});

test('geocoding service validates queries, responses and error paths', async () => {
  assert.deepEqual(await searchLocations('a'), []);
  await assert.rejects(
    () => searchLocations('x'.repeat(101), { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }),
    GeocodingError
  );

  const results = normalizeGeocodingResults({
    results: [
      { name: 'Berlin', latitude: 52.52, longitude: 13.405, country: 'Germany', admin1: 'Berlin' },
      { name: 'Bad' },
      { name: 'Bad2', latitude: 'x', longitude: 1 }
    ]
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].label, 'Berlin, Berlin, Germany');

  let requestedUrl = '';
  let aborted = false;
  const okFetch = async (/** @type {string} */ url) => {
    requestedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({ results: [{ name: 'Paris', latitude: 48.85, longitude: 2.35, country: 'France' }] })
    };
  };
  const found = await searchLocations('Paris', { fetchImpl: okFetch, language: 'fr' });
  assert.equal(found[0].name, 'Paris');
  assert.ok(requestedUrl.startsWith('https://geocoding-api.open-meteo.com/v1/search?name=Paris'));
  assert.ok(requestedUrl.includes('language=en'));

  await assert.rejects(
    () => searchLocations('Paris', { fetchImpl: async () => ({ ok: false, status: 429 }) }),
    (error) => error.code === 'geocoding.http_error'
  );
  await assert.rejects(
    () =>
      searchLocations('Paris', {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => {
            throw new Error('bad');
          }
        })
      }),
    (error) => error.code === 'geocoding.invalid_response'
  );
  const ctrl = new AbortController();
  ctrl.abort();
  await assert.rejects(
    () => searchLocations('Paris', { fetchImpl: okFetch, signal: ctrl.signal }),
    (error) => error.code === 'geocoding.aborted'
  );
  const hanging = (/** @type {string} */ _url, /** @type {any} */ options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        aborted = true;
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      });
    });
  await assert.rejects(
    () => searchLocations('Paris', { fetchImpl: hanging, timeoutMs: 15 }),
    (error) => error.code === 'geocoding.timeout'
  );
  assert.equal(aborted, true);
  await assert.rejects(
    () =>
      searchLocations('Paris', {
        fetchImpl: async () => {
          throw new Error('offline');
        }
      }),
    (error) => error.code === 'geocoding.network'
  );
});
