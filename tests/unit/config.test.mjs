import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, BUILTIN_COMMANDS, SCHEMA_VERSION } from '../../src/core/defaults.js';
import { validateConfig, validateLocalData, LIMITS } from '../../src/core/validation.js';
import { detectFormat, migrateLegacy, migrateToCurrent } from '../../src/core/migrations.js';
import { exportConfiguration, exportTheme, importTheme, parseImportText, prepareImport, ImportError } from '../../src/core/config-io.js';
import { deepClone } from '../../src/core/utils.js';

function clone() {
  return deepClone(DEFAULT_CONFIG);
}

test('default config is valid and complete', () => {
  const result = validateConfig(DEFAULT_CONFIG);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.errors.length, 0);
  assert.equal(result.config.schemaVersion, SCHEMA_VERSION);
  assert.equal(result.config.privacy.weather, false);
  assert.equal(result.config.widgets.weather.enabled, false);
  assert.equal(result.config.privacy.sync, false);
  assert.equal(BUILTIN_COMMANDS.length > 0, true);
  assert.equal(Object.isFrozen(BUILTIN_COMMANDS[0]), true);
});

test('validation rejects wrong types, schema, and unknown properties are stripped with warnings', () => {
  const wrongSchema = clone();
  wrongSchema.schemaVersion = 1;
  assert.equal(validateConfig(wrongSchema).ok, false);

  assert.equal(validateConfig(null).ok, false);
  assert.equal(validateConfig([]).ok, false);

  const bad = clone();
  bad.general.focusPage = 'yes';
  bad.appearance.fontSize = 99;
  bad.appearance.custom.accent = 'not-a-color';
  bad.privacy.sync = 'true';
  bad.widgets.clock.showSeconds = 1;
  const res = validateConfig(bad);
  assert.equal(res.ok, false);
  const codes = res.errors.map((e) => e.code);
  assert.ok(codes.includes('type.boolean'));
  assert.ok(codes.includes('number.range'));
  assert.ok(codes.includes('color.invalid'));

  const unknown = clone();
  unknown.foo = 'bar';
  unknown.general.unknown = true;
  const un = validateConfig(unknown);
  assert.equal(un.ok, true);
  assert.ok(un.warnings.some((w) => w.code === 'unknown.property'));
  assert.equal(un.config.foo, undefined);
  assert.equal(un.config.general.unknown, undefined);
});

test('URL, template and command validation', () => {
  const badProtocol = clone();
  badProtocol.commands.custom = { x: { url: 'javascript:alert(1)' } };
  assert.equal(validateConfig(badProtocol).ok, false);

  const dataUrl = clone();
  dataUrl.commands.custom = { x: { url: 'data:text/html,hi' } };
  assert.equal(validateConfig(dataUrl).ok, false);

  const badTemplate = clone();
  badTemplate.commands.custom = { x: { url: 'https://example.com', searchTemplate: '/search?q={' } };
  assert.equal(validateConfig(badTemplate).ok, false);

  const missingPlaceholder = clone();
  missingPlaceholder.commands.custom = { x: { url: 'https://example.com', searchTemplate: '/search' } };
  const mres = validateConfig(missingPlaceholder);
  assert.equal(mres.ok, false);
  assert.ok(mres.errors.some((e) => e.code === 'template.missing_placeholder'));

  const relativeTemplate = clone();
  relativeTemplate.commands.custom = { x: { url: 'https://example.com', searchTemplate: '/search?q={}' } };
  assert.equal(validateConfig(relativeTemplate).ok, true);

  const positional = clone();
  positional.commands.custom = { repo: { url: 'https://github.com/{1}/{2}', name: 'Repo' } };
  assert.equal(validateConfig(positional).ok, true);

  const badKey = clone();
  badKey.commands.custom = { 'bad key': { url: 'https://example.com' } };
  assert.equal(validateConfig(badKey).ok, false);
});

test('alias collisions and parent references are validated', () => {
  const aliasKeyConflict = clone();
  aliasKeyConflict.commands.custom = { foo: { url: 'https://example.com', aliases: ['g'] } };
  assert.equal(validateConfig(aliasKeyConflict).ok, false);

  const aliasDuplicate = clone();
  aliasDuplicate.commands.custom = {
    one: { url: 'https://example.com', aliases: ['same'] },
    two: { url: 'https://example.org', aliases: ['same'] }
  };
  assert.equal(validateConfig(aliasDuplicate).ok, false);

  const missingParent = clone();
  missingParent.commands.custom = { 'x.y': { url: 'https://example.com', parent: 'nope' } };
  assert.equal(validateConfig(missingParent).ok, false);

  const validNested = clone();
  validNested.commands.custom = { 'x.y': { url: 'https://example.com', parent: 'g' } };
  assert.equal(validateConfig(validNested).ok, true);
});

