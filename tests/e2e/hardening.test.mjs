import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { launchBrowser, startServer, newAppPage, openPalette, paletteState, openSettings, settingsText, MOCK_WEATHER } from './helpers.mjs';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { deepClone } from '../../src/core/utils.js';

let server;
let browser;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function openServicePage(context) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(server.url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.evaluate(async () => {
    const { StorageService } = await import('./platform/storage.js');
    const service = new StorageService();
    await service.init();
    window.__hardeningService = service;
  });
  return { page, errors };
}

test('real browser tabs preserve concurrent independent config and local-data edits via Web Locks', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const a = await openServicePage(context);
    const b = await openServicePage(context);
    assert.equal(
      await a.page.evaluate(() => Boolean(globalThis.navigator?.locks?.request)),
      true,
      'Web Locks API should be available for cross-tab coordination'
    );
    await Promise.all([
      a.page.evaluate(() =>
        window.__hardeningService.updateConfig((draft) => {
          draft.general.pageTitle = 'Edited Across Tabs';
        })
      ),
      b.page.evaluate(() =>
        window.__hardeningService.updateConfig((draft) => {
          draft.general.language = 'tr';
        })
      )
    ]);
    const config = await a.page.evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.config')));
    assert.equal(config.general.pageTitle, 'Edited Across Tabs');
    assert.equal(config.general.language, 'tr');

    await Promise.all([
      a.page.evaluate(() =>
        window.__hardeningService.updateLocalData((draft) => {
          draft.notes = { text: 'note from tab A', updatedAt: 123 };
        })
      ),
      b.page.evaluate(() =>
        window.__hardeningService.updateLocalData((draft) => {
          draft.stopwatch.elapsedMs = 456;
        })
      ),
      a.page.evaluate(() =>
        window.__hardeningService.updateLocalData((draft) => {
          draft.todos = [{ id: 't1', text: 'task from A', done: false, createdAt: 1 }];
        })
      ),
      b.page.evaluate(() =>
        window.__hardeningService.updateLocalData((draft) => {
          draft.weatherCache = { 'berlin|c': { data: { tempC: 12, tempF: 54, desc: 'Clear', forecast: [] }, fetchedAt: 100 } };
        })
      ),
      a.page.evaluate(() =>
        window.__hardeningService.updateLocalData((draft) => {
          draft.pomodoro.completedFocus = 3;
        })
      )
    ]);
    const local = await b.page.evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.local')));
    assert.equal(local.notes.text, 'note from tab A');
    assert.equal(local.notes.updatedAt, 123);
    assert.equal(local.stopwatch.elapsedMs, 456);
    assert.equal(local.todos[0].text, 'task from A');
    assert.equal(local.weatherCache['berlin|c'].data.tempC, 12);
    assert.equal(local.pomodoro.completedFocus, 3);

    // Ten rapid concurrent edits across both real tabs preserve every entry.
    await Promise.all(
      Array.from({ length: 10 }, (_, index) => {
        const target = index % 2 === 0 ? a.page : b.page;
        return target.evaluate((i) => {
          return window.__hardeningService.updateLocalData((draft) => {
            draft.countdowns = [
              ...draft.countdowns.filter((item) => item.id !== `c${i}`),
              { id: `c${i}`, name: `C${i}`, target: '2027-01-01T00:00:00.000Z' }
            ];
          });
        }, index);
      })
    );
    const afterMany = await a.page.evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.local')));
    assert.equal(afterMany.countdowns.length, 10);
    assert.equal(afterMany.notes.text, 'note from tab A');
    assert.equal(afterMany.stopwatch.elapsedMs, 456);
    assert.equal(afterMany.todos[0].text, 'task from A');
    assert.deepEqual(a.errors, []);
    assert.deepEqual(b.errors, []);
  } finally {
    await context.close();
  }
});

test('five real browser tabs coordinate weather fetch into one request and one cache entry', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const config = deepClone(DEFAULT_CONFIG);
    config.widgets.weather.enabled = true;
    config.widgets.weather.location = 'Berlin';
    config.widgets.weather.units = 'celsius';
    config.privacy.weather = true;
    config.privacy.geocoding = false;
    await context.addInitScript((initialConfig) => {
      if (!localStorage.getItem('betterStart:local:v2.config')) {
        localStorage.setItem('betterStart:local:v2.config', JSON.stringify(initialConfig));
      }
    }, config);
    let weatherRequests = 0;
    let geocodingRequests = 0;
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith('https://wttr.in/')) {
        weatherRequests += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_WEATHER) });
      }
      if (url.startsWith('https://geocoding-api.open-meteo.com/')) {
        geocodingRequests += 1;
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"results":[]}' });
      }
      if (url.startsWith(server.url) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Mock</title>' });
    });
    const pages = await Promise.all(
      Array.from({ length: 5 }, async () => {
        const page = await context.newPage();
        await page.goto(server.url, { waitUntil: 'load' });
        return page;
      })
    );
    await Promise.all(
      pages.map((page) =>
        page.waitForFunction(
          () => {
            const area = document.querySelector('widget-area');
            const widget = area?.shadowRoot?.querySelector('weather-widget');
            return Boolean(widget?.shadowRoot?.textContent.includes('12°C'));
          },
          null,
          { timeout: 8000 }
        )
      )
    );
    assert.equal(weatherRequests, 1);
    assert.equal(geocodingRequests, 0);
    const cache = await pages[0].evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.local')).weatherCache);
    assert.equal(Object.keys(cache).length, 1);
    const configStored = await pages[0].evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.config')));
    assert.equal(JSON.stringify(configStored).includes('12°C'), false);
  } finally {
    await context.close();
  }
});

