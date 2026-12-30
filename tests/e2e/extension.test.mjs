/* global chrome */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const EXT_DIR = path.resolve('dist/chrome');
const PROFILE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-chrome-'));
let context;
let serviceWorker;
let extensionId;

async function waitForServiceWorker(ctx) {
  if (ctx.serviceWorkers().length) return ctx.serviceWorkers()[0];
  return ctx.waitForEvent('serviceworker', { timeout: 8000 });
}

async function openExtensionPage(target = 'index.html') {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/${target}`, { waitUntil: 'load' });
  return page;
}

async function openSettingsOn(page, section) {
  const open = await page.evaluate(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
  if (!open) {
    await page.locator('#settingsButton').click();
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
  }
  if (section) {
    await page.evaluate(
      (id) => document.querySelector('settings-panel').shadowRoot.querySelector(`nav button[data-section="${id}"]`).click(),
      section
    );
    await page.waitForTimeout(60);
  }
}

async function confirm(page) {
  const panel = page.locator('settings-panel');
  await panel.locator('dialog.confirm-dialog[open]').waitFor({ timeout: 3000 });
  await panel.locator('dialog.confirm-dialog button.primary, dialog.confirm-dialog button.danger').last().click();
  await page.waitForTimeout(100);
}

before(async () => {
  assert.equal(fs.existsSync(path.join(EXT_DIR, 'manifest.json')), true, 'dist/chrome must be built before extension tests');
  context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 720 },
    args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`]
  });
  serviceWorker = await waitForServiceWorker(context);
  extensionId = new URL(serviceWorker.url()).host;
});

after(async () => {
  await context?.close();
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
});

test('Chrome extension loads MV3 package, registers omnibox handlers and uses local storage by default', async () => {
  const manifest = await serviceWorker.evaluate(() => chrome.runtime.getManifest());
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, '2.0.0');
  assert.equal(manifest.omnibox.keyword, 'bs');
  assert.deepEqual(manifest.permissions.slice().sort(), ['search', 'storage']);
  assert.deepEqual(manifest.optional_permissions.slice().sort(), ['bookmarks', 'tabs']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.background.type, 'module');
  assert.equal(manifest.content_security_policy.extension_pages.includes("script-src 'self'"), true);

  const page = await openExtensionPage();
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');

  const listeners = await serviceWorker.evaluate(() => ({
    changed: chrome.omnibox.onInputChanged.hasListeners(),
    entered: chrome.omnibox.onInputEntered.hasListeners()
  }));
  assert.equal(listeners.changed, true);
  assert.equal(listeners.entered, true);

  // Exercise the real background command engine module inside the extension page
  const suggestions = await page.evaluate(async () => {
    const mod = await import('./background.js');
    const output = [];
    await mod.handleInputChanged('g/omerdduran', (items) => output.push(...items));
    const second = [];
    await mod.handleInputChanged('nix firefox', (items) => second.push(...items));
    const third = [];
    await mod.handleInputChanged('>settings', (items) => third.push(...items));
    return { first: output, second, third };
  });
  assert.equal(suggestions.first.length, 1);
  assert.equal(suggestions.first[0].content, 'g/omerdduran');
  assert.match(suggestions.first[0].description, /https:\/\/github\.com\/omerdduran/);
  assert.match(suggestions.second[0].description, /browser default/i);
  assert.equal(suggestions.second[0].description.includes('duckduckgo.com'), false);
  assert.equal(suggestions.third.length, 1);

  assert.equal(await page.title(), 'Better Start');
  assert.equal(await page.locator('command-grid a.command').count(), 8);
  assert.equal(await page.locator('weather-widget').count(), 0);
  const local = await page.evaluate(() => chrome.storage.local.get(null));
  assert.equal(local['v2.config'], undefined); // untouched fresh install writes nothing
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('betterStart:local:v2'))), false);
  await page.close();
});

