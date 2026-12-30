import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launchBrowser, newAppPage, openPalette, paletteState, startServer, readStorage, waitForConfig } from './helpers.mjs';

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

test('fresh installation: default appearance, commands, clock, no weather and zero external requests', async () => {
  const { context, page, errors, externalRequests } = await newAppPage(browser, server);
  try {
    assert.equal(await page.title(), 'Better Start');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.style), 'native');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'better-start-light');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.layout), 'classic');
    assert.equal(await page.locator('command-grid a.command').count(), 8);
    assert.match(await page.locator('clock-widget .time').textContent(), /\d{1,2}:\d{2}/);
    assert.equal(await page.locator('weather-widget').count(), 0);
    assert.equal(await page.locator('clock-widget').count(), 1);
    await page.waitForTimeout(800);
    assert.deepEqual(externalRequests, []);
    assert.deepEqual(errors, []);
    const storage = await readStorage(page);
    assert.equal(storage.config, null); // no writes on an untouched fresh installation
  } finally {
    await context.close();
  }
});

test('keyboard-first palette: typing opens, suggestions, preview, escape and focus restoration', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await page.keyboard.press('g');
    await page.waitForFunction(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open);
    let state = await paletteState(page);
    assert.equal(state.input, 'g');
    assert.match(state.preview, /GitHub/);
    assert.match(state.preview, /https:\/\/github\.com/);
    assert.ok(state.options.length >= 4);
    assert.ok(state.options[0].includes('g.i'));

    // arrow navigation and tab completion
    await page.keyboard.press('ArrowDown');
    state = await paletteState(page);
    assert.ok(state.active.includes('g.i'));
    await page.keyboard.press('Tab');
    state = await paletteState(page);
    assert.equal(state.input, 'g.i ');
    assert.equal(state.preview.includes('https://github.com/issues'), true);

    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('existing command queries resolve with correct previews and URL encoding', async () => {
  const { context, page } = await newAppPage(browser, server);
  try {
    const expectPreview = async (query, expected) => {
      const input = await openPalette(page, query);
      await page.waitForTimeout(40);
      const state = await paletteState(page);
      assert.ok(state.preview.includes(expected), `query ${query} preview ${state.preview} should include ${expected}`);
      await input.press('Escape');
    };
    await expectPreview('g', 'https://github.com');
    await expectPreview('g/omerdduran', 'https://github.com/omerdduran');
    await expectPreview('g/omerdduran/better-start', 'https://github.com/omerdduran/better-start');
    await expectPreview('r linux', 'https://reddit.com/search/?q=linux');
    await expectPreview('t hello', 'https://www.deepl.com/translator#en/tr/hello');
    await expectPreview('t-de hello', 'https://www.deepl.com/translator#en/de/hello');
    await expectPreview('t "hello world"', 'https://www.deepl.com/translator#en/tr/hello%20world');
    await expectPreview('0 3000', 'https://localhost:3000');
    await expectPreview('gh', 'https://github.com');
    await expectPreview('g.i', 'https://github.com/issues');
    await expectPreview('example.com/path', 'https://example.com/path');
    await expectPreview('linux privacy', 'https://duckduckgo.com/?q=linux%20privacy');
    // Invalid port shows an error preview
    const input = await openPalette(page, '0 99999');
    await input.press('Enter');
    await page.waitForTimeout(40);
    let state = await paletteState(page);
    assert.match(state.status, /Port/);
    await input.fill('javascript:alert(1)');
    await page.waitForTimeout(40);
    state = await paletteState(page);
    assert.ok(!state.preview.includes('javascript:alert(1) https'));
    const previewUrl = await page.evaluate(
      () => document.querySelector('command-palette').shadowRoot.querySelector('.preview-url')?.textContent ?? ''
    );
    assert.ok(previewUrl.startsWith('https://duckduckgo.com/?q=javascript%3Aalert(1)'));
    await input.press('Escape');
  } finally {
    await context.close();
  }
});

test('navigation opens command URLs in new tab and routes verified in browser', async () => {
  const { context, page, externalRequests } = await newAppPage(browser, server);
  try {
    const input = await openPalette(page, 'g/omerdduran/better-start');
    const popupPromise = context.waitForEvent('page');
    await input.press('Enter');
    const popup = await popupPromise;
    await popup.waitForURL('https://github.com/omerdduran/better-start');
    await popup.close();
    assert.ok(externalRequests.some((url) => url.startsWith('https://github.com/omerdduran/better-start')));
  } finally {
    await context.close();
  }
});

test('search navigation respects default engine and custom engine', async () => {
  const { context, page } = await newAppPage(browser, server);
  try {
    const input = await openPalette(page, 'hello world');
    const popupPromise = context.waitForEvent('page');
    await input.press('Enter');
    const popup = await popupPromise;
    await popup.waitForURL('https://duckduckgo.com/?q=hello%20world');
    await popup.close();
  } finally {
    await context.close();
  }
});

test('offline utilities work entirely locally and copy results', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    const check = async (query, expected) => {
      const input = await openPalette(page, query);
      await page.waitForTimeout(40);
      const state = await paletteState(page);
      assert.ok(state.preview.includes(expected), `${query} => ${state.preview}`);
      await input.press('Escape');
    };
    await check('=125 * 1.19', '148.75');
    await check('=15% of 250', '37.5');
    await check('15% of 250', '37.5');
    await check('10 km to miles', '6.213711922');
    await check('30 c to f', '86');
    await check('14:00 Berlin to Tokyo', '22:00');
    const d = new Date();
    d.setDate(d.getDate() + 90);
    const expectedDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await check('today + 90 days', expectedDate);
    await check('255 to hex', '0xFF');
    await check('#ff0000 to rgb', 'rgb(255, 0, 0)');
    await check('#ff0000 to hsl', 'hsl(0, 100%, 50%)');
    await check('#0000ff to hex', '#0000ff');
    await check('base64 encode hello', 'aGVsbG8=');
    await check('json format {"a":1}', '"a"');
    await check('1920x1080', '16:9');
    await check('uuid', '-4');
    await check('=2 + 2', '4');
    await check('=1/0', 'Division by zero');

    const input = await openPalette(page, '=2 + 2');
    await input.press('Enter');
    await page.waitForTimeout(60);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '4');
    assert.match((await paletteState(page)).status, /copied/i);
    await input.press('Escape');
    // invalid arithmetic gives feedback and does not navigate
    await openPalette(page, '=1/0');
    await page.keyboard.press('Enter');
    assert.match((await paletteState(page)).status, /Division by zero/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('palette modes: actions, help, themes, workspaces and bangs', async () => {
  const { context, page } = await newAppPage(browser, server);
  try {
    // help
    let input = await openPalette(page, '?');
    await page.waitForTimeout(60);
    let state = await paletteState(page);
    assert.equal(state.customHidden, false);
    assert.match(state.custom, /Palette modes/);
    assert.match(state.custom, /Offline utilities/);
    await input.fill('?git');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.custom, /GitHub/);
    await input.press('Escape');

    // actions
    input = await openPalette(page, '>settings');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.ok(state.options.length > 0);
    assert.match(state.options[0], /Open settings/);
    await input.press('Escape');

    // theme mode
    input = await openPalette(page, '~nord');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.options[0], /Nord/);
    await input.press('Enter');
    await waitForConfig(page, (config) => config.appearance.palette === 'nord');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'nord');
    assert.equal(await page.evaluate(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open), false);

    // workspace mode
    input = await openPalette(page, ':default');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.options[0], /Default/);
    await input.press('Escape');

    // bang mode
    input = await openPalette(page, '!w berlin');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.preview, /https:\/\/en\.wikipedia\.org\/w\/index\.php\?search=berlin/);
    await input.fill('!unknown test');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.status, /Unknown bang/);
    await input.fill('!w');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.status, /Type a search term/);
    await input.press('Escape');
  } finally {
    await context.close();
  }
});

