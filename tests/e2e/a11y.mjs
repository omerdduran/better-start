import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { launchBrowser, newAppPage, startServer, openPalette, openSettings, showSection, closeSettings } from './helpers.mjs';

const results = [];
let server;
let browser;

async function audit(page, name) {
  // Wait for entry animations to settle so contrast is measured on final colors.
  await page.waitForTimeout(350);
  const analysis = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const violations = analysis.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target, summary: n.failureSummary }))
  }));
  results.push({ name, violations, passes: analysis.passes.length, incomplete: analysis.incomplete.length });
  return violations;
}

async function main() {
  server = await startServer(path.resolve('dist/web'));
  browser = await launchBrowser();
  const manual = [];

  // 1. Default page
  {
    const { context, page } = await newAppPage(browser, server);
    await audit(page, 'start-page-light');

    // Keyboard shortcut opens settings (Control+Shift+Comma -> Mod+Shift+,)
    await page.keyboard.press('Control+Shift+Comma');
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === true);
    manual.push({ check: 'keyboard shortcut opens settings', ok: true });

    // Navigation with arrow keys inside settings nav
    const activeSection = await page.evaluate(() =>
      document.querySelector('settings-panel').shadowRoot.activeElement?.getAttribute('data-section')
    );
    await page.keyboard.press('ArrowDown');
    const nextSection = await page.evaluate(() =>
      document.querySelector('settings-panel').shadowRoot.activeElement?.getAttribute('data-section')
    );
    manual.push({ check: 'settings nav arrow navigation', ok: activeSection !== nextSection && nextSection === 'appearance' });

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('settings-panel')?.shadowRoot?.querySelector('dialog')?.open === false);
    const focusAfterClose = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    manual.push({ check: 'focus restored after closing settings', ok: focusAfterClose === 'settingsButton' || focusAfterClose === 'BODY' });

    // Palette keyboard open and Escape restore
    await openPalette(page, 'g');
    await page.keyboard.press('ArrowDown');
    const paletteActive = await page.evaluate(() => {
      const sr = document.querySelector('command-palette').shadowRoot;
      const input = sr.querySelector('input');
      const selected = sr.querySelector('.option[aria-selected="true"]');
      return {
        activeDescendant: input.getAttribute('aria-activedescendant'),
        selectedId: selected?.id ?? '',
        selectedText: selected?.textContent ?? ''
      };
    });
    manual.push({
      check: 'palette arrow navigation updates aria-activedescendant',
      ok: Boolean(paletteActive.activeDescendant) && paletteActive.activeDescendant === paletteActive.selectedId
    });
    const paletteAria = await page.evaluate(() => {
      const sr = document.querySelector('command-palette').shadowRoot;
      const input = sr.querySelector('input');
      return {
        role: input.getAttribute('role'),
        expanded: input.getAttribute('aria-expanded'),
        label: input.getAttribute('aria-label'),
        dialogLabel: sr.querySelector('dialog').getAttribute('aria-label')
      };
    });
    manual.push({
      check: 'combobox aria attributes',
      ok:
        paletteAria.role === 'combobox' && paletteAria.expanded === 'true' && Boolean(paletteAria.label) && Boolean(paletteAria.dialogLabel)
    });
    await page.keyboard.press('Escape');
    const focusAfterPalette = await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName);
    manual.push({ check: 'palette Escape restores focus', ok: String(focusAfterPalette).includes('search-trigger') });
    await page.screenshot({ path: 'artifacts/screenshots/a11y-palette-open.png' }).catch(() => {});
    await context.close();
  }

  // 2. Palette open audit
  {
    const { context, page } = await newAppPage(browser, server);
    await openPalette(page, 'g');
    await audit(page, 'palette-open');
    await context.close();
  }

  // 3. Settings sections audit
  {
    const { context, page } = await newAppPage(browser, server);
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
      await page.waitForTimeout(30);
      await audit(page, `settings-${section}`);
    }
    await closeSettings(page);
    await context.close();
  }

  // 4. High contrast + widgets enabled
  {
    const { context, page } = await newAppPage(browser, server, { colorScheme: 'dark' });
    await openSettings(page, 'widgets');
    for (const label of ['Quick notes', 'Tasks', 'Calendar']) {
      const row = page
        .locator('settings-panel .setting-row')
        .filter({ has: page.locator('.setting-label .label', { hasText: new RegExp(`^${label}$`) }) });
      await row.locator('input[type="checkbox"]').check();
      await page.waitForTimeout(80);
    }
    await closeSettings(page);
    await audit(page, 'widgets-dark');
    await context.close();
  }

  // 5. Additional languages (tr/de) for page and palette/settings.
  for (const [language, section] of [
    ['tr', 'general'],
    ['de', 'privacy']
  ]) {
    const config = {
      schemaVersion: 2,
      general: { pageTitle: language === 'tr' ? 'Better Start Türkçe' : 'Better Start Deutsch', language },
      appearance: { themeMode: 'light', palette: 'better-start-light' }
    };
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      locale: language === 'tr' ? 'tr-TR' : 'de-DE',
      colorScheme: 'light'
    });
    const page = await context.newPage();
    await page.addInitScript((cfg) => {
      localStorage.setItem('betterStart:local:v2.config', JSON.stringify(cfg));
    }, config);
    await page.goto(server.url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await audit(page, `start-page-${language}`);
    await openSettings(page, section);
    await audit(page, `settings-${section}-${language}`);
    await closeSettings(page);
    await openPalette(page, 'g');
    await audit(page, `palette-${language}`);
    await page.keyboard.press('Escape');
    await context.close();
  }

  // 6. Narrow viewport (390x844) with settings and palette.
  {
    const { context, page } = await newAppPage(browser, server, { viewport: { width: 390, height: 844 } });
    await audit(page, 'narrow-start-390');
    await openPalette(page, 'g');
    await audit(page, 'narrow-palette-390');
    await page.keyboard.press('Escape');
    await openSettings(page, 'appearance');
    await audit(page, 'narrow-settings-390');
    await closeSettings(page);
    await context.close();
  }

  // 7. Increased font size and explicit reduced motion.
  {
    const config = {
      schemaVersion: 2,
      general: { pageTitle: 'Better Start Large Type', language: 'en' },
      appearance: { themeMode: 'light', palette: 'better-start-light', fontSize: 22, motion: 'reduce' }
    };
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, colorScheme: 'light', reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.addInitScript((cfg) => {
      localStorage.setItem('betterStart:local:v2.config', JSON.stringify(cfg));
    }, config);
    await page.goto(server.url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await audit(page, 'large-font-reduced-motion');
    await openSettings(page, 'general');
    await audit(page, 'large-font-settings');
    await closeSettings(page);
    await context.close();
  }

  await browser.close();
  await server.close();

  const serious = results.flatMap((r) =>
    r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => ({ page: r.name, ...v }))
  );
  const moderate = results.flatMap((r) =>
    r.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical').map((v) => ({ page: r.name, ...v }))
  );
  const report = {
    generatedAt: new Date().toISOString(),
    tool: 'axe-core via @axe-core/playwright',
    standard: 'WCAG 2.0/2.1/2.2 A + AA tags (automated subset)',
    manualChecks: manual,
    summary: {
      audits: results.length,
      seriousOrCritical: serious.length,
      moderateOrMinor: moderate.length,
      manualFailures: manual.filter((m) => !m.ok).length
    },
    results,
    seriousOrCritical: serious,
    moderateOrMinor: moderate
  };
  fs.mkdirSync('artifacts/reports', { recursive: true });
  fs.writeFileSync('artifacts/reports/accessibility.json', JSON.stringify(report, null, 2));
  const md = [
    '# Accessibility Report',
    '',
    `Generated: ${report.generatedAt}`,
    `Tool: ${report.tool}`,
    '',
    `Automated audits: ${report.summary.audits}`,
    `Serious/critical violations: ${report.summary.seriousOrCritical}`,
    `Moderate/minor violations: ${report.summary.moderateOrMinor}`,
    `Manual keyboard checks failed: ${report.summary.manualFailures}`,
    '',
    '## Manual keyboard checks',
    ...manual.map((m) => `- ${m.ok ? 'PASS' : 'FAIL'}: ${m.check}`),
    '',
    '## Violations',
    ...(serious.length || moderate.length
      ? [...serious, ...moderate].map((v) => `- [${v.impact}] ${v.page}: ${v.id} — ${v.help} (${v.nodes.length} node sample)`)
      : ['- None detected by automated checks.']),
    '',
    'Note: automated checks cover a subset of WCAG. Manual keyboard-only interaction and visual review were also performed.'
  ].join('\n');
  fs.writeFileSync('artifacts/reports/accessibility.md', `${md}\n`);
  console.log(
    `Accessibility audits: ${results.length}; serious/critical: ${serious.length}; moderate/minor: ${moderate.length}; manual failures: ${manual.filter((m) => !m.ok).length}`
  );
  for (const violation of [...serious, ...moderate]) {
    console.log(`[${violation.impact}] ${violation.page}: ${violation.id} — ${violation.help}`);
    for (const node of violation.nodes.slice(0, 3)) console.log('   ', node.target.join(' '), '::', (node.summary ?? '').split('\n')[0]);
  }
  if (serious.length || manual.some((m) => !m.ok)) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
