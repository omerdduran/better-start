#!/usr/bin/env node
/**
 * Firefox extension runtime validation through geckodriver/WebDriver.
 * Requires web-ext/geckodriver available in PATH or GECKODRIVER env, and
 * FIREFOX_BIN pointing at a compatible Firefox binary (or firefox in PATH).
 * Runs headlessly with a unique temporary profile and temporary add-on install;
 * never touches personal profiles.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createZip } from '../../scripts/zip.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const FIREFOX_DIR = path.join(ROOT, 'dist/firefox');
const OUT_DIR = path.join(ROOT, 'artifacts/test-results');
fs.mkdirSync(OUT_DIR, { recursive: true });

function resolveBinary() {
  const explicit = process.env.GECKODRIVER;
  if (explicit) return explicit;
  const which = spawnSync('sh', ['-lc', 'command -v geckodriver'], { encoding: 'utf8' });
  return which.status === 0 ? which.stdout.trim() : '';
}

function resolveFirefox() {
  const explicit = process.env.FIREFOX_BIN;
  if (explicit) return explicit;
  const which = spawnSync('sh', ['-lc', 'command -v firefox'], { encoding: 'utf8' });
  return which.status === 0 ? which.stdout.trim() : '';
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function collectFiles(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, base, out);
    else out.push({ name: path.relative(base, full).replaceAll(path.sep, '/'), data: fs.readFileSync(full) });
  }
  return out;
}

const results = [];
let passed = 0;
function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  results.push({ name, ok, detail });
  if (!ok) throw new Error(`Firefox runtime check failed: ${name}${detail ? ` — ${detail}` : ''}`);
  passed += 1;
  console.log(`PASS ${name}`);
}

async function main() {
  const geckodriver = resolveBinary();
  const firefox = resolveFirefox();
  if (!geckodriver) throw new Error('geckodriver was not found (set GECKODRIVER or run inside a shell providing geckodriver)');
  if (!firefox) throw new Error('Firefox binary was not found (set FIREFOX_BIN or provide firefox in PATH)');
  if (!fs.existsSync(path.join(FIREFOX_DIR, 'manifest.json'))) throw new Error('Run npm run build:firefox before this test');
  if (typeof fetch !== 'function') throw new Error('Node 20+ fetch is required');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-firefox-'));
  const profileDir = path.join(tempDir, 'profile');
  fs.mkdirSync(profileDir);
  const xpiPath = path.join(tempDir, 'better-start.xpi');
  fs.writeFileSync(xpiPath, createZip(collectFiles(FIREFOX_DIR)));
  const port = await freePort();
  const driver = spawn(geckodriver, ['--host', '127.0.0.1', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' }
  });
  driver.stderr.resume();
  const base = `http://127.0.0.1:${port}`;
  let sessionId = '';
  const request = async (method, route, body) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      const message = json?.value?.message ?? JSON.stringify(json);
      throw new Error(`${method} ${route} failed (${response.status}): ${message}`);
    }
    return json?.value;
  };
  const wd = (method, route, body) => request(method, `/session/${sessionId}${route}`, body);
  const execute = (script, args = []) => wd('POST', '/execute/async', { script, args });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  try {
    for (let i = 0; i < 100; i += 1) {
      try {
        await fetch(`${base}/status`);
        break;
      } catch {
        await sleep(100);
      }
    }
    const firefoxCapabilities = {
      alwaysMatch: {
        browserName: 'firefox',
        acceptInsecureCerts: false,
        'moz:firefoxOptions': {
          binary: firefox,
          args: ['-headless', '-profile', profileDir],
          prefs: {
            'browser.shell.checkDefaultBrowser': false,
            'browser.aboutwelcome.enabled': false,
            'datareporting.policy.dataSubmissionEnabled': false,
            'toolkit.telemetry.reportingpolicy.firstRun': false
          }
        }
      }
    };
    const session = await request('POST', '/session', { capabilities: firefoxCapabilities });
    sessionId = session?.sessionId ?? '';
    if (!sessionId) throw new Error('Could not create Firefox WebDriver session');

    const addonId = await wd('POST', '/moz/addon/install', { path: xpiPath, temporary: true });
    check('temporary add-on installs in Firefox', addonId === 'better-startpage@omerduran.dev', String(addonId));

    await wd('POST', '/moz/context', { context: 'chrome' });
    const policy = await wd('POST', '/execute/sync', {
      script: `
        const policy = WebExtensionPolicy.getByID('better-startpage@omerduran.dev');
        return {
          uuid: policy?.mozExtensionHostname ?? '',
          overrides: policy?.extension?.manifest?.chrome_url_overrides ?? null
        };
      `,
      args: []
    });
    check('Firefox extension identity preserved', addonId === 'better-startpage@omerduran.dev');
    check(
      'Firefox registers new-tab override',
      Boolean(policy.uuid) && policy.overrides?.newtab === `moz-extension://${policy.uuid}/newtab.html`,
      JSON.stringify(policy)
    );
    await wd('POST', '/moz/context', { context: 'content' });
    const extensionBase = `moz-extension://${policy.uuid}`;
    await wd('POST', '/url', { url: `${extensionBase}/index.html` });
    const pageState = await execute(`
      const done = arguments[arguments.length - 1];
      const check = () => {
        const grid = document.querySelector('command-grid');
        const links = grid?.shadowRoot ? grid.shadowRoot.querySelectorAll('a.command').length : 0;
        if (document.documentElement.dataset.ready === 'true' && links > 0) {
          done({
            title: document.title,
            links,
            palette: document.documentElement.dataset.palette,
            style: document.documentElement.dataset.style,
            layout: document.documentElement.dataset.layout
          });
        } else setTimeout(check, 100);
      };
      check();
    `);
    check(
      'Firefox extension start page renders commands',
      pageState.links === 8 && pageState.title === 'Better Start',
      JSON.stringify(pageState)
    );
    check(
      'Firefox start page applies default appearance',
      pageState.palette === 'better-start-light' && pageState.layout === 'classic',
      JSON.stringify(pageState)
    );

    const manifest = await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        const m = browser.runtime.getManifest();
        const all = await browser.storage.local.get(null);
        done({
          permissions: m.permissions,
          optional: m.optional_permissions,
          dataCollection: m.browser_specific_settings?.gecko?.data_collection_permissions ?? null,
          geckoId: m.browser_specific_settings?.gecko?.id,
          storageKeys: Object.keys(all),
          searchApi: typeof browser.search?.query,
          allPermissions: typeof browser.permissions?.getAll === 'function'
        });
      })().catch((error) => done({ error: String(error) }));
    `);
    check(
      'Firefox manifest has minimal permissions and search API',
      JSON.stringify(manifest.permissions?.slice().sort()) === JSON.stringify(['search', 'storage']),
      JSON.stringify(manifest)
    );
    check(
      'Firefox manifest optional permissions are tabs/bookmarks',
      JSON.stringify(manifest.optional?.slice().sort()) === JSON.stringify(['bookmarks', 'tabs']),
      JSON.stringify(manifest)
    );
    check(
      'Firefox data collection declaration is optional-only',
      JSON.stringify(manifest.dataCollection?.required) === JSON.stringify(['none']) &&
        JSON.stringify(manifest.dataCollection?.optional?.slice().sort()) === JSON.stringify(['locationInfo', 'searchTerms']),
      JSON.stringify(manifest.dataCollection)
    );
    check('Firefox preserves gecko extension id', manifest.geckoId === 'better-startpage@omerduran.dev', String(manifest.geckoId));
    check('Firefox fresh install writes no config/storage keys', manifest.storageKeys.length === 0, JSON.stringify(manifest.storageKeys));
    check('Firefox search API is available', manifest.searchApi === 'function', String(manifest.searchApi));

    // Settings UI and browser-specific search copy runtime check.
    await execute(`
      const done = arguments[arguments.length - 1];
      document.getElementById('settingsButton').click();
      const check = () => {
        const panel = document.querySelector('settings-panel');
        const open = panel?.shadowRoot?.querySelector('dialog')?.open === true;
        if (open) {
          const button = panel.shadowRoot.querySelector('nav button[data-section="search"]');
          button.click();
          setTimeout(() => {
            const root = panel.shadowRoot;
            const engineSelects = [...root.querySelectorAll('.setting-row')].filter((row) => row.textContent.includes('Default search engine')).length;
            done({
              sections: root.querySelectorAll('nav button').length,
              text: root.querySelector('.content').textContent,
              engineSelects
            });
          }, 150);
        } else setTimeout(check, 100);
      };
      check();
    `).then((settings) => {
      check('Firefox settings UI opens all sections', settings.sections === 11, String(settings.sections));
      check(
        'Firefox hides provider selector and explains browser default search',
        settings.engineSelects === 0 && /configured default search engine/i.test(settings.text),
        settings.text.slice(0, 180)
      );
    });

    // Legacy v1 migration in real Firefox extension storage.
    await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        await browser.storage.local.set({
          pageTitle: 'Firefox Legacy Migration',
          defaultSearch: 'bing',
          theme: 'catppuccin',
          commandsOrder: ['g', 'r'],
          legacySentinel: 'keep-me'
        });
        done(true);
      })().catch((error) => done({ error: String(error) }));
    `);
    await wd('POST', '/refresh', {});
    await sleep(300);
    const migrated = await execute(`
      const done = arguments[arguments.length - 1];
      const check = () => {
        if (document.documentElement.dataset.ready === 'true') {
          (async () => {
            const data = await browser.storage.local.get(null);
            done({
              title: document.title,
              palette: document.documentElement.dataset.palette,
              hasConfig: Boolean(data['v2.config']),
              sync: data['v2.config']?.privacy?.sync,
              engine: data['v2.config']?.search?.engine,
              meta: data['v2.meta'] ?? null,
              legacySentinel: data.legacySentinel,
              legacyTitle: data.pageTitle,
              legacyKeys: Object.keys(data).sort(),
              configTitle: data['v2.config']?.general?.pageTitle
            });
          })().catch((error) => done({ error: String(error) }));
        } else setTimeout(check, 100);
      };
      check();
    `);
    check(
      'Firefox migrates legacy v1 data into validated v2 config',
      migrated.hasConfig &&
        migrated.title === 'Firefox Legacy Migration' &&
        migrated.palette === 'catppuccin' &&
        migrated.engine === 'bing',
      JSON.stringify(migrated)
    );
    check(
      'Firefox migration keeps local default backend and preserves legacy keys',
      migrated.sync === false &&
        migrated.legacySentinel === 'keep-me' &&
        migrated.legacyTitle === 'Firefox Legacy Migration' &&
        migrated.meta?.migratedFromLegacy === true,
      JSON.stringify(migrated)
    );

    // New tab iframe fallback when focus preference is disabled.
    await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        const data = await browser.storage.local.get('v2.config');
        data['v2.config'].general.focusPage = false;
        await browser.storage.local.set({ 'v2.config': data['v2.config'] });
        done(true);
      })().catch((error) => done({ error: String(error) }));
    `);
    await wd('POST', '/url', { url: `${extensionBase}/newtab.html` });
    const fallback = await execute(`
      const done = arguments[arguments.length - 1];
      const check = () => {
        const frame = document.querySelector('iframe');
        if (frame) {
          done({ href: location.href, frameSrc: frame.getAttribute('src') ?? frame.src });
        } else setTimeout(check, 100);
      };
      check();
    `);
    check(
      'Firefox newtab uses in-place iframe fallback when focus preference is off',
      fallback.frameSrc?.endsWith('/index.html'),
      JSON.stringify(fallback)
    );

    // New tab handoff with default focus preference enabled.
    await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        const data = await browser.storage.local.get('v2.config');
        data['v2.config'].general.focusPage = true;
        await browser.storage.local.set({ 'v2.config': data['v2.config'] });
        done(true);
      })().catch((error) => done({ error: String(error) }));
    `);
    const handlesBefore = await wd('GET', '/window/handles');
    await wd('POST', '/url', { url: `${extensionBase}/newtab.html` });
    let handoff = null;
    for (let i = 0; i < 50; i += 1) {
      await sleep(100);
      try {
        const handles = await wd('GET', '/window/handles');
        for (const handle of handles) {
          if (handlesBefore.includes(handle)) continue;
          await wd('POST', '/window', { handle });
          const url = await wd('GET', '/url');
          if (String(url).startsWith(`${extensionBase}/index.html`)) {
            handoff = { url, handles: handles.length };
            break;
          }
        }
        if (handoff) break;
      } catch {
        // Handle may have been replaced during hand-off; keep polling.
      }
    }
    check('Firefox newtab focus hand-off creates extension page in a new tab', Boolean(handoff?.url), JSON.stringify(handoff));
    check('Firefox optional permissions API exists without cookie permission', manifest.allPermissions === true);

    // Weather remains off by default, then explicit opt-in enables the widget.
    // A fresh local cache entry is pre-populated so the runtime check exercises
    // opt-in gating/display without any external network request.
    await wd('POST', '/url', { url: `${extensionBase}/index.html` });
    const weatherBaseline = await execute(`
      const done = arguments[arguments.length - 1];
      const check = () => {
        if (document.documentElement.dataset.ready === 'true') {
          (async () => {
            const local = await browser.storage.local.get(null);
            done({
              privacyWeather: local['v2.config']?.privacy?.weather,
              widgetEnabled: local['v2.config']?.widgets?.weather?.enabled,
              widgetPresent: Boolean(document.querySelector('widget-area')?.shadowRoot?.querySelector('weather-widget'))
            });
          })().catch((error) => done({ error: String(error) }));
        } else setTimeout(check, 100);
      };
      check();
    `);
    check(
      'Firefox weather is disabled by default with no weather widget',
      weatherBaseline.privacyWeather === false && weatherBaseline.widgetEnabled === false && weatherBaseline.widgetPresent === false,
      JSON.stringify(weatherBaseline)
    );
    await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        try {
          const config = (await browser.storage.local.get('v2.config'))['v2.config'];
          config.privacy.weather = true;
          config.privacy.geocoding = false;
          config.widgets.weather.enabled = true;
          config.widgets.weather.location = 'Berlin';
          config.widgets.weather.units = 'celsius';
          const localData = (await browser.storage.local.get('v2.local'))['v2.local'] ?? {
            schemaVersion: 2, notes: { text: '', updatedAt: 0 }, todos: [], countdowns: [], readingList: []
          };
          localData.weatherCache = {
            'berlin|c': {
              data: { tempC: 12, tempF: 54, desc: 'Partly cloudy', humidity: 65, windKmph: 11, uvIndex: 3, forecast: [] },
              fetchedAt: Date.now()
            }
          };
          await browser.storage.local.set({ 'v2.config': config, 'v2.local': localData });
          done(true);
        } catch (error) {
          done({ error: String(error) });
        }
      })();
    `);
    await wd('POST', '/refresh', {});
    const weatherOptIn = await execute(`
      const done = arguments[arguments.length - 1];
      const wait = (fn, timeout = 5000) => new Promise((resolve, reject) => {
        const start = Date.now();
        const tick = () => {
          let value;
          try { value = fn(); } catch { value = false; }
          if (value) resolve(value);
          else if (Date.now() - start > timeout) reject(new Error('timeout'));
          else setTimeout(tick, 80);
        };
        tick();
      });
      (async () => {
        try {
          await wait(() => document.documentElement.dataset.ready === 'true');
          await wait(() => document.querySelector('widget-area')?.shadowRoot?.querySelector('weather-widget')?.shadowRoot?.textContent.includes('12°C'));
          const widget = document.querySelector('widget-area').shadowRoot.querySelector('weather-widget');
          const widgetText = widget.shadowRoot.textContent;
          const local = await browser.storage.local.get('v2.local');
          const config = (await browser.storage.local.get('v2.config'))['v2.config'];
          config.privacy.weather = false;
          config.widgets.weather.enabled = false;
          await browser.storage.local.set({ 'v2.config': config });
          await wait(() => !document.querySelector('widget-area')?.shadowRoot?.querySelector('weather-widget'));
          return {
            widgetText,
            cacheKeys: Object.keys(local['v2.local']?.weatherCache ?? {}),
            widgetAfterDisable: Boolean(document.querySelector('widget-area')?.shadowRoot?.querySelector('weather-widget'))
          };
        } catch (error) {
          return { error: String(error), stack: error?.stack };
        }
      })().then(done, (error) => done({ error: String(error) }));
    `);
    check(
      'Firefox weather opt-in mounts the cached widget with provider disclosure and disabling removes it',
      !weatherOptIn.error &&
        /12°C/.test(weatherOptIn.widgetText ?? '') &&
        /wttr\.in/.test(weatherOptIn.widgetText ?? '') &&
        weatherOptIn.cacheKeys?.length === 1 &&
        weatherOptIn.widgetAfterDisable === false,
      JSON.stringify(weatherOptIn)
    );

    // Synchronization behavior via the real extension settings UI.
    const syncResult = await execute(`
      const done = arguments[arguments.length - 1];
      (async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const wait = async (fn, timeout = 5000) => {
          const start = Date.now();
          while (Date.now() - start < timeout) {
            let value = false;
            try { value = await fn(); } catch { value = false; }
            if (value) return value;
            await sleep(80);
          }
          throw new Error('timeout');
        };
        try {
          const localBefore = await browser.storage.local.get(null);
          const localData = localBefore['v2.local'] ?? {
            schemaVersion: 2, notes: { text: '', updatedAt: 0 }, todos: [], countdowns: [], readingList: []
          };
          localData.notes = { text: 'firefox local private note', updatedAt: 5 };
          await browser.storage.local.set({ 'v2.local': localData });
          let syncAvailable = false;
          let syncReadError = '';
          try {
            await browser.storage.sync.get(null);
            syncAvailable = true;
          } catch (caught) {
            syncReadError = String(caught);
          }
          const panel = () => document.querySelector('settings-panel');
          const openSettings = async () => {
            if (panel()?.shadowRoot?.querySelector('dialog')?.open === true) return;
            document.getElementById('settingsButton').click();
            await wait(() => panel()?.shadowRoot?.querySelector('dialog')?.open === true);
          };
          const showSection = async (id) => {
            panel().shadowRoot.querySelector('nav button[data-section="' + id + '"]').click();
            await sleep(160);
          };
          await openSettings();
          await showSection('privacy');
          const syncRow = () => [...panel().shadowRoot.querySelectorAll('.setting-row')]
            .find((row) => row.textContent.includes('Synchronize configuration'));
          const initialButton = syncRow()?.querySelector('button');
          const initialUi = {
            buttonText: initialButton?.textContent.trim() ?? '',
            buttonDisabled: Boolean(initialButton?.disabled),
            panelText: panel().shadowRoot.querySelector('.content').textContent
          };
          let switched = false;
          let error = '';
          if (syncAvailable && initialButton && !initialButton.disabled) {
            try {
              initialButton.click();
              await wait(() => panel().shadowRoot.querySelector('dialog.confirm-dialog[open]'));
              const confirm = panel().shadowRoot.querySelector('dialog.confirm-dialog[open]');
              const buttons = [...confirm.querySelectorAll('button')];
              (buttons[buttons.length - 1] ?? confirm.querySelector('button')).click();
              await wait(async () => (await browser.storage.local.get('v2.meta'))['v2.meta']?.backend === 'sync');
              switched = true;
            } catch (caught) {
              error = caught?.code ?? String(caught);
            }
          }
          await sleep(150);
          const localAfterSwitch = await browser.storage.local.get(null);
          let syncAfterSwitch = {};
          try { syncAfterSwitch = await browser.storage.sync.get(null); } catch (caught) { syncAfterSwitch = { __error: String(caught) }; }
          await showSection('general');
          const titleRow = [...panel().shadowRoot.querySelectorAll('.setting-row')]
            .find((row) => row.textContent.includes('Page title'));
          const titleInput = titleRow?.querySelector('input');
          let titleBeforeEdit = localAfterSwitch['v2.config']?.general?.pageTitle ?? '';
          if (switched) {
            const manifestBefore = syncAfterSwitch['v2.sync.manifest']?.generation;
            if (titleInput) {
              titleInput.value = 'Firefox Sync Updated';
              titleInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
            await wait(async () => {
              const sync = await browser.storage.sync.get('v2.sync.manifest');
              return sync['v2.sync.manifest']?.generation && sync['v2.sync.manifest'].generation !== manifestBefore;
            });
          } else if (titleInput) {
            titleInput.value = 'Firefox Local Updated';
            titleInput.dispatchEvent(new Event('change', { bubbles: true }));
            await wait(async () => (await browser.storage.local.get('v2.config'))['v2.config']?.general?.pageTitle === 'Firefox Local Updated');
          }
          await sleep(120);
          const afterEditLocal = await browser.storage.local.get(null);
          let afterEditSync = {};
          try { afterEditSync = await browser.storage.sync.get(null); } catch { afterEditSync = {}; }
          let returned = false;
          if (switched) {
            await showSection('privacy');
            const disableButton = syncRow()?.querySelector('button');
            if (disableButton) {
              disableButton.click();
              await wait(async () => (await browser.storage.local.get('v2.meta'))['v2.meta']?.backend === 'local');
              returned = true;
            }
          }
          await sleep(120);
          const finalLocal = await browser.storage.local.get(null);
          let finalSync = {};
          try { finalSync = await browser.storage.sync.get(null); } catch { finalSync = {}; }
          panel()?.close?.();
          return {
            syncAvailable,
            syncReadError,
            initialUi,
            switched,
            error,
            returned,
            titleBeforeEdit,
            switchMeta: localAfterSwitch['v2.meta']?.backend ?? 'local',
            switchLocalConfigTitle: localAfterSwitch['v2.config']?.general?.pageTitle,
            switchLocalNotes: localAfterSwitch['v2.local']?.notes?.text,
            syncKeysAfterSwitch: Object.keys(syncAfterSwitch),
            syncManifest: Boolean(syncAfterSwitch['v2.sync.manifest']),
            syncChunks: Object.keys(syncAfterSwitch).filter((key) => key.startsWith('v2.sync.chunk.')).length,
            syncPrivateLeak: JSON.stringify(syncAfterSwitch).includes('firefox local private note'),
            afterEditSyncManifest: Boolean(afterEditSync['v2.sync.manifest']),
            afterEditSyncChunks: Object.fromEntries(
              Object.keys(afterEditSync)
                .filter((key) => key.startsWith('v2.sync.chunk.'))
                .map((key) => [key, afterEditSync[key]])
            ),
            afterEditSyncManifestObj: afterEditSync['v2.sync.manifest'] ?? null,
            afterEditSyncPrivateLeak: JSON.stringify(afterEditSync).includes('firefox local private note'),
            afterEditLocalTitle: afterEditLocal['v2.config']?.general?.pageTitle,
            afterEditLocalNotes: afterEditLocal['v2.local']?.notes?.text,
            finalMeta: finalLocal['v2.meta']?.backend ?? 'local',
            finalTitle: finalLocal['v2.config']?.general?.pageTitle,
            finalNotes: finalLocal['v2.local']?.notes?.text,
            finalSyncKeys: Object.keys(finalSync).filter((key) => key.startsWith('v2.')),
            finalSyncPrivateLeak: JSON.stringify(finalSync).includes('firefox local private note')
          };
        } catch (caught) {
          return { error: String(caught), stack: caught?.stack };
        }
      })().then(done, (error) => done({ error: String(error) }));
    `);
    let syncEditedTitle = '';
    if (syncResult.afterEditSyncManifestObj) {
      try {
        const manifest = syncResult.afterEditSyncManifestObj;
        const chunks = syncResult.afterEditSyncChunks ?? {};
        let encoded = '';
        for (let index = 0; index < manifest.chunks; index += 1) {
          encoded += chunks[`v2.sync.chunk.${manifest.generation}.${index}`] ?? '';
        }
        const decoded = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
        syncEditedTitle = decoded?.general?.pageTitle ?? '';
      } catch {
        syncEditedTitle = '';
      }
    }
    const syncUiValid = syncResult.syncAvailable
      ? syncResult.switched &&
        syncResult.returned &&
        syncResult.initialUi?.buttonDisabled === false &&
        /Enable/i.test(syncResult.initialUi?.buttonText ?? '') &&
        syncResult.syncManifest &&
        syncResult.syncChunks >= 1 &&
        syncResult.switchMeta === 'sync' &&
        syncResult.switchLocalConfigTitle == null &&
        syncResult.switchLocalNotes === 'firefox local private note' &&
        syncResult.syncPrivateLeak === false &&
        syncResult.afterEditSyncManifest === true &&
        syncResult.afterEditSyncPrivateLeak === false &&
        syncEditedTitle === 'Firefox Sync Updated' &&
        syncResult.finalMeta === 'local' &&
        syncResult.finalTitle === 'Firefox Sync Updated' &&
        syncResult.finalNotes === 'firefox local private note' &&
        syncResult.finalSyncKeys.length === 0 &&
        syncResult.finalSyncPrivateLeak === false
      : syncResult.switched === false &&
        syncResult.initialUi?.buttonDisabled === true &&
        /not available/i.test(syncResult.initialUi?.panelText ?? '') &&
        syncResult.afterEditLocalTitle === 'Firefox Local Updated' &&
        syncResult.afterEditLocalNotes === 'firefox local private note' &&
        syncResult.finalMeta === 'local' &&
        syncResult.finalTitle === 'Firefox Local Updated' &&
        syncResult.finalSyncKeys.length === 0;
    check(
      'Firefox synchronization switches committed chunks or stays safely local',
      !syncResult.error && syncUiValid,
      JSON.stringify(syncResult)
    );

    // Persisted configuration/local data survive reloading the extension page.
    const persistTitle = syncResult.syncAvailable ? 'Firefox Sync Updated' : 'Firefox Local Updated';
    await wd('POST', '/refresh', {});
    const persisted = await execute(`
      const done = arguments[arguments.length - 1];
      const check = () => {
        if (document.documentElement.dataset.ready === 'true') {
          (async () => {
            const local = await browser.storage.local.get(null);
            done({
              title: document.title,
              storedTitle: local['v2.config']?.general?.pageTitle,
              notes: local['v2.local']?.notes?.text,
              sync: local['v2.config']?.privacy?.sync,
              meta: local['v2.meta']?.backend ?? 'local'
            });
          })().catch((error) => done({ error: String(error) }));
        } else setTimeout(check, 100);
      };
      check();
    `);
    check(
      'Firefox configuration and local data persist across page reload/reopen',
      persisted.storedTitle === persistTitle &&
        persisted.notes === 'firefox local private note' &&
        persisted.sync === false &&
        persisted.meta === 'local',
      JSON.stringify(persisted)
    );

    // Close Firefox and relaunch a fresh WebDriver session using the same
    // profile, reinstalling the temporary add-on from the same package.
    await wd('DELETE', '');
    sessionId = '';
    const restartedSession = await request('POST', '/session', { capabilities: firefoxCapabilities });
    sessionId = restartedSession?.sessionId ?? '';
    if (!sessionId) throw new Error('Could not create restarted Firefox WebDriver session');
    const restartedAddon = await wd('POST', '/moz/addon/install', { path: xpiPath, temporary: true });
    await wd('POST', '/moz/context', { context: 'chrome' });
    const restartedUuid = await wd('POST', '/execute/sync', {
      script: "return WebExtensionPolicy.getByID('better-startpage@omerduran.dev')?.mozExtensionHostname ?? '';",
      args: []
    });
    await wd('POST', '/moz/context', { context: 'content' });
    check(
      'Firefox temporary add-on reinstalls after restart with preserved identity',
      restartedAddon === 'better-startpage@omerduran.dev' && Boolean(restartedUuid)
    );
    await wd('POST', '/url', { url: `moz-extension://${restartedUuid}/index.html` });
    const restartedState = await execute(`
      const done = arguments[arguments.length - 1];
      const wait = (fn, timeout = 6000) => new Promise((resolve, reject) => {
        const start = Date.now();
        const tick = () => {
          let value = false;
          try { value = fn(); } catch { value = false; }
          if (value) resolve(value);
          else if (Date.now() - start > timeout) reject(new Error('timeout'));
          else setTimeout(tick, 100);
        };
        tick();
      });
      (async () => {
        try {
          await wait(() => document.documentElement.dataset.ready === 'true' && document.title !== 'Better Start');
          const local = await browser.storage.local.get(null);
          return {
            documentTitle: document.title,
            storedTitle: local['v2.config']?.general?.pageTitle,
            notes: local['v2.local']?.notes?.text,
            sync: local['v2.config']?.privacy?.sync,
            meta: local['v2.meta']?.backend ?? 'local'
          };
        } catch (error) {
          return { error: String(error) };
        }
      })().then(done, (error) => done({ error: String(error) }));
    `);
    check(
      'Firefox configuration and local data persist across full browser restart',
      !restartedState.error &&
        restartedState.storedTitle === persistTitle &&
        restartedState.documentTitle === persistTitle &&
        restartedState.notes === 'firefox local private note' &&
        restartedState.sync === false &&
        restartedState.meta === 'local',
      JSON.stringify(restartedState)
    );

    await wd('DELETE', '');
  } finally {
    if (sessionId) await fetch(`${base}/session/${sessionId}`, { method: 'DELETE' }).catch(() => {});
    driver.kill('SIGTERM');
    await sleep(100);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    browser: 'Firefox (headless, geckodriver WebDriver)',
    firefoxBinary: firefox,
    geckodriver,
    passed,
    failed: 0,
    results,
    unavailable: [
      'Native Firefox data-collection consent prompt UI cannot be interacted with headlessly',
      'Firefox omnibox dropdown UI is not driven by WebDriver; background/parser behavior is covered by unit/integration tests',
      'Firefox Multi-Account Containers live container-tab runtime is not exercised; container fallback guard is covered by code/static checks and the generic newtab iframe fallback is tested',
      'Firefox Android runtime not available',
      'Firefox temporary-add-on installation/removal warning applies to manual development loads; full restart persistence is checked with the same profile and reinstalled package'
    ]
  };
  fs.writeFileSync(path.join(OUT_DIR, 'firefox-runtime.json'), `${JSON.stringify(summary, null, 2)}\n`);
  fs.writeFileSync(
    path.join(OUT_DIR, 'firefox-runtime.txt'),
    `${results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`).join('\n')}\n`
  );
  console.log(`Firefox runtime checks passed: ${passed}`);
}

main().catch((error) => {
  console.error(error);
  fs.writeFileSync(path.join(OUT_DIR, 'firefox-runtime.txt'), `FAIL ${error?.stack ?? error}\n`);
  process.exit(1);
});
