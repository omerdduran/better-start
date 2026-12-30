import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  launchBrowser,
  newAppPage,
  openPalette,
  paletteState,
  startServer,
  openSettings,
  showSection,
  settingsText,
  closeSettings,
  confirmDialog,
  readStorage,
  waitForConfig,
  rowByLabel
} from './helpers.mjs';

let server;
let browser;
const FIXTURES = path.resolve('tests/fixtures');
const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-settings-test-'));
const TINY_PNG = path.join(TEST_TMP, 'better-start-tiny.png');

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
  // 1x1 transparent PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  fs.writeFileSync(TINY_PNG, png);
});
after(async () => {
  await browser?.close();
  await server?.close();
  fs.rmSync(TEST_TMP, { recursive: true, force: true });
});

test('settings dialog: sections, search filter, keyboard escape and language switching', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await openSettings(page);
    assert.equal(await page.locator('settings-panel').locator('nav button').count(), 11);
    const generalText = await settingsText(page);
    assert.ok(generalText.includes('General'));
    assert.equal(generalText.includes('null'), false);

    // Search filter within section
    const search = page.locator('settings-panel input[type="search"]');
    await search.fill('page title');
    assert.equal(await page.locator('settings-panel').locator('.setting-row:visible').count(), 1);
    await search.fill('no-such-setting-xyz');
    assert.equal(await page.locator('settings-panel').locator('.no-matches').isVisible(), true);
    await search.fill('');

    // Visit every section and ensure content renders without errors
    for (const section of ['appearance', 'layout', 'commands', 'search', 'workspaces', 'widgets', 'keyboard', 'privacy', 'data', 'about']) {
      await showSection(page, section);
      const text = await settingsText(page);
      assert.ok(text.length > 0);
      assert.equal(text.includes('null'), false, `${section} contains null text`);
    }

    // Language change re-renders settings and page
    await showSection(page, 'general');
    const langSelect = page.locator('settings-panel').locator('.setting-row', { hasText: 'Language' }).locator('select');
    await langSelect.selectOption('tr');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'tr');
    assert.equal(await page.locator('settings-panel h2').textContent(), 'Ayarlar');
    assert.equal((await readStorage(page)).config.general.language, 'tr');
    await page.evaluate(() =>
      document.querySelector('settings-panel').shadowRoot.querySelector('nav button[data-section="general"]').click()
    );
    const langSelect2 = page.locator('settings-panel').locator('.setting-row', { hasText: 'Dil' }).locator('select');
    await langSelect2.selectOption('en');
    await page.waitForTimeout(120);
    assert.equal(await page.locator('settings-panel h2').textContent(), 'Settings');

    // Escape closes dialog and restores focus to settings button
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === false);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'settingsButton');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('command editor: add, validate, edit, duplicate, reorder, workspace scope and restore defaults', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'commands');
    // Add parameterized command
    await page.locator('settings-panel').locator('button', { hasText: 'Add command' }).click();
    await page.locator('settings-panel input[aria-label="Key"]').fill('repo');
    await page.locator('settings-panel input[aria-label="Name (empty hides from grid)"]').fill('Repo');
    await page.locator('settings-panel input[aria-label="URL"]').fill('https://github.com/{1}/{2}');
    assert.match(await page.locator('settings-panel .preview-box').textContent(), /github\.com/);
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
    await page.waitForTimeout(150);
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.commands.custom.repo.url, 'https://github.com/{1}/{2}');
    assert.ok((await settingsText(page)).includes('Repo'));
    await closeSettings(page);

    // Palette resolves parameterized command
    let input = await openPalette(page, 'repo omerdduran better-start');
    await page.waitForTimeout(50);
    let state = await paletteState(page);
    assert.ok(state.preview.includes('https://github.com/omerdduran/better-start'));
    await input.fill('repo omerdduran');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.status, /Missing parameters/);
    await input.press('Escape');
    await openSettings(page, 'commands');

    // Validation: unsafe URL and duplicate custom key
    await page.locator('settings-panel').locator('button', { hasText: 'Add command' }).click();
    await page.locator('settings-panel input[aria-label="Key"]').fill('repo');
    await page.locator('settings-panel input[aria-label="URL"]').fill('https://example.com');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
    await page.waitForTimeout(80);
    assert.match(await page.locator('settings-panel .inline-error[role="alert"]').first().textContent(), /already/);
    await page.locator('settings-panel input[aria-label="Key"]').fill('badurl');
    await page.locator('settings-panel input[aria-label="URL"]').fill('javascript:alert(1)');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
    await page.waitForTimeout(80);
    const badError = await page.locator('settings-panel .inline-error[role="alert"]').first().textContent();
    assert.match(badError, /http/i);
    await page.locator('settings-panel .form-grid').locator('button', { hasText: 'Cancel' }).click();
    await page.waitForTimeout(80);

    // Edit command
    await page.locator('settings-panel .cmd-row', { hasText: 'repo' }).locator('button[aria-label^="Edit:"]').first().click();
    await page.waitForTimeout(80);
    await page.locator('settings-panel input[aria-label="Name (empty hides from grid)"]').fill('Repository');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.commands.custom.repo.name, 'Repository');

    // Duplicate
    await page.locator('settings-panel .cmd-row', { hasText: 'repo' }).locator('button[aria-label^="Duplicate:"]').first().click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.ok(cfg.commands.custom['repo-copy']);
    assert.equal(cfg.commands.custom['repo-copy'].name, 'Repository copy');

    // Reorder: move repo up (order array saved)
    const row = page.locator('settings-panel .cmd-row', { hasText: 'Repository' }).filter({ hasText: 'repo' }).first();
    await row.locator('button[aria-label^="Move up"]').click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.ok(Array.isArray(cfg.commands.order));
    assert.ok(cfg.commands.order.includes('repo'));

    // Delete custom copy
    await page.locator('settings-panel .cmd-row', { hasText: 'repo-copy' }).locator('button[aria-label^="Delete:"]').click();
    await confirmDialog(page, true);
    await page.waitForTimeout(100);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.commands.custom['repo-copy'], undefined);

    // Delete built-in g and verify palette/search behavior
    await page.locator('settings-panel .cmd-row[data-key="g"]').locator('button[aria-label^="Delete:"]').click();
    await confirmDialog(page, true);
    await page.waitForTimeout(100);
    cfg = (await readStorage(page)).config;
    assert.ok(cfg.commands.deleted.includes('g'));
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'GitHub' }).count(), 0);

    // Restore defaults
    await page.locator('settings-panel').locator('button', { hasText: 'Restore default commands' }).click();
    await confirmDialog(page, true);
    await page.waitForTimeout(120);
    cfg = (await readStorage(page)).config;
    assert.deepEqual(cfg.commands.custom, {});
    assert.deepEqual(cfg.commands.deleted, []);
    assert.equal(await page.locator('command-grid a.command').count(), 8);

    // Workspace scope: create workspace, add extra command, hide built-in, verify isolation
    await showSection(page, 'workspaces');
    await page.locator('settings-panel').locator('button', { hasText: 'Add workspace' }).click();
    await page.waitForTimeout(120);
    const created = (await readStorage(page)).config;
    assert.equal(created.workspaces.items.length, 2);
    const wsId = created.workspaces.activeId;
    assert.notEqual(wsId, 'default');
    await showSection(page, 'commands');
    const scopeSelect = page.locator('settings-panel').locator('.setting-row', { hasText: 'Applies to' }).locator('select');
    await scopeSelect.selectOption('workspace');
    await page.waitForTimeout(80);
    await page.locator('settings-panel').locator('button', { hasText: 'Add command' }).click();
    await page.locator('settings-panel input[aria-label="Key"]').fill('devonly');
    await page.locator('settings-panel input[aria-label="Name (empty hides from grid)"]').fill('Dev Only');
    await page.locator('settings-panel input[aria-label="URL"]').fill('https://dev.example');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save workspace override' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    const ws = cfg.workspaces.items.find((w) => w.id === wsId);
    assert.equal(ws.commands.extra.devonly.name, 'Dev Only');
    await page.locator('settings-panel .cmd-row[data-key="a"]').locator('button[aria-label^="Hide in grid for this workspace:"]').click();
    await page.waitForTimeout(120);
    cfg = (await readStorage(page)).config;
    assert.ok(cfg.workspaces.items.find((w) => w.id === wsId).commands.hidden.includes('a'));
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'Chat' }).count(), 0);
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'Dev Only' }).count(), 1);
    // Switch back to default workspace via palette
    await closeSettings(page);
    input = await openPalette(page, ':default');
    await page.waitForTimeout(60);
    await input.press('Enter');
    await waitForConfig(page, (config) => config.workspaces.activeId === 'default');
    await page.waitForTimeout(120);
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'Chat' }).count(), 1);
    assert.equal(await page.locator('command-grid a.command').filter({ hasText: 'Dev Only' }).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('workspaces CRUD, launch groups and palette switching', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'workspaces');
    // Rename active default workspace
    const nameInput = page.locator('settings-panel .workspace-editor input[type="text"]').first();
    await nameInput.fill('Personal');
    await nameInput.blur();
    await page.waitForTimeout(120);
    assert.equal((await readStorage(page)).config.workspaces.items[0].name, 'Personal');

    await page.locator('settings-panel').locator('button', { hasText: 'Add workspace' }).click();
    await page.waitForTimeout(120);
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.workspaces.items.length, 2);
    assert.equal(cfg.workspaces.items[1].name, 'New workspace');
    assert.equal(cfg.workspaces.activeId, cfg.workspaces.items[1].id);

    // Rename new workspace, set layout override, widget override, hidden command
    const wsName = page.locator('settings-panel .workspace-editor input[type="text"]').first();
    await wsName.fill('Development');
    await wsName.blur();
    await page.waitForTimeout(120);
    const layoutRow = rowByLabel(page, 'Layout override');
    await layoutRow.locator('select').selectOption('terminal');
    await page.waitForTimeout(100);
    const clockSelect = page.locator('settings-panel .workspace-editor label', { hasText: 'Clock' }).locator('select');
    await clockSelect.selectOption('off');
    await page.waitForTimeout(100);
    cfg = (await readStorage(page)).config;
    const dev = cfg.workspaces.items.find((w) => w.name === 'Development');
    assert.equal(dev.layout, 'terminal');
    assert.equal(dev.widgets.clock.enabled, false);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.layout), 'terminal');
    assert.equal(await page.locator('clock-widget').count(), 0);

    // Duplicate workspace
    await page.locator('settings-panel').locator('button', { hasText: 'Duplicate workspace' }).click();
    await page.waitForTimeout(120);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.workspaces.items.length, 3);
    assert.ok(cfg.workspaces.items.some((w) => w.name === 'Development copy'));

    // Delete copy
    await page.locator('settings-panel').locator('button', { hasText: 'Delete workspace' }).click();
    await confirmDialog(page, true);
    await page.waitForTimeout(120);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.workspaces.items.length, 2);

    // Switch workspace via palette
    await closeSettings(page);
    let input = await openPalette(page, ':Development');
    await page.waitForTimeout(60);
    let state = await paletteState(page);
    assert.ok(state.options.some((o) => o.includes('Development')));
    await input.press('Enter');
    await waitForConfig(page, (config) => config.workspaces.items.find((w) => w.id === config.workspaces.activeId)?.name === 'Development');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.layout), 'terminal');

    // Launch group creation
    await openSettings(page, 'workspaces');
    await page.locator('settings-panel').locator('button', { hasText: 'Add launch group' }).click();
    await page.waitForTimeout(80);
    const groupForm = page.locator('settings-panel .form-grid').last();
    await groupForm.locator('input[aria-label="Group name"]').fill('Thesis');
    const itemInputs = groupForm.locator('.list-item');
    await itemInputs.nth(0).locator('input[aria-label="Label"]').fill('Portal');
    await itemInputs.nth(0).locator('input[aria-label="URL"]').fill('https://uni.example/portal');
    await groupForm.locator('button', { hasText: 'Add item' }).click();
    await itemInputs.nth(1).locator('input[aria-label="Label"]').fill('Scholar');
    await itemInputs.nth(1).locator('input[aria-label="URL"]').fill('https://scholar.example/search');
    await groupForm.locator('button[type="submit"]', { hasText: 'Save' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.launchGroups.length, 1);
    assert.equal(cfg.launchGroups[0].name, 'Thesis');
    assert.equal(cfg.launchGroups[0].items.length, 2);

    // Palette preview & open group
    await closeSettings(page);
    input = await openPalette(page, 'start thesis');
    await page.waitForTimeout(60);
    state = await paletteState(page);
    assert.match(state.preview, /Thesis/);
    assert.match(state.preview, /https:\/\/uni\.example\/portal/);
    const pagesBefore = context.pages().length;
    await input.press('Enter');
    await page.waitForTimeout(400);
    assert.equal(context.pages().length, pagesBefore + 2);
    for (const p of context.pages()) {
      if (p !== page) await p.close();
    }

    // Restore default workspace
    await openSettings(page, 'workspaces');
    await page.locator('settings-panel').locator('button', { hasText: 'Restore default workspace' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.workspaces.activeId, 'default');
    assert.equal(cfg.workspaces.items.find((w) => w.id === 'default').name, 'Default');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('theme editor: live preview, cancel, apply, undo/redo, reset sections and JSON export', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'appearance');
    const paletteSelect = page.locator('settings-panel').locator('.setting-row', { hasText: 'Color palette' }).locator('select');
    await paletteSelect.selectOption('nord');
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'nord');
    assert.equal(await page.locator('settings-panel .banner.warn').isVisible(), true);
    assert.equal((await readStorage(page)).config, null);

    // Cancel reverts preview
    await page.locator('settings-panel').locator('button', { hasText: 'Cancel changes' }).click();
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'better-start-light');
    assert.equal(await page.locator('settings-panel .banner.warn').isVisible(), false);

    // Change palette + typography and apply
    await page.locator('settings-panel').locator('.setting-row', { hasText: 'Color palette' }).locator('select').selectOption('nord');
    const fontSize = page.locator('settings-panel').locator('.setting-row', { hasText: 'Font size' }).locator('input[type="range"]');
    await fontSize.evaluate((el) => {
      el.value = '20';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-size').trim()), '20px');
    // Undo / redo
    await page.locator('settings-panel').locator('button', { hasText: 'Undo' }).click();
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-size').trim()), '16px');
    await page.locator('settings-panel').locator('button', { hasText: 'Redo' }).click();
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-size').trim()), '20px');
    await page.locator('settings-panel').locator('button', { hasText: 'Apply theme' }).click();
    await page.waitForTimeout(150);
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.appearance.palette, 'nord');
    assert.equal(cfg.appearance.fontSize, 20);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'nord');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-size').trim()), '20px');

    // Reset typography then apply
    await openSettings(page, 'appearance');
    await page.locator('settings-panel').locator('button', { hasText: 'Reset typography' }).click();
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-size').trim()), '16px');
    await page.locator('settings-panel').locator('button', { hasText: 'Cancel changes' }).click();
    await page.waitForTimeout(80);
    assert.equal((await readStorage(page)).config.appearance.fontSize, 20);

    // Visual style, density, high contrast, custom colors
    await page.locator('settings-panel').locator('.setting-row', { hasText: 'Visual style' }).locator('select').selectOption('brutalist');
    await page.locator('settings-panel').locator('.setting-row', { hasText: 'Density' }).locator('select').selectOption('compact');
    await page.locator('settings-panel').locator('.setting-row', { hasText: 'Color mode' }).locator('select').selectOption('custom');
    const bgColor = page
      .locator('settings-panel .color-grid .setting-row')
      .filter({ hasText: 'Background' })
      .locator('input[type="color"]')
      .first();
    await bgColor.evaluate((el) => {
      el.value = '#102030';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(80);
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim()),
      '#102030'
    );
    await page.locator('settings-panel').locator('button', { hasText: 'Apply theme' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.appearance.visualStyle, 'brutalist');
    assert.equal(cfg.appearance.density, 'compact');
    assert.equal(cfg.appearance.custom.background, '#102030');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.style), 'brutalist');

    // Theme export download
    const downloadPromise = page.waitForEvent('download');
    await page.locator('settings-panel').locator('button', { hasText: 'Export theme JSON' }).click();
    const download = await downloadPromise;
    const themePath = await download.path();
    const themeJson = JSON.parse(fs.readFileSync(themePath, 'utf8'));
    assert.equal(themeJson.kind, 'better-start-theme');
    assert.equal(themeJson.appearance.visualStyle, 'brutalist');

    // Reset complete theme
    await page.locator('settings-panel').locator('button', { hasText: 'Reset complete theme' }).click();
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.style), 'native');
    await page.locator('settings-panel').locator('button', { hasText: 'Cancel changes' }).click();
    await page.waitForTimeout(80);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('layout and background settings: gradient, pattern, local image lifecycle and reuse after reload', async () => {
  const { context, page, errors, externalRequests } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'layout');
    // layout controls
    await page
      .locator('settings-panel')
      .locator('.setting-row', { hasText: 'Grid columns' })
      .locator('input[type="range"]')
      .evaluate((el) => {
        el.value = '5';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    await page.waitForTimeout(100);
    assert.equal((await readStorage(page)).config.appearance.layoutConfig.columns, 5);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.align), 'center');

    // gradient background
    const typeSelect = rowByLabel(page, 'Background type').locator('select');
    await typeSelect.selectOption('gradient');
    await page.waitForTimeout(120);
    const gradientInput = rowByLabel(page, 'CSS gradient').locator('input').first();
    await gradientInput.fill('linear-gradient(135deg, #111214, #1f2937)');
    await gradientInput.blur();
    await page.waitForTimeout(120);
    assert.equal((await readStorage(page)).config.appearance.background.gradient, 'linear-gradient(135deg, #111214, #1f2937)');
    const bgStyle = await page.evaluate(() => document.querySelector('app-background').shadowRoot.querySelector('.base').style.background);
    assert.match(bgStyle, /linear-gradient/);

    // invalid gradient rejected
    await gradientInput.fill('linear-gradient(url(https://evil.example), #fff)');
    await gradientInput.blur();
    await page.waitForTimeout(100);
    assert.match(await page.locator('settings-panel').locator('.inline-error[role="alert"]').first().textContent(), /gradient/i);
    assert.equal((await readStorage(page)).config.appearance.background.gradient, 'linear-gradient(135deg, #111214, #1f2937)');

    // pattern background
    await rowByLabel(page, 'Background type').locator('select').selectOption('pattern');
    await page.waitForTimeout(100);
    await rowByLabel(page, 'Pattern').locator('select').selectOption('dots');
    await page.waitForTimeout(100);
    const patternImage = await page.evaluate(
      () => document.querySelector('app-background').shadowRoot.querySelector('.pattern').style.backgroundImage
    );
    assert.match(patternImage, /radial-gradient/);

    // image upload from local file
    await rowByLabel(page, 'Background type').locator('select').selectOption('image');
    await page.waitForTimeout(100);
    const imageRow = rowByLabel(page, 'Local image');
    const chooserPromise = page.waitForEvent('filechooser');
    await imageRow.locator('button', { hasText: 'Choose image' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles(TINY_PNG);
    await page.waitForTimeout(400);
    let cfg = (await readStorage(page)).config;
    assert.ok(cfg.appearance.background.assetId);
    const assetId = cfg.appearance.background.assetId;
    const assetErrors = await page.locator('settings-panel .inline-error[role="alert"]').allTextContents();
    assert.equal(
      assetErrors.every((text) => text.trim() === ''),
      true,
      JSON.stringify(assetErrors)
    );
    await closeSettings(page);
    await page.waitForTimeout(200);
    const mediaCount = await page.evaluate(
      () => document.querySelector('app-background').shadowRoot.querySelectorAll('.media-wrap img').length
    );
    assert.equal(mediaCount, 1);
    // Reload reuses IndexedDB asset
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.waitForTimeout(300);
    assert.equal(
      await page.evaluate(() => document.querySelector('app-background').shadowRoot.querySelectorAll('.media-wrap img').length),
      1
    );

    // Remove asset
    await openSettings(page, 'layout');
    const imageRow2 = rowByLabel(page, 'Local image');
    await imageRow2.locator('button', { hasText: 'Remove' }).click();
    await page.waitForTimeout(250);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.appearance.background.assetId, '');
    const assetsLeft = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const req = indexedDB.open('better-start-assets', 1);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('assets', 'readonly');
            const get = tx.objectStore('assets').getAllKeys();
            get.onsuccess = () => resolve(get.result.length);
          };
        })
    );
    assert.equal(assetsLeft, 0);
    assert.equal(assetId.length > 0, true);
    assert.deepEqual(externalRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('search settings: custom engine, bangs, suggestion toggles and open-in-new-tab behavior', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'search');
    const keyInput = page.locator('settings-panel').locator('input[aria-label="Engine key"]');
    const nameInput = page.locator('settings-panel').locator('input[aria-label="Engine name"]');
    const templateInput = page.locator('settings-panel').locator('input[aria-label="Search URL template (must contain {})"]');
    await keyInput.fill('myst');
    await nameInput.fill('Mine');
    await templateInput.fill('https://search.example/?q={}');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Add engine' }).click();
    await page.waitForTimeout(150);
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.search.customEngines.myst.name, 'Mine');
    await page
      .locator('settings-panel')
      .locator('.setting-row', { hasText: 'Default search engine' })
      .locator('select')
      .selectOption('myst');
    await page.waitForTimeout(120);
    await closeSettings(page);
    let input = await openPalette(page, 'hello world');
    await page.waitForTimeout(50);
    let state = await paletteState(page);
    assert.ok(state.preview.includes('https://search.example/?q=hello%20world'));
    await input.press('Escape');

    // Add bang
    await openSettings(page, 'search');
    await page.locator('settings-panel').locator('input[aria-label="Bang key"]').fill('wt');
    await page.locator('settings-panel').locator('input[aria-label="Name"]').last().fill('WikiTest');
    await page.locator('settings-panel').locator('input[aria-label="URL template"]').fill('https://wiki.example/?q={}');
    await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Add bang' }).click();
    await page.waitForTimeout(150);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.search.bangs.wt.name, 'WikiTest');
    // Disable local suggestions
    const suggestionRow = page.locator('settings-panel').locator('.setting-row', { hasText: 'Show local command suggestions' });
    await suggestionRow.locator('input[type="checkbox"]').uncheck();
    await page.waitForTimeout(120);
    await closeSettings(page);
    input = await openPalette(page, 'gith');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.equal(state.options.length, 0);
    await input.fill('!wt berlin');
    await page.waitForTimeout(50);
    state = await paletteState(page);
    assert.match(state.preview, /https:\/\/wiki\.example\/\?q=berlin/);
    await input.press('Escape');

    // Open in new tab disabled: same-tab navigation
    await openSettings(page, 'search');
    await page
      .locator('settings-panel')
      .locator('.setting-row', { hasText: 'Open results in a new tab' })
      .locator('input[type="checkbox"]')
      .uncheck();
    await page.waitForTimeout(120);
    await closeSettings(page);
    assert.equal(await page.locator('command-grid a.command').first().getAttribute('target'), null);
    input = await openPalette(page, 'example.com/path');
    await Promise.all([page.waitForURL('https://example.com/path'), input.press('Enter')]);
    assert.equal(page.url(), 'https://example.com/path');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('keyboard shortcuts configuration validates conflicts and persists', async () => {
  const { context, page } = await newAppPage(browser, server);
  try {
    await openSettings(page, 'keyboard');
    const capture = page.locator('settings-panel').locator('.shortcut-capture').first();
    await capture.click();
    await page.keyboard.press('Alt+Shift+P');
    await page.waitForTimeout(120);
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.shortcuts.openPalette, 'Alt+Shift+P');
    assert.equal(await capture.textContent(), 'Alt+Shift+P');
    await closeSettings(page);
    await page.keyboard.press('Alt+Shift+P');
    await page.waitForFunction(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open);
    await page.keyboard.press('Escape');

    // Conflict with openSettings shortcut
    await openSettings(page, 'keyboard');
    const capture2 = page.locator('settings-panel').locator('.shortcut-capture').first();
    await capture2.click();
    await page.keyboard.press('Control+Shift+Comma');
    await page.waitForTimeout(80);
    const error = await page.locator('settings-panel .inline-error[role="alert"]').first().textContent();
    assert.match(error, /already used/i);
    await page.keyboard.press('Escape');
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.shortcuts.openPalette, 'Alt+Shift+P');
  } finally {
    await context.close();
  }
});