test('browser restart preserves configuration, page title and local widget data in an isolated profile', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-restart-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, { headless: true, viewport: { width: 1280, height: 720 } });
    let page = context.pages()[0] ?? (await context.newPage());
    await page.goto(server.url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.evaluate(async () => {
      const { StorageService } = await import('./platform/storage.js');
      const service = new StorageService();
      await service.init();
      await service.updateConfig((draft) => {
        draft.general.pageTitle = 'Restart Title';
        draft.widgets.notes.enabled = true;
      });
      await service.updateLocalData((draft) => {
        draft.notes = { text: 'survives restart', updatedAt: 55 };
      });
      service.destroy();
    });
    await page.waitForFunction(() => document.title === 'Restart Title');
    await page.locator('notes-widget textarea').waitFor();
    await page.locator('notes-widget textarea').fill('edited before restart');
    await page.locator('notes-widget textarea').blur();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('betterStart:local:v2.local')).notes.text === 'edited before restart');
    await context.close();
    context = await chromium.launchPersistentContext(profile, { headless: true, viewport: { width: 1280, height: 720 } });
    page = context.pages()[0] ?? (await context.newPage());
    await page.goto(server.url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    assert.equal(await page.title(), 'Restart Title');
    await page.locator('notes-widget textarea').waitFor();
    assert.equal(await page.locator('notes-widget textarea').inputValue(), 'edited before restart');
  } finally {
    await context?.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
});

test('offline mode keeps local utilities and command previews working without network', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await context.setOffline(true);
    const input = await openPalette(page, '=125 * 1.19');
    let state = await paletteState(page);
    assert.match(state.preview, /148\.75/);
    await input.fill('10 km to miles');
    await page.waitForTimeout(40);
    state = await paletteState(page);
    assert.match(state.preview, /6\.2137/);
    await input.fill('g/omerdduran');
    await page.waitForTimeout(40);
    state = await paletteState(page);
    assert.match(state.preview, /github\.com\/omerdduran/);
    assert.deepEqual(errors, []);
    await context.setOffline(false);
  } finally {
    await context.close();
  }
});