test('collection limits and ranges are enforced', () => {
  const tooMany = clone();
  for (let i = 0; i < LIMITS.maxCommands + 1; i += 1) {
    tooMany.commands.custom[`k${i}`] = { url: 'https://example.com' };
  }
  assert.equal(validateConfig(tooMany).ok, false);

  const columns = clone();
  columns.appearance.layoutConfig.columns = 99;
  assert.equal(validateConfig(columns).ok, false);

  const maxWidth = clone();
  maxWidth.appearance.layoutConfig.maxWidth = 100;
  assert.equal(validateConfig(maxWidth).ok, false);
});

test('background validation rejects unsafe gradients and unmuted video', () => {
  const badGradient = clone();
  badGradient.appearance.background.type = 'gradient';
  badGradient.appearance.background.gradient = 'linear-gradient(red, blue); background-image:url(https://evil.example)';
  assert.equal(validateConfig(badGradient).ok, false);

  const urlGradient = clone();
  urlGradient.appearance.background.type = 'gradient';
  urlGradient.appearance.background.gradient = 'linear-gradient(url(https://evil.example), #fff)';
  assert.equal(validateConfig(urlGradient).ok, false);

  const validGradient = clone();
  validGradient.appearance.background.type = 'gradient';
  validGradient.appearance.background.gradient = 'linear-gradient(135deg, #111214, #1f2937)';
  assert.equal(validateConfig(validGradient).ok, true);

  const unmuted = clone();
  unmuted.appearance.background.type = 'video';
  unmuted.appearance.background.videoMuted = false;
  assert.equal(validateConfig(unmuted).ok, false);
});

test('workspaces, launch groups, search engines and bangs validation', () => {
  const emptyWorkspace = clone();
  emptyWorkspace.workspaces.items = [];
  assert.equal(validateConfig(emptyWorkspace).ok, false);

  const dupWorkspace = clone();
  dupWorkspace.workspaces.items.push({ ...deepClone(dupWorkspace.workspaces.items[0]) });
  assert.equal(validateConfig(dupWorkspace).ok, false);

  const activeMissing = clone();
  activeMissing.workspaces.activeId = 'missing';
  const res = validateConfig(activeMissing);
  assert.equal(res.ok, true);
  assert.equal(res.config.workspaces.activeId, 'default');
  assert.ok(res.warnings.some((w) => w.code === 'workspace.active_missing'));

  const badGroup = clone();
  badGroup.launchGroups = [
    { id: 'x', name: 'Bad', items: [{ label: 'x', url: 'javascript:alert(1)' }], openIn: 'tabs', background: false, pinned: false }
  ];
  assert.equal(validateConfig(badGroup).ok, false);

  const goodGroup = clone();
  goodGroup.launchGroups = [
    {
      id: 'thesis',
      name: 'Thesis',
      items: [{ label: 'Portal', url: 'https://example.edu' }],
      openIn: 'tabs',
      background: false,
      pinned: false
    }
  ];
  assert.equal(validateConfig(goodGroup).ok, true);

  const unknownEngine = clone();
  unknownEngine.search.engine = 'nope';
  assert.equal(validateConfig(unknownEngine).ok, false);

  const customEngine = clone();
  customEngine.search.customEngines = { mys: { name: 'Mine', template: 'https://search.example/?q={}' } };
  customEngine.search.engine = 'mys';
  assert.equal(validateConfig(customEngine).ok, true);

  const badEngine = clone();
  badEngine.search.customEngines = { mys: { name: 'Mine', template: 'https://search.example/?q=fixed' } };
  assert.equal(validateConfig(badEngine).ok, false);

  const badBang = clone();
  badBang.search.bangs.w = { name: 'Bad', template: 'javascript:alert({})' };
  assert.equal(validateConfig(badBang).ok, false);

  const badShortcut = clone();
  badShortcut.shortcuts.openPalette = 'NotARealKey';
  assert.equal(validateConfig(badShortcut).ok, false);
});