test('data export/import validation, legacy migration, local data privacy and reset flows', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    // Enable notes widget and write a local note
    await openSettings(page, 'widgets');
    const notesRow = page.locator('settings-panel').locator('.setting-row', { hasText: 'Quick notes' }).first();
    await notesRow.locator('input[type="checkbox"]').check();
    await page.waitForTimeout(150);
    await closeSettings(page);
    const notes = page.locator('notes-widget textarea');
    await notes.waitFor();
    await notes.fill('private local note');
    await notes.blur();
    await page.waitForTimeout(250);
    let local = (await readStorage(page)).local;
    assert.equal(local.notes.text, 'private local note');

    // Default export excludes local data
    await openSettings(page, 'data');
    let downloadPromise = page.waitForEvent('download');
    await page.locator('settings-panel').locator('button', { hasText: 'Download JSON' }).click();
    let download = await downloadPromise;
    const defaultExportPath = await download.path();
    const defaultExport = JSON.parse(fs.readFileSync(defaultExportPath, 'utf8'));
    assert.equal(defaultExport.schemaVersion, 2);
    assert.equal('localData' in defaultExport, false);
    assert.equal(fs.readFileSync(defaultExportPath, 'utf8').includes('private local note'), false);

    // Export with local data selected
    await page.locator('settings-panel').locator('input[type="checkbox"]').first().check();
    downloadPromise = page.waitForEvent('download');
    await page.locator('settings-panel').locator('button', { hasText: 'Download JSON' }).click();
    download = await downloadPromise;
    const withLocalExport = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.equal(withLocalExport.localData.notes.text, 'private local note');

    // Modify exported config and import it
    const modified = { ...defaultExport, general: { ...defaultExport.general, pageTitle: 'Imported Config Title' } };
    const modifiedPath = path.join(TEST_TMP, 'better-start-import-valid.json');
    fs.writeFileSync(modifiedPath, JSON.stringify(modified, null, 2));
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('settings-panel').locator('button', { hasText: 'Choose JSON file' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles(modifiedPath);
    await confirmDialog(page, true);
    await page.waitForTimeout(200);
    assert.equal(await page.title(), 'Imported Config Title');
    assert.equal((await readStorage(page)).config.general.pageTitle, 'Imported Config Title');

    // Invalid import leaves current config untouched and displays errors
    const invalidPath = path.join(TEST_TMP, 'better-start-import-invalid.json');
    fs.writeFileSync(
      invalidPath,
      JSON.stringify({
        schemaVersion: 2,
        general: { pageTitle: 'Bad', focusPage: 'yes' },
        appearance: { palette: 'nord' },
        commands: { custom: { bad: { url: 'javascript:alert(1)' } } }
      })
    );
    await showSection(page, 'data');
    const chooser2Promise = page.waitForEvent('filechooser');
    await page.locator('settings-panel').locator('button', { hasText: 'Choose JSON file' }).click();
    (await chooser2Promise).setFiles(invalidPath);
    await page.waitForTimeout(200);
    assert.match(await page.locator('settings-panel .banner.error').last().textContent(), /Import rejected/);
    assert.equal(await page.title(), 'Imported Config Title');
    assert.equal((await readStorage(page)).config.general.pageTitle, 'Imported Config Title');

    // Invalid JSON file
    const badJsonPath = path.join(TEST_TMP, 'better-start-import-badjson.json');
    fs.writeFileSync(badJsonPath, '{not json');
    const chooser3Promise = page.waitForEvent('filechooser');
    await page.locator('settings-panel').locator('button', { hasText: 'Choose JSON file' }).click();
    (await chooser3Promise).setFiles(badJsonPath);
    await page.waitForTimeout(150);
    assert.match(await settingsText(page), /not valid JSON/i);

    // Legacy export import migrates
    await showSection(page, 'data');
    const chooser4Promise = page.waitForEvent('filechooser');
    await page.locator('settings-panel').locator('button', { hasText: 'Choose JSON file' }).click();
    (await chooser4Promise).setFiles(path.join(FIXTURES, 'legacy-export.json'));
    await page.waitForTimeout(100);
    const confirmText = await page.locator('settings-panel').locator('dialog.confirm-dialog p').textContent();
    assert.match(confirmText, /Legacy configuration detected/i);
    await confirmDialog(page, true);
    await page.waitForTimeout(250);
    assert.equal(await page.title(), 'Legacy Imported Title');
    let cfg = (await readStorage(page)).config;
    assert.equal(cfg.commands.custom.legacy.name, 'Legacy Link');
    assert.ok(cfg.commands.deleted.includes('u'));
    assert.equal(cfg.appearance.palette, 'catppuccin');

    // Reset defaults keeps local data unless explicitly selected
    await showSection(page, 'data');
    await page.locator('settings-panel').locator('button', { hasText: 'Reset to defaults' }).click();
    await confirmDialog(page, true);
    await page.waitForTimeout(200);
    cfg = (await readStorage(page)).config;
    assert.equal(cfg.commands.custom.legacy, undefined);
    assert.equal(await page.title(), 'Better Start');
    assert.equal((await readStorage(page)).local.notes.text, 'private local note');

    // Full reset removes local data
    await showSection(page, 'data');
    const resetCheckbox = page.locator('settings-panel').locator('input[type="checkbox"]').last();
    await resetCheckbox.check();
    await page.locator('settings-panel').locator('button', { hasText: 'Reset to defaults' }).click();
    await confirmDialog(page, true);
    await page.waitForTimeout(200);
    assert.equal((await readStorage(page)).local?.notes?.text ?? '', '');
    assert.equal(await page.locator('notes-widget').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('corrupt storage recovers to defaults, preserves damage, and read-only managed config blocks edits', async () => {
  // Corrupt storage
  const corrupt = await newAppPage(browser, server, {
    init: () => {
      localStorage.setItem('betterStart:local:v2.config', JSON.stringify({ schemaVersion: 2, general: { focusPage: 'broken' } }));
    }
  });
  try {
    const { page } = corrupt;
    assert.equal(await page.title(), 'Better Start');
    const local = await page.evaluate(() => JSON.parse(localStorage.getItem('betterStart:local:v2.corrupt.config') ?? 'null'));
    assert.ok(Array.isArray(local) && local.length === 1);
    assert.equal(local[0].value.general.focusPage, 'broken');
    assert.equal(await page.locator('command-grid a.command').count(), 8);
  } finally {
    await corrupt.context.close();
  }

  // Read-only managed deployment config
  const managed = await newAppPage(browser, server, { path: '?config=./better-start-config.example.json' });
  try {
    const { page, errors } = managed;
    await openSettings(page, 'general');
    assert.match(await settingsText(page), /Managed configuration/i);
    const titleInput = page.locator('settings-panel input[type="text"]').first();
    assert.equal(await titleInput.isDisabled(), true);
    await closeSettings(page);
    const input = await openPalette(page, '~nord');
    await input.press('Enter');
    await page.waitForTimeout(120);
    const state = await paletteState(page);
    assert.match(state.status, /read-only/i);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), 'better-start-light');
    assert.deepEqual(errors, []);
  } finally {
    await managed.context.close();
  }
});

export {};

test('actual local video background plays muted, loops, respects reduced motion and cleans up', async () => {
  const { context, page, errors, externalRequests } = await newAppPage(browser, server);
  try {
    const video = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#2457d6';
      ctx.fillRect(0, 0, 32, 32);
      const stream = canvas.captureStream(15);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      const stopped = new Promise((resolve) => {
        recorder.onstop = resolve;
      });
      recorder.start();
      let frame = 0;
      const interval = setInterval(() => {
        ctx.fillStyle = frame++ % 2 ? '#f59e0b' : '#2457d6';
        ctx.fillRect(0, 0, 32, 32);
      }, 50);
      await new Promise((resolve) => setTimeout(resolve, 400));
      clearInterval(interval);
      recorder.stop();
      await stopped;
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: 'video/webm' });
      return { bytes: Array.from(new Uint8Array(await blob.arrayBuffer())), type: blob.type };
    });
    assert.ok(video.bytes.length > 0);

    await openSettings(page, 'layout');
    await rowByLabel(page, 'Background type').locator('select').selectOption('video');
    await page.waitForTimeout(120);
    const videoRow = rowByLabel(page, 'Local video');
    const chooserPromise = page.waitForEvent('filechooser');
    await videoRow.locator('button', { hasText: 'Choose video' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'clip.webm', mimeType: video.type, buffer: Buffer.from(video.bytes) });
    await page.waitForFunction(() => {
      const config = JSON.parse(localStorage.getItem('betterStart:local:v2.config') ?? 'null');
      return Boolean(config?.appearance?.background?.assetId);
    });
    const cfg = (await readStorage(page)).config;
    assert.ok(cfg.appearance.background.assetId);
    assert.equal(cfg.appearance.background.videoMuted, true);
    await closeSettings(page);
    await page.waitForFunction(() => {
      const bg = document.querySelector('app-background');
      const videoEl = bg?.shadowRoot?.querySelector('video');
      return Boolean(videoEl && videoEl.readyState >= 2);
    });
    const playback = await page.evaluate(async () => {
      const videoEl = document.querySelector('app-background').shadowRoot.querySelector('video');
      const start = videoEl.currentTime;
      await new Promise((resolve) => setTimeout(resolve, 350));
      return {
        muted: videoEl.muted,
        loop: videoEl.loop,
        playsInline: videoEl.playsInline,
        paused: videoEl.paused,
        start,
        current: videoEl.currentTime,
        readyState: videoEl.readyState
      };
    });
    assert.equal(playback.muted, true);
    assert.equal(playback.loop, true);
    assert.equal(playback.playsInline, true);
    assert.equal(playback.paused, false);
    assert.ok(playback.current >= playback.start);

    // System reduced-motion preference must pause playback and restore it.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('app-background').shadowRoot.querySelector('video').paused === true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.querySelector('app-background').shadowRoot.querySelector('video').paused === false);

    // Explicit reduced-motion setting (after Apply theme) must also pause playback.
    await openSettings(page, 'appearance');
    await rowByLabel(page, 'Motion').locator('select').selectOption('reduce');
    await page.locator('settings-panel').locator('button', { hasText: 'Apply theme' }).click();
    await waitForConfig(page, (cfg) => cfg.appearance.motion === 'reduce');
    await closeSettings(page);
    await page.waitForFunction(() => document.querySelector('app-background').shadowRoot.querySelector('video').paused === true);
    const reduced = await page.evaluate(() => {
      const videoEl = document.querySelector('app-background').shadowRoot.querySelector('video');
      return { paused: videoEl.paused, current: videoEl.currentTime };
    });
    assert.equal(reduced.paused, true);
    await page.waitForTimeout(250);
    const stillPaused = await page.evaluate(() => document.querySelector('app-background').shadowRoot.querySelector('video').currentTime);
    assert.ok(Math.abs(stillPaused - reduced.current) < 0.05);

    // Restore motion and reload: reuses the IndexedDB video asset, muted again.
    await openSettings(page, 'appearance');
    await rowByLabel(page, 'Motion').locator('select').selectOption('system');
    await page.locator('settings-panel').locator('button', { hasText: 'Apply theme' }).click();
    await waitForConfig(page, (cfg) => cfg.appearance.motion === 'system');
    await closeSettings(page);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.waitForFunction(() => {
      const bg = document.querySelector('app-background');
      const videoEl = bg?.shadowRoot?.querySelector('video');
      return Boolean(videoEl && videoEl.readyState >= 2);
    });
    assert.equal(await page.evaluate(() => document.querySelector('app-background').shadowRoot.querySelector('video').muted), true);
    assert.deepEqual(externalRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
