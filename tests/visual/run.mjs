import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  launchBrowser,
  startServer,
  openPalette,
  openSettings,
  showSection,
  closeSettings,
  MOCK_WEATHER,
  MOCK_GEOCODING
} from '../e2e/helpers.mjs';

const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';
const SCREENSHOTS_DIR = path.resolve('artifacts/screenshots');
const REPORT_DIR = path.resolve('artifacts/reports');
const SNAPSHOTS_DIR = path.resolve('tests/visual/snapshots');
fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(REPORT_DIR, { recursive: true });
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const BASE_CONFIG = JSON.parse(fs.readFileSync(path.resolve('src/better-start-config.example.json'), 'utf8'));
const BASE_LOCAL = {
  schemaVersion: 2,
  notes: { text: '', updatedAt: 0 },
  todos: [],
  countdowns: [],
  readingList: [],
  pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 1500000, completedFocus: 2 },
  stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [] },
  timer: { running: false, endsAt: 0, remainingMs: 300000, durationMs: 300000 },
  weatherCache: {}
};

const FIXED_DATE = '2026-01-15T09:41:00Z';
const INIT_SCRIPT = `
  (() => {
    const RealDate = Date;
    const fixed = Date.parse('${FIXED_DATE}');
    class MockDate extends RealDate {
      constructor(...args) { if (args.length === 0) super(fixed); else super(...args); }
      static now() { return fixed; }
    }
    window.Date = MockDate;
  })();
`;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeWidgetShowcase() {
  const config = clone(BASE_CONFIG);
  Object.assign(config.widgets.calendar, { enabled: true, weekNumbers: true });
  Object.assign(config.widgets.notes, { enabled: true });
  Object.assign(config.widgets.todo, { enabled: true });
  Object.assign(config.widgets.pomodoro, { enabled: true });
  Object.assign(config.widgets.timer, { enabled: true });
  Object.assign(config.widgets.clock, { showDate: true });
  config.widgets.weather.enabled = true;
  config.widgets.weather.location = 'Berlin';
  config.privacy.weather = true;
  const local = clone(BASE_LOCAL);
  local.notes = { text: 'Release checklist\n- verify package sizes\n- review screenshots', updatedAt: 1768460400000 };
  local.todos = [
    { id: 't1', text: 'Write release notes', done: true, createdAt: 1 },
    { id: 't2', text: 'Review pull request', done: false, createdAt: 2 },
    { id: 't3', text: 'Verify visual styles', done: false, createdAt: 3 }
  ];
  local.pomodoro.completedFocus = 2;
  return { config, local };
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Pixel comparison with a small per-channel tolerance so anti-aliasing
// differences across browser launches do not register as regressions.
const PIXEL_CHANNEL_TOLERANCE = 6;
const PIXEL_DIFF_RATIO_LIMIT = 0.0002;

async function comparePngs(page, baseline, current) {
  if (sha256(baseline) === sha256(current)) {
    return { match: true, diffPixels: 0, ratio: 0, maxDelta: 0 };
  }
  return page.evaluate(
    async ({ a, b, tolerance }) => {
      const load = (base64) =>
        new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('Could not decode snapshot PNG'));
          image.src = `data:image/png;base64,${base64}`;
        });
      const [base, next] = await Promise.all([load(a), load(b)]);
      if (base.width !== next.width || base.height !== next.height) {
        return { match: false, diffPixels: base.width * base.height, ratio: 1, maxDelta: 255, sizeMismatch: true };
      }
      const canvas = document.createElement('canvas');
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(base, 0, 0);
      const baseData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(next, 0, 0);
      const nextData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let diffPixels = 0;
      let maxDelta = 0;
      for (let i = 0; i < baseData.length; i += 4) {
        const delta = Math.max(
          Math.abs(baseData[i] - nextData[i]),
          Math.abs(baseData[i + 1] - nextData[i + 1]),
          Math.abs(baseData[i + 2] - nextData[i + 2]),
          Math.abs(baseData[i + 3] - nextData[i + 3])
        );
        if (delta > tolerance) diffPixels += 1;
        if (delta > maxDelta) maxDelta = delta;
      }
      const total = canvas.width * canvas.height;
      return { match: false, diffPixels, ratio: diffPixels / total, maxDelta };
    },
    {
      a: baseline.toString('base64'),
      b: current.toString('base64'),
      tolerance: PIXEL_CHANNEL_TOLERANCE
    }
  );
}