test('Chrome new tab override focuses page content; disabling focusPage falls back to iframe', async () => {
  const external = [];
  context.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith('http://127.0.0.1')) external.push(url);
  });

  // New tab override with default focusPage=true: creates a focused extension page and removes original tab.
  const opener = await context.newPage();
  await opener.goto('chrome://newtab/').catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 900));
  let indexPage = context.pages().find((p) => p.url().startsWith(`chrome-extension://${extensionId}/index.html`));
  assert.ok(indexPage, 'new tab override should open index.html');
  await indexPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  assert.equal(await indexPage.locator('command-grid a.command').count(), 8);
  assert.equal(external.length, 0);

  // Open settings and change title; confirm extension storage is used and local snapshot updated
  await openSettingsOn(indexPage, 'general');
  const titleInput = indexPage.locator('settings-panel .setting-row', { hasText: 'Page title' }).locator('input');
  await titleInput.fill('Extension Title');
  await titleInput.blur();
  await indexPage.waitForTimeout(200);
  const stored = await indexPage.evaluate(() => chrome.storage.local.get('v2.config'));
  assert.equal(stored['v2.config'].general.pageTitle, 'Extension Title');
  assert.equal(await indexPage.title(), 'Extension Title');

  // Enable browser sync, verify config moves to chrome.storage.sync, then disable and verify cleanup.
  await indexPage.evaluate(() =>
    document.querySelector('settings-panel').shadowRoot.querySelector('nav button[data-section="privacy"]').click()
  );
  await indexPage.waitForTimeout(100);
  const syncButton = indexPage
    .locator('settings-panel .setting-row', { hasText: 'Synchronize configuration' })
    .locator('button', { hasText: 'Enable' });
  assert.equal(await syncButton.isEnabled(), true);
  await syncButton.click();
  await confirm(indexPage);
  await indexPage.waitForTimeout(250);
  const syncState = await indexPage.evaluate(async () => ({
    syncAll: await chrome.storage.sync.get(null),
    local: await chrome.storage.local.get('v2.config'),
    meta: await chrome.storage.local.get('v2.meta')
  }));
  assert.equal(syncState.syncAll['v2.config'], undefined);
  assert.ok(syncState.syncAll['v2.sync.manifest'], 'sync configuration should use a committed manifest');
  assert.ok(Object.keys(syncState.syncAll).some((key) => key.startsWith('v2.sync.chunk.')));
  const syncChunkBytes = Object.entries(syncState.syncAll)
    .filter(([key]) => key.startsWith('v2.sync.'))
    .map(([key, value]) => new TextEncoder().encode(key).length + new TextEncoder().encode(JSON.stringify(value)).length);
  assert.equal(
    syncChunkBytes.every((bytes) => bytes <= 8192),
    true
  );
  assert.equal(syncState.local['v2.config'], undefined);
  assert.equal(syncState.meta['v2.meta'].backend, 'sync');
  await indexPage
    .locator('settings-panel .setting-row', { hasText: 'Synchronize configuration' })
    .locator('button', { hasText: 'Disable' })
    .click();
  await indexPage.waitForTimeout(250);
  const localState = await indexPage.evaluate(async () => ({
    syncAll: await chrome.storage.sync.get(null),
    local: await chrome.storage.local.get('v2.config')
  }));
  assert.equal(localState.syncAll['v2.config'], undefined);
  assert.equal(localState.syncAll['v2.sync.manifest'], undefined);
  assert.equal(localState.local['v2.config'].general.pageTitle, 'Extension Title');

  // Disable focusPage: newtab.html must remain open and embed index.html in an iframe
  await indexPage.evaluate(() =>
    document.querySelector('settings-panel').shadowRoot.querySelector('nav button[data-section="general"]').click()
  );
  await indexPage.waitForTimeout(80);
  const focusRow = indexPage.locator('settings-panel .setting-row', { hasText: 'Focus page instead of address bar' });
  await focusRow.locator('input[type="checkbox"]').uncheck();
  await indexPage.waitForTimeout(200);
  const pref = await indexPage.evaluate(async () => (await chrome.storage.local.get('v2.config'))['v2.config'].general.focusPage);
  assert.equal(pref, false);
  const newtabPage = await openExtensionPage('newtab.html');
  await newtabPage.waitForTimeout(600);
  assert.equal(newtabPage.url(), `chrome-extension://${extensionId}/newtab.html`);
  assert.equal(await newtabPage.locator('iframe').count(), 1);
  const frame = newtabPage.frames().find((f) => f.url().includes('/index.html'));
  assert.ok(frame, 'iframe should load index.html');
  await frame.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  assert.equal(await frame.locator('command-grid a.command').count(), 8);
  await newtabPage.close();
  await indexPage.close();
});