test('standalone build works from a subdirectory with a read-only deployment config', async () => {
  const webRoot = path.resolve('dist/web');
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png'
  };
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url ?? '');
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!url.pathname.startsWith('/start/')) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    let relative = url.pathname.slice('/start/'.length);
    if (!relative) relative = 'index.html';
    const filePath = path.resolve(webRoot, relative);
    if (!filePath.startsWith(webRoot + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': mime[path.extname(filePath)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(filePath));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}/start/?config=./better-start-config.example.json`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    assert.equal(await page.locator('command-grid a.command').count(), 8);
    await openSettings(page, 'general');
    assert.match(await settingsText(page), /Managed configuration/i);
    const titleInput = page.locator('settings-panel input[type="text"]').first();
    assert.equal(await titleInput.isDisabled(), true);
    await page.evaluate(() => document.querySelector('settings-panel').close());
    const input = await openPalette(page, '~nord');
    await input.press('Enter');
    await page.waitForTimeout(80);
    const state = await paletteState(page);
    assert.match(state.status, /read-only/i);
    assert.equal(
      requests.every((url) => url.startsWith('/start/')),
      true
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('configuration import cannot silently enable sync or network features from the UI', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-import-'));
  try {
    await openSettings(page, 'data');
    const imported = deepClone(DEFAULT_CONFIG);
    imported.general.pageTitle = 'Sanitized Import';
    imported.privacy.sync = true;
    imported.privacy.weather = true;
    imported.privacy.geocoding = true;
    imported.widgets.weather.enabled = true;
    const filePath = path.join(dir, 'import.json');
    fs.writeFileSync(filePath, JSON.stringify(imported, null, 2));
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('settings-panel').locator('button', { hasText: 'Choose JSON file' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles(filePath);
    const panel = page.locator('settings-panel');
    await panel.locator('dialog.confirm-dialog[open]').waitFor();
    await panel.locator('dialog.confirm-dialog button.primary, dialog.confirm-dialog button.danger').last().click();
    await page.waitForFunction(() => {
      const cfg = JSON.parse(localStorage.getItem('betterStart:local:v2.config') ?? 'null');
      return cfg?.general?.pageTitle === 'Sanitized Import';
    });
    const stored = await page.evaluate(() => ({
      config: JSON.parse(localStorage.getItem('betterStart:local:v2.config')),
      sync: JSON.parse(localStorage.getItem('betterStart:local:v2.sync.manifest') ?? 'null'),
      meta: JSON.parse(localStorage.getItem('betterStart:local:v2.meta') ?? 'null'),
      toast: document.querySelector('.toast-region')?.textContent ?? ''
    }));
    assert.equal(stored.config.privacy.sync, false);
    assert.equal(stored.config.privacy.weather, false);
    assert.equal(stored.config.privacy.geocoding, false);
    assert.equal(stored.config.widgets.weather.enabled, false);
    assert.equal(stored.sync, null);
    assert.equal(stored.meta?.backend ?? 'local', 'local');
    assert.equal(await page.locator('weather-widget').count(), 0);
    assert.match(stored.toast, /not enabled by the import/i);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('repeated UI lifecycle stress keeps listeners and memory bounded', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const metrics = async () => {
      const result = await cdp.send('Performance.getMetrics');
      return Object.fromEntries(result.metrics.map((m) => [m.name, m.value]));
    };
    await page.evaluate(async () => {
      const { StorageService } = await import('./platform/storage.js');
      const service = new StorageService();
      await service.init();
      window.__stressService = service;
    });
    // Warm one-time module/panel loading paths before measuring listener growth.
    await openSettings(page, 'widgets');
    await page.evaluate(() => document.querySelector('settings-panel').close());
    const warmInput = await openPalette(page, 'g');
    await warmInput.press('Escape');
    await page.evaluate(async () => {
      await window.__stressService.updateConfig((draft) => {
        draft.widgets.notes.enabled = true;
        draft.widgets.todo.enabled = true;
        draft.widgets.calendar.enabled = true;
      });
    });
    await page.locator('notes-widget').waitFor({ state: 'attached' });
    await page.evaluate(async () => {
      await window.__stressService.updateConfig((draft) => {
        draft.widgets.notes.enabled = false;
        draft.widgets.todo.enabled = false;
        draft.widgets.calendar.enabled = false;
      });
    });
    await page.locator('notes-widget').waitFor({ state: 'detached' });
    await page.waitForTimeout(300);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(80);
    const before = await metrics();
    for (let i = 0; i < 10; i += 1) {
      await page.evaluate(
        async (enabled) => {
          await window.__stressService.updateConfig((draft) => {
            draft.widgets.notes.enabled = enabled;
            draft.widgets.todo.enabled = enabled;
            draft.widgets.calendar.enabled = enabled;
            draft.appearance.palette = enabled ? 'nord' : 'better-start-light';
          });
        },
        i % 2 === 0
      );
      if (i % 2 === 0) {
        await page.locator('notes-widget').waitFor({ state: 'attached' });
        await page.locator('todo-widget').waitFor({ state: 'attached' });
      } else {
        await page.locator('notes-widget').waitFor({ state: 'detached' });
        await page.locator('todo-widget').waitFor({ state: 'detached' });
      }
      if (i < 5) {
        await openSettings(page, 'widgets');
        await page.evaluate(() => document.querySelector('settings-panel').close());
      }
      if (i < 5) {
        const input = await openPalette(page, 'g');
        await input.press('Escape');
      }
    }
    // Ensure final state removes all dynamic widgets.
    await page.evaluate(async () => {
      await window.__stressService.updateConfig((draft) => {
        draft.widgets.notes.enabled = false;
        draft.widgets.todo.enabled = false;
        draft.widgets.calendar.enabled = false;
      });
    });
    await page.locator('notes-widget').waitFor({ state: 'detached' });
    await page.waitForTimeout(400);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(100);
    const after = await metrics();
    const result = {
      generatedAt: new Date().toISOString(),
      iterations: 10,
      jsHeapUsedDeltaBytes: Math.round((after.JSHeapUsedSize ?? 0) - (before.JSHeapUsedSize ?? 0)),
      listenersDelta: Math.round((after.JSEventListeners ?? 0) - (before.JSEventListeners ?? 0)),
      nodesDelta: Math.round((after.Nodes ?? 0) - (before.Nodes ?? 0)),
      pageErrors: errors
    };
    fs.mkdirSync('artifacts/reports', { recursive: true });
    fs.writeFileSync('artifacts/reports/lifecycle-stress.json', JSON.stringify(result, null, 2) + '\n');
    assert.equal(errors.length, 0);
    assert.ok(result.listenersDelta <= 25, 'listener count should remain bounded after repeated mounts/unmounts');
    assert.ok(result.jsHeapUsedDeltaBytes < 8 * 1024 * 1024, 'heap growth should remain bounded');
  } finally {
    await context.close();
  }
});