const scenarios = [];
let server;
let browser;

/**
 * Visual snapshots are compared pixel-for-pixel across local and CI Linux
 * environments. Bundle the exact local font faces as test-only fixtures and
 * point Chromium's fontconfig at them so rendering does not depend on which
 * desktop fonts happen to be installed on the host.
 */
function createVisualFontConfig() {
  const fontsDir = path.resolve('tests/visual/fonts');
  if (!fs.existsSync(fontsDir)) return null;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-visual-fonts-'));
  const cacheDir = path.join(tempDir, 'cache');
  fs.mkdirSync(cacheDir);
  const escapeXml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const configPath = path.join(tempDir, 'fonts.conf');
  const config = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>${escapeXml(fontsDir)}</dir>
  <cachedir>${escapeXml(cacheDir)}</cachedir>
  <match target="pattern"><test qual="any" name="family"><string>sans-serif</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Inter</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>system-ui</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Inter</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>ui-sans-serif</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Inter</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>Helvetica Neue</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Inter</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>monospace</string></test><edit name="family" mode="assign_replace" binding="strong"><string>JetBrains Mono</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>serif</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Liberation Serif</string></edit></match>
  <match target="pattern"><test qual="any" name="family"><string>Arial</string></test><edit name="family" mode="assign_replace" binding="strong"><string>Liberation Sans</string></edit></match>
  <alias binding="same"><family>sans-serif</family><prefer><family>Inter</family></prefer></alias>
  <alias binding="same"><family>monospace</family><prefer><family>JetBrains Mono</family></prefer></alias>
  <alias binding="same"><family>serif</family><prefer><family>Liberation Serif</family></prefer></alias>
  <match target="pattern"><test qual="any" name="family"><string>Inter</string></test><test name="weight" compare="eq"><int>190</int></test><edit name="weight" mode="assign"><int>180</int></edit></match>
  <match target="pattern"><edit name="hinting" mode="append"><bool>true</bool></edit><edit name="autohint" mode="append"><bool>false</bool></edit></match>
  <match target="pattern"><edit name="hintstyle" mode="append"><const>hintslight</const></edit></match>
  <match target="pattern"><edit name="rgba" mode="append"><const>none</const></edit></match>
  <match target="pattern"><edit name="antialias" mode="append"><bool>true</bool></edit></match>
  <match target="pattern"><edit name="lcdfilter" mode="append"><const>lcddefault</const></edit></match>
</fontconfig>
`;
  fs.writeFileSync(configPath, config);
  process.env.FONTCONFIG_FILE = configPath;
  return tempDir;
}

async function createVisualSession(colorScheme = 'light', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    timezoneId: 'UTC',
    locale: 'en-US',
    reducedMotion: 'no-preference'
  });
  await context.addInitScript(INIT_SCRIPT);
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(server.url) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    if (url.startsWith('https://wttr.in/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_WEATHER) });
    }
    if (url.startsWith('https://geocoding-api.open-meteo.com/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_GEOCODING) });
    }
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Mock</title>' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(server.url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.waitForTimeout(150);
  return { context, page, errors };
}

async function applyState(page, config, localData = BASE_LOCAL) {
  await page.evaluate(
    ({ config, localData }) => {
      const keys = ['v2.config', 'v2.local', 'v2.meta', 'v2.corrupt.config', 'v2.corrupt.local'];
      for (const key of keys) localStorage.removeItem(`betterStart:local:${key}`);
      localStorage.setItem('betterStart:local:v2.config', JSON.stringify(config));
      localStorage.setItem('betterStart:local:v2.local', JSON.stringify(localData));
    },
    { config, localData }
  );
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.waitForTimeout(280);
}

async function capture(page, name, options = {}) {
  const viewport = page.viewportSize();
  const png = await page.screenshot({ type: 'png', fullPage: false });
  const filePath = path.join(SCREENSHOTS_DIR, `${name}.png`);
  fs.writeFileSync(filePath, png);
  const snapshotPath = path.join(SNAPSHOTS_DIR, `${name}.png`);
  let visualStatus = 'new-baseline';
  let diffStats = null;
  if (UPDATE || !fs.existsSync(snapshotPath)) {
    const existed = fs.existsSync(snapshotPath);
    fs.writeFileSync(snapshotPath, png);
    visualStatus = existed ? 'baseline-updated' : 'baseline';
  } else {
    const baseline = fs.readFileSync(snapshotPath);
    const cmp = await comparePngs(page, baseline, png);
    const regression = !cmp.match && (cmp.sizeMismatch || cmp.ratio > PIXEL_DIFF_RATIO_LIMIT);
    visualStatus = regression ? 'DIFF' : 'match';
    if (!cmp.match) diffStats = cmp;
    if (regression) {
      fs.writeFileSync(path.join(SCREENSHOTS_DIR, `${name}.diff.png`), png);
    }
  }
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflowX = doc.scrollWidth > window.innerWidth + 2;
    const dialog = document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog');
    const palette = document.querySelector('command-palette')?.shadowRoot?.querySelector('dialog');
    const rectCheck = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.left >= -2 && r.top >= -2 && r.right <= window.innerWidth + 2 && r.bottom <= window.innerHeight + 2;
    };
    return {
      overflowX,
      dialogInViewport: dialog?.open ? rectCheck(dialog) : null,
      paletteInViewport: palette?.open ? rectCheck(palette) : null
    };
  });
  const checks = [];
  if (metrics.overflowX) checks.push('horizontal-overflow');
  if (metrics.paletteInViewport === false) checks.push('palette-outside-viewport');
  if (metrics.dialogInViewport === false) checks.push('settings-dialog-outside-viewport');
  if (png.length < 2500) checks.push(`suspiciously-small-file:${png.length}`);
  scenarios.push({
    name,
    viewport,
    bytes: png.length,
    sha256: sha256(png),
    visualStatus,
    diffStats,
    checks,
    description: options.description ?? ''
  });
  if (checks.length) console.log(`CHECK ${name}: ${checks.join(', ')}`);
}

async function main() {
  const fontTempDir = createVisualFontConfig();
  server = await startServer(path.resolve('dist/web'));
  browser = await launchBrowser();
  const { context, page, errors } = await createVisualSession();

  // Default light/dark across viewports
  for (const [w, h] of [
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440]
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: 'light' });
    await applyState(page, clone(BASE_CONFIG));
    await capture(page, `default-light-${w}x${h}`);
    await page.emulateMedia({ colorScheme: 'dark' });
    await applyState(page, clone(BASE_CONFIG), BASE_LOCAL);
    await capture(page, `default-dark-${w}x${h}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });

  // Layouts
  for (const layout of ['classic', 'minimal', 'command', 'grid', 'list', 'columns', 'terminal', 'sidebar', 'typography', 'blank']) {
    const config = clone(BASE_CONFIG);
    config.appearance.layout = layout;
    await applyState(page, config);
    if (layout === 'blank') {
      await capture(page, `layout-blank-empty`);
      await page.mouse.click(700, 420);
      await page.waitForFunction(() => document.querySelector('command-palette').shadowRoot.querySelector('dialog').open);
      await page.waitForTimeout(280);
      await capture(page, `layout-blank-revealed`);
      await page.keyboard.press('Escape');
    } else {
      await capture(page, `layout-${layout}`);
    }
  }

  // Palettes
  for (const palette of [
    'better-start-light',
    'better-start-dark',
    'high-contrast',
    'catppuccin',
    'nord',
    'gruvbox',
    'tokyo-night',
    'rose-pine',
    'dracula',
    'solarized',
    'everforest',
    'monochrome'
  ]) {
    const config = clone(BASE_CONFIG);
    config.appearance.palette = palette;
    config.appearance.themeMode = 'system';
    await applyState(page, config);
    await capture(page, `palette-${palette}`);
  }

  // Visual styles across start page, palette, settings and widgets
  for (const style of [
    'native',
    'industrial',
    'editorial',
    'swiss',
    'brutalist',
    'terminal',
    'paper',
    'e-ink',
    'glass',
    'bento',
    'bauhaus',
    'monochrome'
  ]) {
    const config = clone(BASE_CONFIG);
    config.appearance.visualStyle = style;
    await applyState(page, config);
    await capture(page, `style-${style}`);
    await openPalette(page, 'g');
    await page.waitForTimeout(180);
    await capture(page, `style-palette-${style}`);
    await page.keyboard.press('Escape');
    await openSettings(page, 'appearance');
    await capture(page, `style-settings-${style}`);
    await closeSettings(page);
    const showcase = makeWidgetShowcase();
    showcase.config.appearance.visualStyle = style;
    await applyState(page, showcase.config, showcase.local);
    await page.waitForTimeout(300);
    await capture(page, `style-widgets-${style}`);
  }

  // Dark settings + high contrast + reduced motion
  {
    const config = clone(BASE_CONFIG);
    config.appearance.palette = 'high-contrast';
    config.appearance.themeMode = 'dark';
    await applyState(page, config);
    await capture(page, 'high-contrast');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await applyState(page, clone(BASE_CONFIG));
    await capture(page, 'reduced-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await applyState(page, clone(BASE_CONFIG));
    await capture(page, 'default-dark-settings-background');
    await page.emulateMedia({ colorScheme: 'light' });
  }

  // Palette states
  await applyState(page, clone(BASE_CONFIG));
  await openPalette(page, 'g');
  await page.waitForTimeout(280);
  await capture(page, 'palette-command-preview');
  await page.locator('command-palette input').fill('=125 * 1.19');
  await page.waitForTimeout(150);
  await capture(page, 'palette-utility');
  await page.locator('command-palette input').fill('?');
  await page.waitForTimeout(150);
  await capture(page, 'palette-help');
  await page.locator('command-palette input').fill('@');
  await page.waitForTimeout(150);
  await capture(page, 'palette-tabs-permission');
  await page.locator('command-palette input').fill('~nord');
  await page.waitForTimeout(150);
  await capture(page, 'palette-theme-mode');
  await page.keyboard.press('Escape');

  // Settings sections
  await applyState(page, clone(BASE_CONFIG));
  await openSettings(page, 'general');
  for (const section of [
    'general',
    'appearance',
    'layout',
    'commands',
    'search',
    'workspaces',
    'widgets',
    'keyboard',
    'privacy',
    'data',
    'about'
  ]) {
    await showSection(page, section);
    await page.waitForTimeout(120);
    await capture(page, `settings-${section}`);
  }
  // Background editor (scrolled into view)
  await showSection(page, 'layout');
  await page.evaluate(() => {
    const panel = document.querySelector('settings-panel');
    const groups = [...panel.shadowRoot.querySelectorAll('.setting-group')];
    const target = groups.find((group) => group.querySelector('h4')?.textContent?.includes('Background'));
    target?.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(120);
  await capture(page, 'settings-background-editor');
  await showSection(page, 'workspaces');
  await page.evaluate(() => {
    const panel = document.querySelector('settings-panel');
    const groups = [...panel.shadowRoot.querySelectorAll('.setting-group')];
    const target = groups.find((group) => group.querySelector('h4')?.textContent?.includes('Workspace editor'));
    target?.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(120);
  await capture(page, 'settings-workspace-editor');
  await showSection(page, 'general');

  // Command editor and validation error
  await showSection(page, 'commands');
  await page.locator('settings-panel').locator('button', { hasText: 'Add command' }).click();
  await page.waitForTimeout(120);
  await capture(page, 'settings-command-editor');
  await page.locator('settings-panel input[aria-label="Key"]').fill('demo');
  await page.locator('settings-panel input[aria-label="Name (empty hides from grid)"]').fill('Demo');
  await page.locator('settings-panel input[aria-label="URL"]').fill('javascript:alert(1)');
  await page.locator('settings-panel').locator('button[type="submit"]', { hasText: 'Save command' }).click();
  await page.waitForTimeout(100);
  await capture(page, 'settings-command-validation-error');
  await page.locator('settings-panel .form-grid').locator('button', { hasText: 'Cancel' }).click();

  // Workspace and launch group editors
  await showSection(page, 'workspaces');
  await page.locator('settings-panel').locator('button', { hasText: 'Add launch group' }).click();
  await page.waitForTimeout(100);
  await capture(page, 'settings-launch-group-editor');
  await page.locator('settings-panel .form-grid').last().locator('button', { hasText: 'Cancel' }).click();

  // Theme editor live preview pending state
  await showSection(page, 'appearance');
  await page.locator('settings-panel').locator('.setting-row', { hasText: 'Color palette' }).locator('select').selectOption('nord');
  await page.waitForTimeout(150);
  await capture(page, 'settings-theme-editor-preview');
  await page.locator('settings-panel').locator('button', { hasText: 'Cancel changes' }).click();

  // Settings search empty state
  await showSection(page, 'general');
  await page.locator('settings-panel input[type="search"]').fill('zzz-does-not-exist');
  await page.waitForTimeout(80);
  await capture(page, 'settings-search-empty');
  await page.locator('settings-panel input[type="search"]').fill('');
  await closeSettings(page);

  // Widgets showcase
  {
    const config = clone(BASE_CONFIG);
    Object.assign(config.widgets.calendar, { enabled: true, weekNumbers: true });
    Object.assign(config.widgets.countdown, { enabled: true });
    Object.assign(config.widgets.notes, { enabled: true });
    Object.assign(config.widgets.pomodoro, { enabled: true });
    Object.assign(config.widgets.todo, { enabled: true });
    Object.assign(config.widgets.stopwatch, { enabled: true });
    Object.assign(config.widgets.yearProgress, { enabled: true });
    Object.assign(config.widgets.weekNumber, { enabled: true });
    Object.assign(config.widgets.readingList, { enabled: true });
    Object.assign(config.widgets.sunrise, { enabled: true, latitude: 52.52, longitude: 13.405 });
    Object.assign(config.widgets.weather, { enabled: true, location: 'Berlin', units: 'celsius', forecast: true });
    config.privacy.weather = true;
    const local = clone(BASE_LOCAL);
    local.notes = { text: 'Release checklist\n- verify package sizes\n- review screenshots', updatedAt: 1768460400000 };
    local.todos = [
      { id: 't1', text: 'Write release notes', done: true, createdAt: 1 },
      { id: 't2', text: 'Review pull request', done: false, createdAt: 2 },
      { id: 't3', text: 'Tag v2.0.0 locally', done: false, createdAt: 3 }
    ];
    local.countdowns = [{ id: 'c1', name: 'Release', target: '2026-02-01T10:00:00.000Z' }];
    local.readingList = [{ id: 'r1', title: 'Web Components guide', url: 'https://developer.mozilla.org/', addedAt: 1 }];
    await applyState(page, config, local);
    await page.waitForTimeout(350);
    await capture(page, 'widgets-dock');
    // Weather widget independently top-left
    const weatherConfig = clone(BASE_CONFIG);
    weatherConfig.widgets.weather.enabled = true;
    weatherConfig.widgets.weather.location = 'Berlin';
    weatherConfig.privacy.weather = true;
    await applyState(page, weatherConfig, BASE_LOCAL);
    await page.waitForTimeout(350);
    await capture(page, 'widget-weather');
    // Calendar + notes/todo focused
    const dockConfig = clone(BASE_CONFIG);
    dockConfig.widgets.calendar.enabled = true;
    dockConfig.widgets.notes.enabled = true;
    dockConfig.widgets.todo.enabled = true;
    await applyState(page, dockConfig, local);
    await page.waitForTimeout(300);
    await capture(page, 'widgets-calendar-notes-todo');
    // Timer and pomodoro
    const timeConfig = clone(BASE_CONFIG);
    timeConfig.widgets.pomodoro.enabled = true;
    timeConfig.widgets.timer.enabled = true;
    timeConfig.widgets.stopwatch.enabled = true;
    await applyState(page, timeConfig, BASE_LOCAL);
    await page.waitForTimeout(300);
    await capture(page, 'widgets-timers');
    // Analog clock + secondary timezone
    const clockConfig = clone(BASE_CONFIG);
    clockConfig.widgets.clock.analog = true;
    clockConfig.widgets.clock.showSeconds = true;
    clockConfig.widgets.clock.secondaryTimezones = 'London=Europe/London\nTokyo=Asia/Tokyo';
    await applyState(page, clockConfig);
    await capture(page, 'widget-clock-analog');
  }

  // Narrow responsive
  await page.setViewportSize({ width: 390, height: 844 });
  await applyState(page, clone(BASE_CONFIG));
  await capture(page, 'responsive-narrow-classic');
  await openSettings(page, 'general');
  await capture(page, 'responsive-narrow-settings');
  await closeSettings(page);
  const narrowConfig = clone(BASE_CONFIG);
  narrowConfig.appearance.layout = 'minimal';
  await applyState(page, narrowConfig);
  await capture(page, 'responsive-narrow-minimal');
  await page.setViewportSize({ width: 768, height: 1024 });
  await applyState(page, clone(BASE_CONFIG));
  await capture(page, 'responsive-tablet-classic');

  await context.close();
  await browser.close();
  await server.close();
  if (fontTempDir) fs.rmSync(fontTempDir, { recursive: true, force: true });

  const mismatches = scenarios.filter((s) => s.visualStatus === 'DIFF');
  const checkFailures = scenarios.filter((s) => s.checks.length);
  const errorList = errors.filter((e) => !e.includes('net::ERR') && !e.includes('Failed to load resource'));
  fs.writeFileSync(
    path.join(SCREENSHOTS_DIR, 'manifest.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), fixedDate: FIXED_DATE, scenarios, errors: errorList }, null, 2)
  );
  const lines = [
    '# Visual Review',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Viewport set: 1280x720, 1366x768, 1440x900, 1920x1080, 2560x1440, 768x1024, 390x844`,
    `Screenshots: ${scenarios.length}`,
    `Comparison: PNG pixel diff, channel tolerance ${PIXEL_CHANNEL_TOLERANCE}, regression threshold ${(PIXEL_DIFF_RATIO_LIMIT * 100).toFixed(2)}% of pixels`,
    `Visual snapshot mismatches: ${mismatches.length}`,
    `Layout check failures: ${checkFailures.length}`,
    `Console/page errors: ${errorList.length}`,
    '',
    '| Screenshot | Viewport | Bytes | Visual check | Layout checks |',
    '|---|---|---|---|---|',
    ...scenarios.map(
      (s) =>
        `| ${s.name}.png | ${s.viewport.width}x${s.viewport.height} | ${s.bytes} | ${s.visualStatus} | ${s.checks.join(', ') || 'ok'} |`
    ),
    '',
    ...(mismatches.length ? ['## Mismatches', ...mismatches.map((s) => `- ${s.name}`)] : []),
    ...(errorList.length ? ['## Errors', ...errorList.map((e) => `- ${e}`)] : [])
  ];
  fs.writeFileSync(path.join(REPORT_DIR, 'visual-review.md'), `${lines.join('\n')}\n`);
  console.log(
    `Visual scenarios: ${scenarios.length}; mismatches: ${mismatches.length}; layout checks failed: ${checkFailures.length}; errors: ${errorList.length}`
  );
  for (const s of checkFailures) console.log(`CHECK ${s.name}: ${s.checks.join(', ')}`);
  for (const e of errorList) console.log(`ERROR: ${e}`);
  if (mismatches.length || checkFailures.length || errorList.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
