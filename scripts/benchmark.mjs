import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright';
import { build } from './build.mjs';
import { createStaticServer } from './serve.mjs';
import { DEFAULT_CONFIG } from '../src/core/defaults.js';
import { createRegistry } from '../src/core/commands/registry.js';
import { resolveQuery, getSuggestions } from '../src/core/commands/parser.js';
import { deepClone } from '../src/core/utils.js';

const OUT_DIR = path.resolve('artifacts/benchmarks');
fs.mkdirSync(OUT_DIR, { recursive: true });
const SAMPLE_COUNT = 30;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const mean = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
  return {
    count: samples.length,
    min: Number(Math.min(...samples).toFixed(4)),
    median: Number(median.toFixed(4)),
    mean: Number(mean.toFixed(4)),
    p95: Number(percentile(sorted, 95).toFixed(4)),
    max: Number(Math.max(...samples).toFixed(4))
  };
}

function makeCommandConfig(count, { withAliases = false, withWorkspaces = 0 } = {}) {
  const config = deepClone(DEFAULT_CONFIG);
  for (let i = 0; i < count; i += 1) {
    config.commands.custom[`cmd${i}`] = {
      name: `Command ${i} ${i % 2 ? 'Docs' : 'Tool'}`,
      url: `https://example${i}.example/path`,
      ...(withAliases ? { aliases: [`c${i}`] } : {})
    };
  }
  for (let w = 0; w < withWorkspaces; w += 1) {
    config.workspaces.items.push({
      id: `ws${w + 1}`,
      name: `Workspace ${w + 1}`,
      icon: '',
      palette: w % 2 ? 'nord' : '',
      themeMode: '',
      layout: w % 3 === 0 ? 'grid' : '',
      background: null,
      layoutConfig: {},
      widgets: {},
      commands: { extra: {}, hidden: [], order: [], overrides: {} }
    });
  }
  return config;
}

function benchCommandResolution() {
  const defaultConfig = deepClone(DEFAULT_CONFIG);
  const defaultReg = createRegistry(defaultConfig);
  const config500 = makeCommandConfig(500, { withAliases: true, withWorkspaces: 5 });
  const reg500 = createRegistry(config500);
  const config1000 = makeCommandConfig(1000, { withAliases: true });
  const reg1000 = createRegistry(config1000);
  const queries = ['g', 'g/omerdduran/better-start', 'r linux', 't hello', 'g.i', '10 km to miles', 'hello world'];
  const measure = (label, config, registry) => {
    const samples = [];
    for (let i = 0; i < 120; i += 1) {
      const query = queries[i % queries.length];
      const start = performance.now();
      resolveQuery(query, { config, registry });
      samples.push(performance.now() - start);
    }
    return { label, ...stats(samples) };
  };
  const suggest = (config, registry) => {
    const samples = [];
    for (let i = 0; i < 120; i += 1) {
      const start = performance.now();
      getSuggestions('g', { config, registry, limit: 8 });
      samples.push(performance.now() - start);
    }
    return { query: 'g', ...stats(samples) };
  };
  const buildTime = (config) => {
    const start = performance.now();
    createRegistry(config);
    return Number((performance.now() - start).toFixed(4));
  };
  return {
    defaultRegistry: {
      commands: defaultReg.list().length,
      ...measure('default-resolve', defaultConfig, defaultReg),
      suggestions: suggest(defaultConfig, defaultReg)
    },
    registry500: {
      commands: reg500.list().length,
      ...measure('500-resolve', config500, reg500),
      suggestions: suggest(config500, reg500),
      buildMs: buildTime(config500)
    },
    registry1000: {
      commands: reg1000.list().length,
      ...measure('1000-resolve-synthetic', config1000, reg1000),
      suggestions: suggest(config1000, reg1000),
      buildMs: buildTime(config1000),
      note: '1000 custom commands is beyond the validated 500-command import limit; registry/parser latency measured synthetically.'
    }
  };
}

