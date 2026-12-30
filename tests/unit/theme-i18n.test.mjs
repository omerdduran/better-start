import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import en from '../../src/locales/en.js';
import tr from '../../src/locales/tr.js';
import de from '../../src/locales/de.js';
import { resolveLanguage, setLanguage, t, hasKey, formatNumber, translateError } from '../../src/locales/index.js';
import {
  PALETTES,
  VISUAL_STYLES,
  LAYOUTS,
  FONT_PRESETS,
  PATTERNS,
  getPatternImage,
  resolvePaletteId,
  buildPaletteTokens
} from '../../src/core/appearance.js';
import { computeThemeState } from '../../src/themes/apply.js';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { parseShortcut, matchesShortcut, eventToShortcut, isValidShortcut } from '../../src/core/shortcuts.js';
import { deepClone } from '../../src/core/utils.js';

test('all locales have identical key sets and no duplicates', () => {
  const enKeys = Object.keys(en).sort();
  const trKeys = Object.keys(tr).sort();
  const deKeys = Object.keys(de).sort();
  assert.deepEqual(trKeys, enKeys);
  assert.deepEqual(deKeys, enKeys);
  assert.ok(enKeys.length > 300);
  for (const locale of [en, tr, de]) {
    const seen = new Set();
    for (const key of Object.keys(locale)) {
      assert.equal(seen.has(key), false, `duplicate key ${key}`);
      seen.add(key);
      assert.equal(typeof locale[key], 'string');
      assert.ok(locale[key].length > 0);
    }
  }
});

