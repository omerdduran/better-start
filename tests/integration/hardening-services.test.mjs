import test from 'node:test';
import assert from 'node:assert/strict';
import { WeatherService } from '../../src/services/weather.js';
import { StorageService } from '../../src/platform/storage.js';
import { executeGeneralSearch, searchDispositionForMode, usesBrowserDefaultSearch } from '../../src/platform/search.js';
import { resolveQuery } from '../../src/core/commands/parser.js';
import { createRegistry } from '../../src/core/commands/registry.js';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { deepClone } from '../../src/core/utils.js';
import { FakeBacking, FakeRaw } from './fake-storage.mjs';

function weatherPayload(temp = 10) {
  return {
    current_condition: [
      {
        temp_C: String(temp),
        temp_F: String((temp * 9) / 5 + 32),
        weatherDesc: [{ value: 'Clear' }],
        weatherCode: '113',
        humidity: '50',
        windspeedKmph: '10',
        windspeedMiles: '6',
        uvIndex: '3'
      }
    ],
    nearest_area: [{ areaName: [{ value: 'Berlin' }], country: [{ value: 'Germany' }] }],
    weather: []
  };
}

test('P1-02 five concurrent tabs share one weather request via cross-instance coordination', async () => {
  const backing = new FakeBacking();
  const storages = Array.from({ length: 5 }, () => new StorageService({ raw: new FakeRaw(backing) }));
  await Promise.all(storages.map((storage) => storage.init()));
  let calls = 0;
  const services = storages.map((storage) => {
    const service = new WeatherService({
      storage,
      fetchImpl: async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { ok: true, status: 200, json: async () => weatherPayload(12) };
      }
    });
    service._tabId = calls;
    return service;
  });
  const results = await Promise.all(services.map((service) => service.getWeather({ location: 'Berlin', units: 'celsius' })));
  assert.equal(calls, 1);
  assert.equal(
    results.every((result) => result.data.tempC === 12),
    true
  );
  assert.equal(results.filter((result) => result.cached).length, 4);
  const cache = storages[0].getLocalData().weatherCache;
  assert.equal(Object.keys(cache).length, 1);
  for (const service of services) service.cancelAll();
  for (const storage of storages) storage.destroy();
});

test('P1-02 weather cache isolates locations and units and preserves personal data', async () => {
  const backing = new FakeBacking();
  const storage = new StorageService({ raw: new FakeRaw(backing) });
  await storage.init();
  await storage.updateLocalData((draft) => {
    draft.notes = { text: 'do not erase', updatedAt: 7 };
    draft.todos = [{ id: 't1', text: 'keep task', done: false, createdAt: 1 }];
  });
  let calls = 0;
  const service = new WeatherService({
    storage,
    fetchImpl: async (url) => {
      calls += 1;
      return { ok: true, status: 200, json: async () => weatherPayload(url.includes('Paris') ? 18 : 11) };
    }
  });
  const [berlin, paris] = await Promise.all([
    service.getWeather({ location: 'Berlin', units: 'celsius' }),
    service.getWeather({ location: 'Paris', units: 'celsius' })
  ]);
  assert.equal(calls, 2);
  assert.equal(berlin.data.tempC, 11);
  assert.equal(paris.data.tempC, 18);
  const fahrenheit = await service.getWeather({ location: 'Berlin', units: 'fahrenheit' });
  assert.equal(calls, 3);
  assert.equal(fahrenheit.data.tempC, 11);
  const local = storage.getLocalData();
  assert.equal(Object.keys(local.weatherCache).length, 3);
  assert.equal(local.notes.text, 'do not erase');
  assert.equal(local.todos[0].text, 'keep task');
  // Cache clear must not touch personal data either.
  await service.clearCache();
  const afterClear = storage.getLocalData();
  assert.deepEqual(afterClear.weatherCache, {});
  assert.equal(afterClear.notes.text, 'do not erase');
  assert.equal(afterClear.todos[0].text, 'keep task');
  storage.destroy();
});