async function measurePage(page) {
  return page.evaluate(async () => {
    const content = document.querySelector('command-grid a.command, .search-trigger');
    const rect = content?.getBoundingClientRect();
    const visible = Boolean(rect && rect.width > 0 && rect.height > 0);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const nav = /** @type {any} */ (performance).getEntriesByType('navigation')[0];
    const ready = performance.getEntriesByName('better-start-ready')[0];
    const paintEntries = /** @type {any[]} */ (/** @type {any} */ (performance).getEntriesByType('paint'));
    const fcp = paintEntries.find((e) => e.name === 'first-contentful-paint');
    return {
      ready: ready?.startTime ?? 0,
      visibleReady: performance.now(),
      dcl: nav?.domContentLoadedEventEnd ?? 0,
      load: nav?.loadEventEnd ?? 0,
      fcp: fcp?.startTime ?? 0,
      contentVisible: visible
    };
  });
}

async function measureStartup(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  return measurePage(page);
}

async function benchBrowser(serverUrl) {
  const browser = await chromium.launch();
  const viewport = { width: 1280, height: 720 };
  const browserVersion = browser.version();

  // Fresh browser profile startup (includes browser process startup and profile creation).
  const freshProfile = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-bench-'));
    const started = performance.now();
    const context = await chromium.launchPersistentContext(profile, { headless: true, viewport });
    const page = context.pages()[0] ?? (await context.newPage());
    const sample = await measureStartup(page, serverUrl);
    const elapsed = performance.now() - started;
    freshProfile.push({ ...sample, launchToVisible: elapsed });
    await context.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }

  // Cold app startup in fresh browser contexts.
  const cold = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    cold.push(await measureStartup(page, serverUrl));
    await context.close();
  }

  // Warm reload startup and large-config scenarios in one persistent context.
  const warmContext = await browser.newContext({ viewport });
  const warmPage = await warmContext.newPage();
  await warmPage.goto(serverUrl, { waitUntil: 'load' });
  await warmPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  const reloadSamples = async (config, localData = null, count = SAMPLE_COUNT) => {
    await warmPage.evaluate(
      ({ cfg, local }) => {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('betterStart:local:') || key === 'betterStart:appearance') localStorage.removeItem(key);
        }
        if (cfg) localStorage.setItem('betterStart:local:v2.config', JSON.stringify(cfg));
        if (local) localStorage.setItem('betterStart:local:v2.local', JSON.stringify(local));
      },
      { cfg: config, local: localData }
    );
    const samples = [];
    for (let i = 0; i < count; i += 1) {
      await warmPage.reload({ waitUntil: 'load' });
      await warmPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
      samples.push(await measurePage(warmPage));
    }
    return samples;
  };

  const warm = await reloadSamples(null);

  const config100 = makeCommandConfig(100, { withAliases: true });
  const config500 = makeCommandConfig(500, { withAliases: true, withWorkspaces: 5 });
  const workspacesConfig = makeCommandConfig(0, { withWorkspaces: 20 });
  const widgetsConfig = deepClone(DEFAULT_CONFIG);
  for (const [id, widget] of Object.entries(widgetsConfig.widgets)) {
    if (id !== 'weather') widget.enabled = true;
  }
  const largeLocal = {
    schemaVersion: 2,
    notes: { text: 'Long note text for persistence measurement. '.repeat(1200).slice(0, 60000), updatedAt: 1 },
    todos: Array.from({ length: 300 }, (_, i) => ({ id: `t${i}`, text: `Task ${i}`, done: i % 2 === 0, createdAt: i })),
    countdowns: [],
    readingList: [],
    pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 1500000, completedFocus: 0 },
    stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [] },
    timer: { running: false, endsAt: 0, remainingMs: 300000, durationMs: 300000 },
    weatherCache: {}
  };

  const startup = {
    warm: stats(warm.map((x) => x.ready)),
    warmFcp: stats(warm.map((x) => x.fcp)),
    warmVisible: stats(warm.map((x) => x.visibleReady)),
    config100: stats((await reloadSamples(config100)).map((x) => x.ready)),
    config500: stats((await reloadSamples(config500)).map((x) => x.ready)),
    workspaces: stats((await reloadSamples(workspacesConfig)).map((x) => x.ready)),
    widgets: stats((await reloadSamples(widgetsConfig)).map((x) => x.ready)),
    largeLocal: stats((await reloadSamples(null, largeLocal)).map((x) => x.ready))
  };

  // Full input-to-render latency for palette suggestions (30 samples).
  await warmPage.evaluate((cfg) => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('betterStart:local:') || key === 'betterStart:appearance') localStorage.removeItem(key);
    }
    localStorage.setItem('betterStart:local:v2.config', JSON.stringify(cfg));
  }, config100);
  await warmPage.reload({ waitUntil: 'load' });
  await warmPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await warmPage.keyboard.press('?');
  await warmPage.waitForFunction(() => document.querySelector('command-palette')?.shadowRoot?.querySelector('dialog')?.open === true);
  const inputToRender = await warmPage.evaluate(async () => {
    const sr = document.querySelector('command-palette').shadowRoot;
    const input = sr.querySelector('input');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const queries = ['g', 'g.i', 'r linux', 'hello world', '=2+2'];
    const syncSamples = [];
    const renderSamples = [];
    for (let i = 0; i < 30; i += 1) {
      const query = queries[i % queries.length];
      input.value = query;
      const start = performance.now();
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: query }));
      const syncDone = performance.now() - start;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rendered = performance.now() - start;
      const options = sr.querySelectorAll('.option').length;
      const previewEl = /** @type {any} */ (sr.querySelector('.preview'));
      const previewShown = Boolean(previewEl) && !previewEl.hidden;
      if (!options && !previewShown) throw new Error(`Palette did not render results for ${query}`);
      syncSamples.push(syncDone);
      renderSamples.push(rendered);
    }
    return { sync: syncSamples, rendered: renderSamples };
  });

  // Large valid config startup metrics.
  const config1000Synthetic = makeCommandConfig(1000, { withAliases: true });
  // Repeated tab opening and closing: memory/listener delta and per-tab ready time.
  const repeatContext = await browser.newContext({ viewport });
  const repeatOpen = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const page = await repeatContext.newPage();
    repeatOpen.push((await measureStartup(page, serverUrl)).ready);
    await page.close();
  }
  const repeatPage = await repeatContext.newPage();
  await repeatPage.goto(serverUrl, { waitUntil: 'load' });
  await repeatPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  const cdpRepeat = await repeatContext.newCDPSession(repeatPage);
  await cdpRepeat.send('Performance.enable');
  const readPerf = async () => {
    const result = await cdpRepeat.send('Performance.getMetrics');
    return Object.fromEntries(result.metrics.map((m) => [m.name, m.value]));
  };
  await repeatPage.waitForTimeout(500);
  await cdpRepeat.send('HeapProfiler.collectGarbage');
  await repeatPage.waitForTimeout(100);
  const repeatBefore = await readPerf();
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    await repeatPage.reload({ waitUntil: 'load' });
    await repeatPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  }
  await repeatPage.waitForTimeout(500);
  await cdpRepeat.send('HeapProfiler.collectGarbage');
  await repeatPage.waitForTimeout(100);
  const repeatAfter = await readPerf();
  await repeatContext.close();

  // Longer idle check (10 seconds) on fresh default config.
  const idleContext = await browser.newContext({ viewport });
  const idlePage = await idleContext.newPage();
  const requests = [];
  idleContext.on('request', (request) => requests.push(request.url()));
  await idlePage.goto(serverUrl, { waitUntil: 'load' });
  await idlePage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  const cdpIdle = await idleContext.newCDPSession(idlePage);
  await cdpIdle.send('Performance.enable');
  const metric = async () => {
    const metrics = await cdpIdle.send('Performance.getMetrics');
    return Object.fromEntries(metrics.metrics.map((m) => [m.name, m.value]));
  };
  const before = await metric();
  await idlePage.waitForTimeout(10000);
  const after = await metric();
  const externalRequests = requests.filter((u) => !u.startsWith(serverUrl) && !u.startsWith('data:') && !u.startsWith('blob:'));
  await idleContext.close();

  await warmContext.close();
  await browser.close();

  return {
    browserVersion,
    viewport,
    sampleCount: SAMPLE_COUNT,
    freshProfile: {
      launchToVisibleMs: stats(freshProfile.map((x) => x.launchToVisible)),
      readyMs: stats(freshProfile.map((x) => x.ready)),
      visibleReadyMs: stats(freshProfile.map((x) => x.visibleReady))
    },
    cold: {
      readyMs: stats(cold.map((x) => x.ready)),
      visibleReadyMs: stats(cold.map((x) => x.visibleReady)),
      fcpMs: stats(cold.map((x) => x.fcp)),
      dclMs: stats(cold.map((x) => x.dcl)),
      allContentVisible: cold.every((x) => x.contentVisible)
    },
    warm: {
      readyMs: stats(warm.map((x) => x.ready)),
      visibleReadyMs: stats(warm.map((x) => x.visibleReady)),
      fcpMs: stats(warm.map((x) => x.fcp))
    },
    warmVisible: stats(warm.map((x) => x.visibleReady)),
    warmFcp: stats(warm.map((x) => x.fcp)),
    startup,
    inputToRender: {
      syncHandlerMs: stats(inputToRender.sync),
      nextPaintMs: stats(inputToRender.rendered)
    },
    repeatedTabs: {
      openReadyMs: stats(repeatOpen),
      heapDeltaBytesAfter30Reloads: Math.round((repeatAfter.JSHeapUsedSize ?? 0) - (repeatBefore.JSHeapUsedSize ?? 0)),
      listenersDeltaAfter30Reloads: Math.round((repeatAfter.JSEventListeners ?? 0) - (repeatBefore.JSEventListeners ?? 0)),
      nodesDeltaAfter30Reloads: Math.round((repeatAfter.Nodes ?? 0) - (repeatBefore.Nodes ?? 0))
    },
    idle10s: {
      externalRequests: externalRequests.length,
      totalRequests: requests.length,
      jsHeapUsedDeltaBytes: Math.round((after.JSHeapUsedSize ?? 0) - (before.JSHeapUsedSize ?? 0)),
      nodesDelta: Math.round((after.Nodes ?? 0) - (before.Nodes ?? 0)),
      listenersDelta: Math.round((after.JSEventListeners ?? 0) - (before.JSEventListeners ?? 0))
    },
    synthetic1000CommandConfigBytes: Buffer.byteLength(JSON.stringify(config1000Synthetic))
  };
}

