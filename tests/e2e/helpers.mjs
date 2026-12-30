import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../../scripts/serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const WEB_ROOT = path.join(ROOT, 'dist/web');

export async function startServer(root = WEB_ROOT) {
  const server = createStaticServer(root);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

export async function launchBrowser() {
  return chromium.launch();
}

export async function newAppPage(browser, server, options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 1280, height: 720 },
    colorScheme: options.colorScheme ?? 'light',
    reducedMotion: options.reducedMotion ?? 'no-preference',
    timezoneId: options.timezoneId ?? 'UTC',
    locale: options.locale ?? 'en-US',
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const page = await context.newPage();
  const errors = [];
  const externalRequests = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  context.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(server.url) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });
  // Never send real external requests from tests: mock all off-origin HTTP(S).
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(server.url) || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('chrome-extension://')) {
      return route.continue();
    }
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Mock destination</title>ok' });
  });
  if (options.route) await options.route(page);
  if (options.init) await page.addInitScript(options.init);
  await page.goto(options.path ? `${server.url}${options.path}` : server.url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 5000 });
  return { context, page, errors, externalRequests };
}

export async function openPalette(page, initial = '') {
  const isOpen = await page.evaluate(() => document.querySelector('command-palette')?.shadowRoot?.querySelector('dialog')?.open === true);
  if (!isOpen) {
    const trigger = page.locator('.search-trigger');
    if (await trigger.isVisible().catch(() => false)) await trigger.click();
    else await page.keyboard.press('?');
  }
  await page.waitForFunction(() => document.querySelector('command-palette')?.shadowRoot?.querySelector('dialog')?.open === true);
  const input = page.locator('command-palette input');
  if (initial) {
    await input.fill(initial);
  } else {
    await input.fill('');
  }
  await page.waitForTimeout(30);
  return input;
}

export async function paletteState(page) {
  return page.evaluate(() => {
    const palette = document.querySelector('command-palette');
    const sr = palette.shadowRoot;
    return {
      open: sr.querySelector('dialog').open,
      input: sr.querySelector('input').value,
      preview: sr.querySelector('.preview').textContent,
      previewHidden: sr.querySelector('.preview').hidden,
      custom: sr.querySelector('.custom').textContent,
      customHidden: sr.querySelector('.custom').hidden,
      options: [...sr.querySelectorAll('.option')].map((o) => o.textContent.replace(/\s+/g, ' ').trim()),
      status: sr.querySelector('.status').textContent,
      active: sr.querySelector('.option[aria-selected="true"]')?.textContent ?? ''
    };
  });
}

export async function openSettings(page, section) {
  const open = await page.evaluate(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
  if (!open) {
    await page.locator('#settingsButton').click();
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
  }
  if (section) await showSection(page, section);
}

export async function showSection(page, section) {
  await page.evaluate((id) => {
    const panel = document.querySelector('settings-panel');
    const button = panel.shadowRoot.querySelector(`nav button[data-section="${id}"]`);
    if (button) button.click();
  }, section);
  await page.waitForTimeout(40);
}

export async function settingsText(page) {
  return page.evaluate(() =>
    document.querySelector('settings-panel').shadowRoot.querySelector('.content').textContent.replace(/\s+/g, ' ').trim()
  );
}

export async function closeSettings(page) {
  await page.evaluate(() => {
    const panel = document.querySelector('settings-panel');
    panel.close();
  });
  await page.waitForTimeout(30);
}

export function rowByLabel(page, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page
    .locator('settings-panel .setting-row')
    .filter({ has: page.locator('.setting-label .label', { hasText: new RegExp(`^${escaped}$`) }) });
}

export async function settingRowText(page, label) {
  return page.evaluate((labelText) => {
    const panel = document.querySelector('settings-panel');
    const rows = [...panel.shadowRoot.querySelectorAll('.setting-row')];
    const row = rows.find((r) => r.querySelector('.label')?.textContent.trim() === labelText);
    return row ? row.textContent.replace(/\s+/g, ' ').trim() : null;
  }, label);
}

export async function clickSettingButton(page, text) {
  const panel = page.locator('settings-panel');
  const button = panel.locator('button', { hasText: text }).first();
  await button.click();
  await page.waitForTimeout(60);
}

export async function confirmDialog(page, accept = true) {
  const panel = page.locator('settings-panel');
  await panel.locator('dialog.confirm-dialog[open]').waitFor({ timeout: 3000 });
  if (accept) await panel.locator('dialog.confirm-dialog button.primary, dialog.confirm-dialog button.danger').last().click();
  else await panel.locator('dialog.confirm-dialog button').first().click();
  await page.waitForTimeout(60);
}

export async function readStorage(page) {
  return page.evaluate(() => ({
    config: JSON.parse(localStorage.getItem('betterStart:local:v2.config') ?? 'null'),
    local: JSON.parse(localStorage.getItem('betterStart:local:v2.local') ?? 'null'),
    meta: JSON.parse(localStorage.getItem('betterStart:local:v2.meta') ?? 'null')
  }));
}

export async function waitForConfig(page, predicate, timeout = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const { config } = await readStorage(page);
    if (config && predicate(config)) return config;
    await page.waitForTimeout(50);
  }
  throw new Error('Timed out waiting for config condition');
}

export const MOCK_WEATHER = {
  current_condition: [
    {
      temp_C: '12',
      temp_F: '54',
      weatherDesc: [{ value: 'Partly cloudy' }],
      weatherCode: '116',
      humidity: '65',
      windspeedKmph: '11',
      windspeedMiles: '7',
      uvIndex: '3'
    }
  ],
  nearest_area: [{ areaName: [{ value: 'Berlin' }], country: [{ value: 'Germany' }] }],
  weather: [
    { date: '2026-01-15', avgtempC: '10', avgtempF: '50', mintempC: '6', maxtempC: '13', hourly: [] },
    { date: '2026-01-16', avgtempC: '8', avgtempF: '46', mintempC: '4', maxtempC: '11', hourly: [] },
    { date: '2026-01-17', avgtempC: '7', avgtempF: '45', mintempC: '3', maxtempC: '10', hourly: [] }
  ]
};

export const MOCK_GEOCODING = {
  results: [{ name: 'Berlin', latitude: 52.52, longitude: 13.405, country: 'Germany', admin1: 'Berlin' }]
};