test('P1-02 aborted leader does not leave permanent lock and next tab retries', async () => {
  const backing = new FakeBacking();
  const storageA = new StorageService({ raw: new FakeRaw(backing) });
  const storageB = new StorageService({ raw: new FakeRaw(backing) });
  await Promise.all([storageA.init(), storageB.init()]);
  let calls = 0;
  const fetchImpl = (/** @type {string} */ _url, /** @type {any} */ options) => {
    calls += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve({ ok: true, status: 200, json: async () => weatherPayload(15) }), 50);
      options.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      });
    });
  };
  const serviceA = new WeatherService({ storage: storageA, fetchImpl });
  const serviceB = new WeatherService({ storage: storageB, fetchImpl });
  const controllerA = new AbortController();
  const pA = serviceA.getWeather({ location: 'Berlin', signal: controllerA.signal });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const pB = serviceB.getWeather({ location: 'Berlin' });
  controllerA.abort();
  await assert.rejects(
    () => pA,
    (error) => error.code === 'weather.aborted'
  );
  const resultB = await pB;
  assert.equal(resultB.data.tempC, 15);
  assert.ok(calls >= 1);
  assert.ok(calls <= 2);
  // Once stored, later tabs use cache without more network calls.
  const before = calls;
  const cached = await serviceA.getWeather({ location: 'Berlin' });
  assert.equal(cached.cached, true);
  assert.equal(calls, before);
  serviceA.cancelAll();
  serviceB.cancelAll();
  storageA.destroy();
  storageB.destroy();
});

test('P0-04 extension general search uses browser default search API, not configured provider URLs', async () => {
  const calls = [];
  const browser = {
    isExtension: true,
    search: {
      async query(info) {
        calls.push(info);
      }
    }
  };
  assert.equal(usesBrowserDefaultSearch(browser), true);
  assert.equal(usesBrowserDefaultSearch({ isExtension: false }), false);
  assert.equal(searchDispositionForMode('current'), 'CURRENT_TAB');
  assert.equal(searchDispositionForMode('newTab'), 'NEW_TAB');
  assert.equal(searchDispositionForMode('background'), 'NEW_TAB');
  const config = deepClone(DEFAULT_CONFIG);
  config.search.engine = 'google';
  const registry = createRegistry(config);
  const query = resolveQuery('privacy browser', { config, registry });
  assert.equal(query.type, 'search');
  const result = await executeGeneralSearch({ browser, config, query: 'privacy browser', resolution: query, mode: 'current' });
  assert.equal(result.ok, true);
  assert.equal(result.via, 'browser-search');
  assert.deepEqual(calls, [{ text: 'privacy browser', disposition: 'CURRENT_TAB' }]);
  assert.equal(calls[0].text.includes('google.com'), false);
  const newTab = await executeGeneralSearch({ browser, config, query: 'hello', resolution: query, mode: 'newTab' });
  assert.equal(newTab.ok, true);
  assert.equal(calls[1].disposition, 'NEW_TAB');
  const background = await executeGeneralSearch({ browser, config, query: 'hello', resolution: query, mode: 'background' });
  assert.equal(background.ok, true);
  assert.equal(background.degraded, true);
  assert.equal(calls[2].disposition, 'NEW_TAB');
  assert.equal(typeof browser.tabs, 'undefined');
});

test('P0-04 browser search API failure returns explicit failure without fallback navigation', async () => {
  let opened = false;
  const browser = {
    isExtension: true,
    search: {
      async query() {
        throw new Error('search unavailable');
      }
    }
  };
  const win = {
    location: {
      set href(value) {
        opened = Boolean(value);
      }
    }
  };
  const result = await executeGeneralSearch({ browser, config: DEFAULT_CONFIG, query: 'test', mode: 'current', win });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'search.failed');
  assert.equal(opened, false);
});

test('P0-04 site-specific commands, bangs, nested commands and URLs bypass general search API', () => {
  const config = deepClone(DEFAULT_CONFIG);
  const registry = createRegistry(config);
  assert.equal(resolveQuery('r linux', { config, registry }).type, 'command-search');
  assert.equal(resolveQuery('g.i', { config, registry }).type, 'command');
  assert.equal(resolveQuery('g/omerdduran', { config, registry }).type, 'path');
  assert.equal(resolveQuery('https://example.com', { config, registry }).type, 'url');
  assert.equal(resolveQuery('!w berlin', { config, registry }).type, 'mode');
  assert.equal(resolveQuery('linux privacy', { config, registry }).type, 'search');
});

test('P0-04 standalone general search still uses configured or custom engine', async () => {
  let openedUrl = '';
  const win = {
    location: {
      set href(value) {
        openedUrl = value;
      }
    }
  };
  const browser = { isExtension: false };
  const config = deepClone(DEFAULT_CONFIG);
  config.search.engine = 'custom';
  config.search.customEngines.custom = { name: 'Custom', template: 'https://search.example/?q={}' };
  const registry = createRegistry(config);
  const resolution = resolveQuery('hello world', { config, registry });
  assert.equal(resolution.url, 'https://search.example/?q=hello%20world');
  const result = await executeGeneralSearch({ browser, config, query: 'hello world', resolution, mode: 'current', win });
  assert.equal(result.ok, true);
  assert.equal(result.via, 'configured-engine');
  assert.equal(openedUrl, 'https://search.example/?q=hello%20world');
});