test('Chrome extension optional permission flow is wired and privacy copy is visible', async () => {
  const page = await openExtensionPage();
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await openSettingsOn(page, 'privacy');
  const text = await page.evaluate(() => document.querySelector('settings-panel').shadowRoot.querySelector('.content').textContent);
  assert.match(text, /open tab titles and URLs/i);
  assert.match(text, /read-only bookmark search/i);
  // Buttons are enabled in extension context
  const tabRow = page.locator('settings-panel .setting-row', { hasText: 'Open tab search' });
  const button = tabRow.locator('button');
  assert.equal(await button.isEnabled(), true);
  assert.match(await button.textContent(), /Enable/);
  // Palette @ mode shows the permission gate instead of an empty/unavailable state in extension context
  await page.evaluate(() => document.querySelector('settings-panel').close());
  const input = page.locator('.search-trigger');
  await input.click();
  await page.locator('command-palette input').fill('@github');
  await page.waitForTimeout(300);
  const panelText = await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('.custom').textContent);
  assert.match(panelText, /Tab search is off|Enable tab search/i);
  await page.keyboard.press('Escape');
  await page.close();
});

test('Chrome general search uses browser Search API for palette and omnibox', async () => {
  const page = await openExtensionPage();
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.evaluate(async () => {
    const mod = await import('./platform/browser.js');
    globalThis.__searchCalls = [];
    mod.browserAdapter.search.query = async (info) => {
      globalThis.__searchCalls.push({ ...info });
    };
  });

  await page.locator('.search-trigger').click();
  const input = page.locator('command-palette input');
  await input.fill('privacy browser');
  await page.waitForTimeout(80);
  const preview = await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('.preview').textContent);
  assert.match(preview, /configured default search engine/i);
  assert.equal(preview.includes('duckduckgo.com'), false);
  assert.equal(preview.includes('google.com'), false);
  await input.press('Enter');
  await page.waitForFunction(() => globalThis.__searchCalls.length === 1);
  const calls = await page.evaluate(() => globalThis.__searchCalls);
  assert.deepEqual(calls, [{ text: 'privacy browser', disposition: 'NEW_TAB' }]);
  assert.equal(await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open), false);

  // Search API failure is explicit and does not fall back to another provider.
  await page.evaluate(async () => {
    const mod = await import('./platform/browser.js');
    mod.browserAdapter.search.query = async () => {
      throw new Error('forced search failure');
    };
  });
  await page.locator('.search-trigger').click();
  await page.locator('command-palette input').fill('another query');
  await page.waitForTimeout(50);
  await page.locator('command-palette input').press('Enter');
  await page.waitForFunction(() =>
    document.querySelector('command-palette').shadowRoot.querySelector('.status').textContent.includes('could not be opened')
  );
  assert.equal(await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open), true);
  await page.keyboard.press('Escape');

  // Settings hides incompatible general-provider controls in extension builds.
  await openSettingsOn(page, 'search');
  const settings = await page.evaluate(() => {
    const root = document.querySelector('settings-panel').shadowRoot;
    return {
      text: root.querySelector('.content').textContent,
      engineSelects: [...root.querySelectorAll('.setting-row')].filter((row) => row.textContent.includes('Default search engine')).length,
      addEngine: [...root.querySelectorAll('button')].filter((button) => button.textContent.includes('Add engine')).length
    };
  });
  assert.match(settings.text, /configured default search engine/i);
  assert.match(settings.text, /preserved but not applied/i);
  assert.equal(settings.engineSelects, 0);
  assert.equal(settings.addEngine, 0);
  await page.evaluate(() => document.querySelector('settings-panel').close());

  // Background omnibox handlers delegate general search to the Search API too.
  const bg = await page.evaluate(async () => {
    const browserMod = await import('./platform/browser.js');
    const calls = [];
    browserMod.browserAdapter.search.query = async (info) => {
      calls.push({ ...info });
    };
    globalThis.__betterStartBackgroundLoader = true;
    const mod = await import('./background.js');
    const suggestions = [];
    await mod.handleInputChanged('plain query', (items) => suggestions.push(...items));
    await mod.handleInputEntered('plain query', 'newBackgroundTab');
    return { suggestions, calls };
  });
  assert.equal(bg.suggestions.length, 1);
  assert.match(bg.suggestions[0].description, /browser default/i);
  assert.equal(bg.suggestions[0].description.includes('duckduckgo.com'), false);
  assert.deepEqual(bg.calls, [{ text: 'plain query', disposition: 'NEW_TAB' }]);
  await page.close();
});