test('every literal translation key used in source exists in fallback locale', () => {
  const root = path.resolve('src');
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (full.endsWith('.js')) files.push(full);
    }
  };
  walk(root);
  const missing = new Set();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*'([^']+)'/g)) {
      if (!(match[1] in en)) missing.add(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('language resolution, fallback, interpolation and formatting', () => {
  assert.equal(resolveLanguage('auto', ['tr-TR', 'en-US']), 'tr');
  assert.equal(resolveLanguage('auto', ['de-AT']), 'de');
  assert.equal(resolveLanguage('auto', ['fr-FR']), 'en');
  assert.equal(resolveLanguage('tr', ['en-US']), 'tr');
  assert.equal(setLanguage('tr', []), 'tr');
  assert.equal(t('common.settings'), 'Ayarlar');
  assert.equal(t('settings.general.layoutInfo', { layout: 'classic' }), 'Geçerli düzen: classic');
  assert.equal(t('does.not.exist'), 'does.not.exist');
  assert.equal(setLanguage('en', []), 'en');
  assert.equal(setLanguage('auto', ['fr-FR']), 'en');
  assert.ok(hasKey('common.settings'));
  assert.equal(formatNumber(1234.5, { minimumFractionDigits: 1 }), '1,234.5');
  assert.equal(translateError({ code: 'url.scheme' }), en['validation.url.scheme']);
  assert.equal(translateError({ code: 'command.missing_params', params: { params: '2' } }), 'Missing parameters: 2');
  assert.equal(translateError({ message: 'custom' }), 'custom');
});

test('palette, style, layout, font and pattern registries are complete and unique', () => {
  assert.equal(PALETTES.length, 12);
  assert.equal(new Set(PALETTES.map((p) => p.id)).size, 12);
  assert.equal(VISUAL_STYLES.length, 12);
  assert.equal(new Set(VISUAL_STYLES).size, 12);
  assert.equal(LAYOUTS.length, 10);
  assert.equal(new Set(LAYOUTS).size, 10);
  for (const id of [...PALETTES.map((p) => p.id)]) {
    assert.ok(`theme.palette.${id}` in en);
  }
  for (const style of VISUAL_STYLES) assert.ok(`theme.style.${style}` in en);
  for (const layout of LAYOUTS) assert.ok(`theme.layout.${layout}` in en);
  for (const font of Object.keys(FONT_PRESETS)) assert.ok(`theme.font.${font}` in en);
  for (const pattern of PATTERNS) assert.ok(`settings.layout.pattern.${pattern}` in en);
  for (const palette of PALETTES) {
    for (const token of ['background', 'surface', 'text', 'accent', 'border', 'focus', 'error', 'success']) {
      assert.ok(palette.tokens[token], `${palette.id} missing ${token}`);
    }
  }
  assert.equal(getPatternImage('dots', 0.1).includes('radial-gradient'), true);
  assert.equal(getPatternImage('none', 0.1), '');
  assert.ok(buildPaletteTokens('nord', { accent: '#ff0000' })['--color-accent'] === '#ff0000');
  assert.ok(buildPaletteTokens('nord', { accent: 'bad' })['--color-accent'] !== 'bad');
});

test('theme resolution handles system dark/light, custom overrides, density and reduced motion', () => {
  assert.equal(resolvePaletteId({ palette: 'better-start-light', themeMode: 'system' }, false), 'better-start-light');
  assert.equal(resolvePaletteId({ palette: 'better-start-light', themeMode: 'system' }, true), 'better-start-dark');
  assert.equal(resolvePaletteId({ palette: 'better-start-dark', themeMode: 'light' }, false), 'better-start-light');
  assert.equal(resolvePaletteId({ palette: 'nord', themeMode: 'system' }, false), 'nord');

  const config = deepClone(DEFAULT_CONFIG);
  config.appearance.palette = 'nord';
  config.appearance.themeMode = 'custom';
  config.appearance.custom.accent = '#ff0000';
  config.appearance.density = 'compact';
  config.appearance.motion = 'system';
  config.appearance.fontFamily = 'mono';
  config.appearance.layoutConfig.columns = 5;
  const state = computeThemeState(config, false, true);
  assert.equal(state.attributes.palette, 'nord');
  assert.equal(state.cssVars['--color-accent'], '#ff0000');
  assert.equal(state.cssVars['--font-family'], FONT_PRESETS.mono);
  assert.equal(state.cssVars['--grid-columns'], '5');
  assert.equal(state.cssVars['--control-height'], '34px');
  assert.equal(state.cssVars['--transition-speed'], '0ms');
  assert.equal(state.attributes.motion, 'reduce');

  const editorial = deepClone(DEFAULT_CONFIG);
  editorial.appearance.visualStyle = 'editorial';
  const es = computeThemeState(editorial, false, false);
  assert.equal(es.cssVars['--font-family'], FONT_PRESETS.editorial);
  assert.equal(es.cssVars['--radius-factor'], '0.35');

  const terminal = deepClone(DEFAULT_CONFIG);
  terminal.appearance.layout = 'terminal';
  terminal.appearance.layoutConfig.columns = 3;
  const ts = computeThemeState(terminal, true, false);
  assert.equal(ts.attributes.layout, 'terminal');
  assert.equal(ts.attributes['show-commands'], 'true');
  assert.equal(ts.cssVars['--grid-columns'], '3');
});

test('shortcut parsing and matching', () => {
  assert.equal(isValidShortcut('Mod+Shift+K'), true);
  assert.equal(isValidShortcut('Mod+Shift+,'), true);
  assert.equal(isValidShortcut('Alt+ArrowDown'), true);
  assert.equal(isValidShortcut('Mod+'), false);
  assert.equal(isValidShortcut('NotAKey'), false);
  assert.equal(isValidShortcut(''), false);
  const parsed = parseShortcut('Mod+Shift+K');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.mod, true);
  assert.equal(parsed.value.shift, true);
  assert.equal(parsed.value.key, 'K');
  const event = { key: 'K', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true };
  assert.equal(matchesShortcut(event, 'Mod+Shift+K', { isMac: false }), true);
  const macEvent = { key: 'K', ctrlKey: false, metaKey: true, altKey: false, shiftKey: true };
  assert.equal(matchesShortcut(macEvent, 'Mod+Shift+K', { isMac: true }), true);
  assert.equal(matchesShortcut(event, 'Alt+K', { isMac: false }), false);
  assert.equal(eventToShortcut({ ...event, key: 'k' }, { isMac: false }), 'Mod+Shift+K');
});