test('legacy flat storage migration preserves user data and privacy defaults', () => {
  const legacy = {
    theme: 'custom',
    customThemeBackground: '#102030',
    customThemeText: '#f0f0f0',
    customThemeTextSubtle: '#a0a0a0',
    customThemeAccent: '#ff8800',
    defaultSearch: 'brave',
    newTab: false,
    focusPage: false,
    pageTitle: 'My Start',
    settingsIconHoverOnly: true,
    commandsColumns: 6,
    customCommands: { ghrepo: { name: 'Repo', url: 'https://github.com', searchTemplate: '/search?q={}' } },
    deletedCommands: ['u'],
    commandsOrder: ['g', 'ghrepo'],
    clockEnabled: true,
    clock24h: true,
    clockShowDate: false,
    clockShowSeconds: true,
    clockSecondaryTimezones: 'London=Europe/London',
    weatherEnabled: true,
    weatherLocation: 'Berlin',
    weatherF: true,
    weatherHumidity: false,
    weatherWind: true,
    weatherUV: false
  };
  assert.equal(detectFormat(legacy), 'legacy-flat');
  const migrated = migrateLegacy(legacy);
  assert.equal(migrated.ok, true, JSON.stringify(migrated.errors));
  const c = migrated.config;
  assert.equal(c.schemaVersion, 2);
  assert.equal(c.appearance.themeMode, 'custom');
  assert.equal(c.appearance.custom.background, '#102030');
  assert.equal(c.appearance.custom.accent, '#ff8800');
  assert.equal(c.search.engine, 'brave');
  assert.equal(c.search.openInNewTab, false);
  assert.equal(c.general.focusPage, false);
  assert.equal(c.general.pageTitle, 'My Start');
  assert.equal(c.general.settingsIconHoverOnly, true);
  assert.equal(c.appearance.layoutConfig.columns, 6);
  assert.equal(c.commands.custom.ghrepo.name, 'Repo');
  assert.deepEqual(c.commands.deleted, ['u']);
  assert.deepEqual(c.commands.order, ['g', 'ghrepo']);
  assert.equal(c.widgets.clock.format24h, true);
  assert.equal(c.widgets.clock.showDate, false);
  assert.equal(c.widgets.clock.showSeconds, true);
  assert.equal(c.widgets.clock.secondaryTimezones, 'London=Europe/London');
  assert.equal(c.widgets.weather.enabled, true);
  assert.equal(c.privacy.weather, true);
  assert.equal(c.widgets.weather.location, 'Berlin');
  assert.equal(c.widgets.weather.units, 'fahrenheit');
  assert.equal(c.widgets.weather.humidity, false);
  assert.equal(c.widgets.weather.uv, false);

  // Absent weatherEnabled means disabled for privacy (new safe default).
  const noWeather = migrateLegacy({ defaultSearch: 'google' });
  assert.equal(noWeather.ok, true);
  assert.equal(noWeather.config.widgets.weather.enabled, false);
  assert.equal(noWeather.config.privacy.weather, false);

  // Old export format
  const oldExport = {
    settings: { theme: 'dark', defaultSearch: 'ecosia', weatherEnabled: false, pageTitle: 'Exported' },
    customCommands: { x: { name: 'X', url: 'https://example.com' } },
    deletedCommands: ['f'],
    commandsOrder: ['x']
  };
  assert.equal(detectFormat(oldExport), 'legacy-export');
  const exp = migrateToCurrent(oldExport);
  assert.equal(exp.ok, true, JSON.stringify(exp.errors));
  assert.equal(exp.migrated, true);
  assert.equal(exp.config.appearance.themeMode, 'dark');
  assert.equal(exp.config.general.pageTitle, 'Exported');
  assert.equal(exp.config.commands.custom.x.url, 'https://example.com');
  assert.deepEqual(exp.config.commands.deleted, ['f']);
});