test('Chrome new tab safety: pinned/background fallback, navigation race, failure rollback and rapid tabs', async () => {
  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.remove(['v2.config']);
    await chrome.storage.sync.clear();
  });
  const tabCount = () => serviceWorker.evaluate(() => chrome.tabs.query({}).then((tabs) => tabs.length));
  const waitForTabCount = async (expected, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if ((await tabCount()) === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(await tabCount(), expected);
  };
  const initialCount = await tabCount();
  const initialTabIds = await serviceWorker.evaluate(() => chrome.tabs.query({}).then((tabs) => tabs.map((tab) => tab.id)));

  // Pinned new tab must stay in place and use the iframe fallback.
  const pinned = await serviceWorker.evaluate(() => chrome.tabs.create({ url: 'chrome://newtab/', active: true, pinned: true }));
  await new Promise((resolve) => setTimeout(resolve, 700));
  const pinnedInfo = await serviceWorker.evaluate(
    (id) => chrome.tabs.get(id).then((tab) => ({ pinned: tab.pinned, id: tab.id })),
    pinned.id
  );
  assert.equal(pinnedInfo.pinned, true);
  const pinnedPage = context.pages().find((page) => page.url().startsWith(`chrome-extension://${extensionId}/newtab.html`));
  assert.ok(pinnedPage, 'pinned new tab page should remain');
  await pinnedPage.waitForSelector('iframe', { state: 'attached', timeout: 5000 });
  assert.equal(await tabCount(), initialCount + 1);
  await serviceWorker.evaluate((id) => chrome.tabs.remove(id), pinned.id);
  await waitForTabCount(initialCount);
  await pinnedPage.close().catch(() => {});

  // User navigation while async storage initialization is pending must not
  // remove or overwrite the navigated page, and any created tab is rolled back.
  const navigatePage = await context.newPage();
  await navigatePage.addInitScript(() => {
    const originalGet = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = (...args) =>
      new Promise((resolve) => {
        setTimeout(() => resolve(originalGet(...args)), 500);
      });
  });
  await navigatePage.goto(`chrome-extension://${extensionId}/newtab.html`, { waitUntil: 'commit' });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await navigatePage.goto('data:text/html,<title>User Page</title><h1>User navigated</h1>', { waitUntil: 'load' });
  await new Promise((resolve) => setTimeout(resolve, 750));
  assert.equal(navigatePage.url(), 'data:text/html,<title>User Page</title><h1>User navigated</h1>');
  // context.newPage() itself is one tab; no extra target tab may remain.
  assert.equal(await tabCount(), initialCount + 1);
  await navigatePage.close();

  // Failed tabs.create falls back to the in-place iframe without changing tabs.
  const createFailPage = await context.newPage();
  await createFailPage.addInitScript(() => {
    chrome.tabs.create = async () => {
      throw new Error('forced create failure');
    };
  });
  await createFailPage.goto(`chrome-extension://${extensionId}/newtab.html`, { waitUntil: 'load' });
  await createFailPage.waitForSelector('iframe', { state: 'attached', timeout: 5000 });
  assert.equal(createFailPage.url(), `chrome-extension://${extensionId}/newtab.html`);
  assert.equal(await tabCount(), initialCount + 1);
  await createFailPage.close();

  // Failed removal of the original tab rolls back only the newly created tab
  // and falls back in place, never touching unrelated tabs.
  const removeFailPage = await context.newPage();
  await removeFailPage.addInitScript(() => {
    const originalRemove = chrome.tabs.remove.bind(chrome.tabs);
    let removals = 0;
    chrome.tabs.remove = async (...args) => {
      removals += 1;
      if (removals === 1) throw new Error('forced remove failure');
      return originalRemove(...args);
    };
  });
  await removeFailPage.goto(`chrome-extension://${extensionId}/newtab.html`, { waitUntil: 'load' });
  await removeFailPage.waitForSelector('iframe', { state: 'attached', timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(await tabCount(), initialCount + 1);
  await removeFailPage.close();

  // Background tab must use iframe and never steal focus or create active tabs.
  const bgTab = await serviceWorker.evaluate(() => chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html'), active: false }));
  const bgPage = await (async () => {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      const found = context.pages().find((page) => page.url().includes('/newtab.html') && page !== pinnedPage);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('background newtab page did not open');
  })();
  await bgPage.waitForSelector('iframe', { state: 'attached', timeout: 5000 });
  assert.equal(await tabCount(), initialCount + 1);
  await serviceWorker.evaluate((id) => chrome.tabs.remove(id), bgTab.id);
  await waitForTabCount(initialCount);
  await bgPage.close().catch(() => {});

  // Rapidly opening several active new tabs preserves tab count and never
  // removes unrelated tabs; inactive ones render in place.
  const rapidIds = await serviceWorker.evaluate(() =>
    Promise.all([1, 2, 3].map(() => chrome.tabs.create({ url: 'chrome://newtab/', active: true }).then((tab) => tab.id)))
  );
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(await tabCount(), initialCount + 3);
  const surviving = await serviceWorker.evaluate(
    (ids) =>
      Promise.all(
        ids.map((id) =>
          chrome.tabs
            .get(id)
            .then(() => true)
            .catch(() => false)
        )
      ),
    rapidIds
  );
  assert.equal(surviving.some(Boolean), true, 'at least one rapid tab should remain');
  // Close all tabs created by this test (including focused index replacements).
  await serviceWorker.evaluate(async (keepIds) => {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.filter((tab) => !keepIds.includes(tab.id)).map((tab) => chrome.tabs.remove(tab.id).catch(() => {})));
  }, initialTabIds);
  await waitForTabCount(initialCount);
});

test('Chrome storage.sync chunking handles 100 commands and rejects over-capacity without corrupting the previous generation', async () => {
  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
  });
  const page = await openExtensionPage();
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  const result = await page.evaluate(async () => {
    const { StorageService } = await import('./platform/storage.js');
    const service = new StorageService();
    await service.init();
    const config = service.getConfig();
    for (let i = 0; i < 100; i += 1) {
      config.commands.custom[`cmd${i}`] = { name: `Command ${i}`, url: `https://example.com/${i}` };
    }
    config.general.pageTitle = 'Synced 100';
    await service.saveConfig(config);
    await service.setSyncEnabled(true);
    const all = await chrome.storage.sync.get(null);
    const manifest = all['v2.sync.manifest'];
    const sizes = Object.entries(all).map(
      ([key, value]) => new TextEncoder().encode(key).length + new TextEncoder().encode(JSON.stringify(value)).length
    );
    const reader = new StorageService();
    const state = await reader.init();
    const big = service.getConfig();
    for (const command of Object.values(big.commands.custom)) {
      command.url = `https://example.com/${'x'.repeat(1500)}`;
    }
    let errorCode = '';
    try {
      await service.saveConfig(big);
    } catch (error) {
      errorCode = error.code;
    }
    const afterManifest = (await chrome.storage.sync.get('v2.sync.manifest'))['v2.sync.manifest'];
    service.destroy();
    reader.destroy();
    return {
      count: Object.keys(state.config.commands.custom).length,
      backend: state.status.backend,
      chunks: manifest?.chunks ?? 0,
      maxItemBytes: Math.max(...sizes),
      totalBytes: sizes.reduce((sum, bytes) => sum + bytes, 0),
      errorCode,
      manifestUnchanged: JSON.stringify(afterManifest) === JSON.stringify(manifest),
      legacySingleDocument: all['v2.config'] !== undefined
    };
  });
  assert.equal(result.count, 100);
  assert.equal(result.backend, 'sync');
  assert.ok(result.chunks >= 2);
  assert.ok(result.maxItemBytes <= 8192, `max item ${result.maxItemBytes}`);
  assert.ok(result.totalBytes <= 102400, `total ${result.totalBytes}`);
  assert.equal(result.legacySingleDocument, false);
  assert.equal(result.errorCode, 'storage.sync_capacity');
  assert.equal(result.manifestUnchanged, true);
  await page.close();
});