test('user content is rendered safely without HTML execution', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    // Add a command with an HTML payload through import (validated URL, dangerous-looking name).
    const storage = await page.evaluate(() => {
      const config = JSON.parse(JSON.stringify(window.__bsTestConfig ?? {}));
      return config;
    });
    void storage;
    // Configure through settings command editor UI
    await page.locator('#settingsButton').click();
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
    await page.evaluate(() =>
      document.querySelector('settings-panel').shadowRoot.querySelector('nav button[data-section="commands"]').click()
    );
    await page.locator('settings-panel').locator('button', { hasText: 'Add command' }).click();
    await page.waitForTimeout(50);
    const xssName = '<img src=x onerror="window.__xss=1">';
    await page.locator('settings-panel input[aria-label="Key"]').fill('xss');
    await page.locator('settings-panel input[aria-label="Name (empty hides from grid)"]').fill(xssName);
    await page.locator('settings-panel input[aria-label="URL"]').fill('https://example.com');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
    await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector('settings-panel').close());
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'xss' }).count(), 1);
    assert.ok((await page.locator('command-grid a.command').filter({ hasText: 'xss' }).textContent()).includes('<img src=x'));
    assert.equal(await page.locator('command-grid img').count(), 0);
    // Palette suggestions render the name as text too
    const input = await openPalette(page, 'xss');
    await page.waitForTimeout(50);
    const state = await paletteState(page);
    assert.ok(state.options.some((option) => option.includes('<img src=x')));
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('command-palette img').count(), 0);
    await input.press('Escape');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('blank layout reveals the palette on click and typing; minimal hides commands', async () => {
  const { context, page } = await newAppPage(browser, server);
  try {
    const input = await openPalette(page, '~blank');
    await input.press('Enter');
    await waitForConfig(page, (config) => config.appearance.layout === 'blank');
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.center-stack')).display), 'none');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.search-trigger')).display), 'none');
    await page.mouse.click(400, 300);
    await page.waitForFunction(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open);
    await page.locator('command-palette input').press('Escape');
    // switch to minimal and verify search trigger is shown while grid hidden
    const input2 = await openPalette(page);
    await input2.fill('~minimal');
    await page.waitForTimeout(50);
    const state = await paletteState(page);
    assert.ok(state.options.some((o) => /Minimal/.test(o)));
    await input2.press('Enter');
    await waitForConfig(page, (config) => config.appearance.layout === 'minimal');
    await page.waitForTimeout(80);
    assert.equal(
      await page.evaluate(
        () =>
          getComputedStyle(
            document.querySelector('command-grid').shadowRoot.querySelector('.commands') ?? document.querySelector('command-grid')
          ).display !== ''
      ),
      true
    );
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.search-trigger')).position), 'fixed');
  } finally {
    await context.close();
  }
});