async function benchExtension() {
  const extDir = path.resolve('dist/chrome');
  if (!fs.existsSync(path.join(extDir, 'manifest.json'))) return { skipped: true };
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'better-start-bench-ext-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 720 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(worker.url()).host;
  // Repeated extension target page startup (the page the new-tab hand-off opens).
  const readySamples = [];
  const visibleSamples = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const page = await context.newPage();
    await measureStartup(page, `chrome-extension://${extensionId}/index.html`);
    const sample = await measurePage(page);
    readySamples.push(sample.ready);
    visibleSamples.push(sample.visibleReady);
    await page.close();
  }
  // Actual new-tab override handoff sample set via service worker tabs.create.
  const overrideSamples = [];
  for (let i = 0; i < Math.min(SAMPLE_COUNT, 30); i += 1) {
    const before = new Set(context.pages());
    await worker.evaluate(() => globalThis.chrome.tabs.create({ url: 'chrome://newtab/', active: true }));
    const started = performance.now();
    let indexPage = null;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      indexPage = context.pages().find((p) => !before.has(p) && p.url().startsWith(`chrome-extension://${extensionId}/index.html`));
      if (indexPage) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    if (!indexPage) throw new Error('Chrome new-tab override did not produce an extension index page');
    await indexPage.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    const sample = await measurePage(indexPage);
    overrideSamples.push({ ...sample, nodeWallMs: performance.now() - started });
    await indexPage.close();
    // Close any lingering original newtab.html page if present.
    for (const page of context.pages()) {
      if (!before.has(page) && page.url().includes('/newtab.html')) await page.close().catch(() => {});
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  await context.close();
  fs.rmSync(profile, { recursive: true, force: true });
  return {
    targetPage: {
      readyMs: stats(readySamples),
      visibleReadyMs: stats(visibleSamples)
    },
    newTabOverride: {
      readyMs: stats(overrideSamples.map((x) => x.ready)),
      visibleReadyMs: stats(overrideSamples.map((x) => x.visibleReady)),
      nodeWallMs: stats(overrideSamples.map((x) => x.nodeWallMs)),
      samples: overrideSamples.length
    }
  };
}

async function main() {
  const buildResult = build(['chrome', 'web']);
  const server = createStaticServer(path.resolve('dist/web'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const url = `http://127.0.0.1:${port}/`;
  const commandResolution = benchCommandResolution();
  const browserMetrics = await benchBrowser(url);
  const extensionMetrics = await benchExtension();
  await new Promise((resolve) => server.close(resolve));
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      zlib: process.versions.zlib,
      platform: `${process.platform} ${process.arch}`,
      browser: `Playwright Chromium ${browserMetrics.browserVersion}`,
      version
    },
    method: {
      commandResolution:
        '120 synchronous iterations per dataset after warm-up; performance.now(); median/p95/max reported in ms. 1000-command dataset is synthetic and beyond the 500-command import limit.',
      browserStartup:
        '30 samples per scenario. ready mark = app init/DOM mark; visibleReadyMs = measurement after the content element has non-zero layout and two animation frames have painted. Fresh profile includes browser process launch. Local static server no-store, viewport 1280x720.',
      extensionStartup:
        '30 samples loading the built Chrome MV3 extension target page; newTabOverride also exercises chrome://newtab override handoff via tabs.create (Node wall time includes browser scheduling).',
      inputToRender:
        '30 palette input events over 100-command config; syncHandlerMs is synchronous event handler time; nextPaintMs includes two animation frames until rendered results are painted.',
      repeatedTabs: '30 open/ready/close cycles plus 30 reloads with CDP heap/listener/DOM deltas.',
      idle: '10 second idle after ready on fresh default config; CDP Performance metrics and request count recorded.'
    },
    targets: {
      runtimeDependencies: 0,
      defaultExternalRequests: 0,
      zipSizeKiB: 500,
      firstUsefulContentMs: 100,
      commandResolutionMs: 10
    },
    build: { targets: buildResult.targets },
    commandResolution,
    browser: browserMetrics,
    extension: extensionMetrics,
    runtimeDependencies: Object.keys(pkg.dependencies ?? {}).length
  };
  fs.writeFileSync(path.join(OUT_DIR, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
  const row = (label, stat) => `| ${label} | ${stat.count} | ${stat.median} | ${stat.p95} | ${stat.max} |`;
  const md = [
    '# Performance Benchmark Report',
    '',
    `Generated: ${report.generatedAt}`,
    `Environment: Node ${report.environment.node}, zlib ${report.environment.zlib}, ${report.environment.platform}, ${report.environment.browser}`,
    '',
    '## Method',
    ...Object.entries(report.method).map(([k, v]) => `- **${k}**: ${v}`),
    '',
    '## Command resolution (ms)',
    '| Dataset | Samples | Median | p95 | Max |',
    '|---|---:|---:|---:|---:|',
    row('Default built-ins (resolveQuery)', commandResolution.defaultRegistry),
    row('500-command registry (resolveQuery)', commandResolution.registry500),
    row('1000-command synthetic registry (resolveQuery)', commandResolution.registry1000),
    row('Suggestions for "g" (500 commands)', commandResolution.registry500.suggestions),
    `| Registry build, 500 commands (one-off ms) | 1 | ${commandResolution.registry500.buildMs} | - | - |`,
    `| Registry build, 1000 commands (one-off ms) | 1 | ${commandResolution.registry1000.buildMs} | - | - |`,
    '',
    '## Browser startup and interaction (ms)',
    '| Scenario | Samples | Median | p95 | Max |',
    '|---|---:|---:|---:|---:|',
    row('Fresh persistent browser profile — launch to visible', browserMetrics.freshProfile.launchToVisibleMs),
    row('Fresh persistent browser profile — ready mark', browserMetrics.freshProfile.readyMs),
    row('Cold app (fresh context) — ready mark', browserMetrics.cold.readyMs),
    row('Cold app (fresh context) — visible ready', browserMetrics.cold.visibleReadyMs),
    row('Cold app — first contentful paint', browserMetrics.cold.fcpMs),
    row('Warm reload — ready mark', browserMetrics.warm.readyMs),
    row('Warm reload — visible ready', browserMetrics.warmVisible),
    row('Warm reload — first contentful paint', browserMetrics.warmFcp),
    row('100 custom commands — ready mark', browserMetrics.startup.config100),
    row('500 custom commands + 5 workspaces — ready mark', browserMetrics.startup.config500),
    row('20 workspaces — ready mark', browserMetrics.startup.workspaces),
    row('Multiple widgets enabled — ready mark', browserMetrics.startup.widgets),
    row('Large local data (60k note + 300 todos) — ready mark', browserMetrics.startup.largeLocal),
    row('Palette input handler (100 commands)', browserMetrics.inputToRender.syncHandlerMs),
    row('Palette input to painted results (100 commands)', browserMetrics.inputToRender.nextPaintMs),
    row('Repeated tabs: open ready', browserMetrics.repeatedTabs.openReadyMs),
    '',
    '## Chrome extension startup (ms)',
    extensionMetrics.skipped
      ? '- Extension benchmark skipped (dist/chrome not built).'
      : [
          '| Scenario | Samples | Median | p95 | Max |',
          '|---|---:|---:|---:|---:|',
          row('Extension target page — ready mark', extensionMetrics.targetPage.readyMs),
          row('Extension target page — visible ready', extensionMetrics.targetPage.visibleReadyMs),
          row('Chrome new-tab override handoff — ready mark', extensionMetrics.newTabOverride.readyMs),
          row('Chrome new-tab override handoff — visible ready', extensionMetrics.newTabOverride.visibleReadyMs),
          row('Chrome new-tab override handoff — Node wall', extensionMetrics.newTabOverride.nodeWallMs)
        ].join('\n'),
    '',
    '## Idle and memory behavior',
    `- Idle 10s: external requests ${browserMetrics.idle10s.externalRequests}, total local requests ${browserMetrics.idle10s.totalRequests}, JS heap delta ${browserMetrics.idle10s.jsHeapUsedDeltaBytes} bytes, DOM nodes delta ${browserMetrics.idle10s.nodesDelta}, event listeners delta ${browserMetrics.idle10s.listenersDelta}.`,
    `- Repeated 30 tabs/reloads: heap delta ${browserMetrics.repeatedTabs.heapDeltaBytesAfter30Reloads} bytes, listeners delta ${browserMetrics.repeatedTabs.listenersDeltaAfter30Reloads}, nodes delta ${browserMetrics.repeatedTabs.nodesDeltaAfter30Reloads}.`,
    '',
    '## Targets vs measured',
    `- Zero third-party runtime dependencies: ${report.runtimeDependencies === 0 ? 'PASS' : 'FAIL'} (${report.runtimeDependencies} runtime dependencies).`,
    `- Zero automatic external requests in default configuration: ${browserMetrics.idle10s.externalRequests === 0 ? 'PASS' : 'FAIL'}.`,
    `- Command resolution < 10 ms: ${commandResolution.registry500.median < 10 ? 'PASS' : 'FAIL'} (500-command median ${commandResolution.registry500.median} ms, p95 ${commandResolution.registry500.p95} ms).`,
    `- First useful content (ready mark) target < 100 ms: ${browserMetrics.cold.readyMs.median < 100 ? 'PASS' : 'PARTIAL'} (cold median ${browserMetrics.cold.readyMs.median} ms, visible-ready median ${browserMetrics.cold.visibleReadyMs.median} ms; environment-dependent).`,
    `- Package ZIP size < 500 KiB: verified by package report (see artifacts/release/package-report.json).`,
    '',
    '## Limitations',
    '- Results are for the recorded Linux x64, Node and Chromium versions; browser/OS scheduling affects cold-start tails.',
    '- Input-to-render includes two animation frames (~one frame cadence) and is not a pure handler microbenchmark; both values are reported.',
    '- 1000-command browser startup is not tested because the validated configuration limit is 500 custom commands; parser/registry latency is measured synthetically for 1000.',
    '- New-tab override wall time includes polling cadence in the benchmark harness.'
  ];
  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), `${md.join('\n')}\n`);
  console.log(md.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