test('Chrome extension multi-page crash recovery and authoritative backend selection use real chrome.storage and Web Locks', async () => {
  const openStoragePage = async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/manifest.json`, { waitUntil: 'load' });
    return page;
  };
  const installService = (page, name, options = {}) =>
    page.evaluate(
      async ({ name, suppressEvents, crashOnCommit }) => {
        const { StorageService } = await import('./platform/storage.js');
        let crashed = false;
        let triggered = false;
        const raw = {
          isExtension: true,
          platform: 'chrome',
          storage: {
            get: (area, keys) => chrome.storage[area].get(keys),
            set: async (area, items) => {
              if (crashed) {
                const error = new Error('simulated process termination');
                error.code = 'simulated.crash';
                throw error;
              }
              if (crashOnCommit && !triggered && area === 'local' && items['v2.tx'] && items['v2.tx'].state === 'committed') {
                triggered = true;
                crashed = true;
                const error = new Error('simulated process termination');
                error.code = 'simulated.crash';
                throw error;
              }
              return chrome.storage[area].set(items);
            },
            remove: async (area, keys) => {
              if (crashed) {
                const error = new Error('simulated process termination');
                error.code = 'simulated.crash';
                throw error;
              }
              return chrome.storage[area].remove(keys);
            },
            clear: (area) => chrome.storage[area].clear(),
            onChanged: (callback) => {
              if (suppressEvents) return () => {};
              const listener = (changes, areaName) => {
                const relevant = {};
                for (const [key, value] of Object.entries(changes)) {
                  if (key.startsWith('v2.')) relevant[key] = value;
                }
                if (Object.keys(relevant).length) callback(relevant, areaName);
              };
              chrome.storage.onChanged.addListener(listener);
              return () => chrome.storage.onChanged.removeListener(listener);
            }
          }
        };
        globalThis[name] = new StorageService({ raw });
        await globalThis[name].init();
        return { status: globalThis[name].getStatus(), triggered };
      },
      { name, suppressEvents: options.suppressEvents === true, crashOnCommit: options.crashOnCommit === true }
    );

  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.sync.clear();
  });

  // Phase 1: real interrupted local->sync transaction recovered by another extension page.
  const seedPage = await openStoragePage();
  await installService(seedPage, '__seed', { suppressEvents: true });
  await seedPage.evaluate(async () => {
    const service = globalThis.__seed;
    await service.updateConfig((draft) => {
      draft.general.pageTitle = 'Chrome Local Stable';
    });
    await service.updateLocalData((draft) => {
      draft.notes = { text: 'chrome private note', updatedAt: 77 };
    });
  });
  await seedPage.close();

  const crashPage = await openStoragePage();
  await installService(crashPage, '__crash', { suppressEvents: true, crashOnCommit: true });
  const crashResult = await crashPage.evaluate(async () => {
    const service = globalThis.__crash;
    let errorCode = '';
    try {
      await service.setSyncEnabled(true);
    } catch (error) {
      errorCode = error.code ?? String(error);
    }
    const local = await chrome.storage.local.get(null);
    const sync = await chrome.storage.sync.get(null);
    return {
      errorCode,
      journal: local['v2.tx'],
      meta: local['v2.meta'],
      localConfig: local['v2.config'],
      syncManifest: sync['v2.sync.manifest'],
      syncChunkKeys: Object.keys(sync).filter((key) => key.startsWith('v2.sync.chunk.'))
    };
  });
  assert.equal(crashResult.errorCode, 'storage.rollback_failed');
  assert.equal(crashResult.journal?.state, 'prepared');
  assert.equal(crashResult.meta?.backend, 'sync');
  assert.equal(crashResult.localConfig, undefined);
  assert.ok(crashResult.syncManifest);
  assert.ok(crashResult.syncChunkKeys.length >= 1);
  await crashPage.close();

  const recoverPage = await openStoragePage();
  const recoverInit = await installService(recoverPage, '__recover', { suppressEvents: true });
  assert.equal(recoverInit.status.backend, 'local');
  assert.equal(
    recoverInit.status.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  const recoveredPhysical = await serviceWorker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    sync: await chrome.storage.sync.get(null)
  }));
  assert.equal(recoveredPhysical.local['v2.config'].general.pageTitle, 'Chrome Local Stable');
  assert.equal(recoveredPhysical.local['v2.local'].notes.text, 'chrome private note');
  assert.equal(recoveredPhysical.local['v2.meta']?.backend ?? 'local', 'local');
  assert.equal(recoveredPhysical.local['v2.tx'], undefined);
  assert.deepEqual(
    Object.keys(recoveredPhysical.sync).filter((key) => key.startsWith('v2.')),
    []
  );

  // Phase 2: stale extension page context cannot write into disabled sync storage.
  await recoverPage.evaluate(async () => {
    const service = globalThis.__recover;
    await service.setSyncEnabled(true);
  });
  const stalePage = await openStoragePage();
  const staleInit = await installService(stalePage, '__stale', { suppressEvents: true });
  assert.equal(staleInit.status.backend, 'sync');
  await recoverPage.evaluate(async () => {
    const service = globalThis.__recover;
    await service.setSyncEnabled(false);
    await service.updateConfig((draft) => {
      draft.general.pageTitle = 'Chrome Authoritative Local';
    });
  });
  const staleResult = await stalePage.evaluate(async () => {
    const service = globalThis.__stale;
    const cachedBackend = service.getStatus().backend;
    const imported = service.getConfig();
    imported.general.pageTitle = 'Chrome Stale Import';
    imported.privacy.sync = true;
    const localData = service.getLocalData();
    localData.notes = { text: 'imported private note', updatedAt: 99 };
    const result = await service.replaceConfig(imported, { localData });
    return {
      cachedBackend,
      afterBackend: service.getStatus().backend,
      title: result.config.general.pageTitle,
      sync: result.config.privacy.sync,
      warnings: result.warnings.map((warning) => warning.code)
    };
  });
  assert.equal(staleResult.cachedBackend, 'sync');
  assert.equal(staleResult.afterBackend, 'local');
  assert.equal(staleResult.title, 'Chrome Stale Import');
  assert.equal(staleResult.sync, false);
  assert.equal(staleResult.warnings.includes('import.sync_preserved'), true);
  const stalePhysical = await serviceWorker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    sync: await chrome.storage.sync.get(null)
  }));
  assert.equal(stalePhysical.local['v2.meta'].backend, 'local');
  assert.equal(stalePhysical.local['v2.config'].general.pageTitle, 'Chrome Stale Import');
  assert.equal(stalePhysical.local['v2.config'].privacy.sync, false);
  assert.equal(stalePhysical.local['v2.local'].notes.text, 'imported private note');
  assert.deepEqual(
    Object.keys(stalePhysical.sync).filter((key) => key.startsWith('v2.')),
    []
  );

  // Restart / fresh extension context reads the persisted local import.
  const restartPage = await openStoragePage();
  const restartInit = await installService(restartPage, '__restart', { suppressEvents: true });
  assert.equal(restartInit.status.backend, 'local');
  const restartState = await restartPage.evaluate(() => ({
    title: globalThis.__restart.getConfig().general.pageTitle,
    notes: globalThis.__restart.getLocalData().notes.text
  }));
  assert.equal(restartState.title, 'Chrome Stale Import');
  assert.equal(restartState.notes, 'imported private note');

  // Real multi-page concurrent field edits preserve both independent changes.
  const concurrentA = await openStoragePage();
  const concurrentB = await openStoragePage();
  await installService(concurrentA, '__ca', { suppressEvents: true });
  await installService(concurrentB, '__cb', { suppressEvents: true });
  await Promise.all([
    concurrentA.evaluate(() =>
      globalThis.__ca.updateConfig((draft) => {
        draft.general.pageTitle = 'Chrome Concurrent Title';
      })
    ),
    concurrentB.evaluate(() =>
      globalThis.__cb.updateConfig((draft) => {
        draft.general.language = 'tr';
      })
    )
  ]);
  const concurrentStored = await serviceWorker.evaluate(() => chrome.storage.local.get('v2.config'));
  assert.equal(concurrentStored['v2.config'].general.pageTitle, 'Chrome Concurrent Title');
  assert.equal(concurrentStored['v2.config'].general.language, 'tr');

  for (const page of [recoverPage, stalePage, restartPage, concurrentA, concurrentB]) {
    await page.close();
  }
});