test('legacy migration rejects invalid legacy commands without silently accepting', () => {
  const bad = migrateLegacy({ customCommands: { x: { url: 'javascript:alert(1)' } } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
});

test('local data validation enforces limits and shapes', () => {
  const valid = {
    schemaVersion: 2,
    notes: { text: 'hello', updatedAt: 123 },
    todos: [{ id: 't1', text: 'Task', done: false, createdAt: 1 }],
    countdowns: [{ id: 'c1', name: 'Launch', target: new Date().toISOString() }],
    readingList: [{ id: 'r1', title: 'Site', url: 'https://example.com', addedAt: 1 }],
    pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 1000, completedFocus: 2 },
    stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [100, 200] },
    timer: { running: false, endsAt: 0, remainingMs: 5000, durationMs: 5000 },
    weatherCache: {}
  };
  assert.equal(validateLocalData(valid).ok, true);
  const invalid = { ...valid, todos: [{ id: 't', text: '', done: false }], readingList: [{ id: 'r', title: 'x', url: 'javascript:1' }] };
  assert.equal(validateLocalData(invalid).ok, false);
  assert.equal(validateLocalData({ ...valid, schemaVersion: 1 }).ok, false);
  assert.equal(validateLocalData({ ...valid, notes: { text: 'x'.repeat(LIMITS.maxNotesLength + 1) } }).ok, false);
});

test('configuration export is stable and never includes local data by default', () => {
  const config = clone();
  config.general.pageTitle = 'Stable';
  const local = validateLocalData({
    schemaVersion: 2,
    notes: { text: 'private note', updatedAt: 1 },
    todos: [],
    countdowns: [],
    readingList: [],
    pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 1000, completedFocus: 0 },
    stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [] },
    timer: { running: false, endsAt: 0, remainingMs: 1000, durationMs: 1000 },
    weatherCache: {}
  }).data;
  const a = exportConfiguration(config);
  const b = exportConfiguration(config);
  assert.equal(a, b);
  const parsed = JSON.parse(a);
  assert.equal(parsed.general.pageTitle, 'Stable');
  assert.equal('localData' in parsed, false);
  assert.equal(a.includes('private note'), false);

  const withLocal = JSON.parse(exportConfiguration(config, local, { includeLocal: true }));
  assert.equal(withLocal.localData.notes.text, 'private note');
  assert.ok(!('media' in withLocal));
});

test('import validation is fail-safe and supports v2, legacy and localData', () => {
  const config = clone();
  config.general.pageTitle = 'Imported';
  const roundtrip = prepareImport(JSON.parse(exportConfiguration(config)));
  assert.equal(roundtrip.ok, true);
  assert.equal(roundtrip.config.general.pageTitle, 'Imported');

  const legacy = prepareImport({ settings: { defaultSearch: 'google', pageTitle: 'Legacy' }, customCommands: {} });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.migrated, true);
  assert.equal(legacy.config.search.engine, 'google');

  assert.equal(prepareImport({ schemaVersion: 2, general: { focusPage: 'nope' } }).ok, false);
  assert.equal(prepareImport({ schemaVersion: 1 }).ok, false);
  assert.equal(prepareImport({}).ok, false);
  assert.equal(prepareImport('nope').ok, false);

  const withLocal = prepareImport({ ...config, localData: { schemaVersion: 2, notes: { text: 'ok', updatedAt: 1 } } });
  assert.equal(withLocal.ok, true);
  assert.equal(withLocal.localData.notes.text, 'ok');
  const badLocal = prepareImport({ ...config, localData: { schemaVersion: 2, todos: 'bad' } });
  assert.equal(badLocal.ok, false);

  assert.throws(() => parseImportText('not json'), ImportError);
  assert.throws(
    () => parseImportText('x'.repeat(LIMITS.maxImportBytes + 1)),
    (error) => error.code === 'import.file_too_large'
  );
  const badExport = clone();
  badExport.general.focusPage = 'not-a-boolean';
  assert.throws(() => exportConfiguration(badExport), ImportError);
});

test('theme import/export validates and roundtrips', () => {
  const config = clone();
  config.appearance.palette = 'nord';
  config.appearance.fontSize = 18;
  const json = exportTheme(config);
  const parsed = JSON.parse(json);
  assert.equal(parsed.kind, 'better-start-theme');
  assert.equal(parsed.appearance.palette, 'nord');
  const imported = importTheme(json, clone());
  assert.equal(imported.ok, true);
  assert.equal(imported.appearance.palette, 'nord');
  assert.equal(imported.appearance.fontSize, 18);

  assert.equal(importTheme('not json', clone()).ok, false);
  assert.equal(
    importTheme(JSON.stringify({ schemaVersion: 1, kind: 'better-start-theme', appearance: { palette: 'nope' } }), clone()).ok,
    false
  );
  assert.equal(importTheme(JSON.stringify({ schemaVersion: 1, kind: 'better-start-theme', appearance: { evil: 'x' } }), clone()).ok, false);
});
