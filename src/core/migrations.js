// @ts-check
import { DEFAULT_CONFIG, SCHEMA_VERSION } from './defaults.js';
import { deepClone, isPlainObject } from './utils.js';
import { validateConfig } from './validation.js';

export const LEGACY_KEYS = [
  'theme',
  'defaultSearch',
  'customSearchEngines',
  'newTab',
  'focusPage',
  'pageTitle',
  'settingsIconHoverOnly',
  'weatherEnabled',
  'weatherLocation',
  'weatherF',
  'weatherHumidity',
  'weatherWind',
  'weatherUV',
  'clockEnabled',
  'clock24h',
  'clockShowDate',
  'clockShowSeconds',
  'clockSecondaryTimezones',
  'commandsColumns',
  'customCommands',
  'deletedCommands',
  'commandsOrder',
  'customThemeBackground',
  'customThemeText',
  'customThemeTextSubtle',
  'customThemeAccent'
];

/**
 * Detect legacy export or flat legacy storage keys.
 * @param {unknown} input
 * @returns {'v2' | 'legacy-export' | 'legacy-flat' | 'unknown'}
 */
export function detectFormat(input) {
  if (!isPlainObject(input)) return 'unknown';
  if (input.schemaVersion === SCHEMA_VERSION) return 'v2';
  if (isPlainObject(input.settings)) return 'legacy-export';
  if (input.schemaVersion === undefined && LEGACY_KEYS.some((key) => key in input)) return 'legacy-flat';
  return 'unknown';
}

/**
 * Flatten an old export (`{ settings, customCommands, deletedCommands, commandsOrder }`)
 * or a flat legacy object into flat legacy keys.
 * @param {Record<string, any>} input
 * @returns {Record<string, any>}
 */
export function flattenLegacy(input) {
  if (isPlainObject(input.settings)) {
    const flat = { ...input.settings };
    if (input.customCommands !== undefined) flat.customCommands = input.customCommands;
    if (input.deletedCommands !== undefined) flat.deletedCommands = input.deletedCommands;
    if (input.commandsOrder !== undefined) flat.commandsOrder = input.commandsOrder;
    return flat;
  }
  return { ...input };
}

/**
 * Migrate a piece of legacy v1.x data into a complete validated v2 config.
 * @param {Record<string, any>} input Legacy export or flat legacy keys.
 * @returns {{ ok: true, config: any, warnings: any[] } | { ok: false, errors: any[], warnings: any[] }}
 */
export function migrateLegacy(input) {
  const warnings = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ path: '', code: 'type.object', message: 'Legacy data must be an object.' }], warnings };
  }
  const legacy = flattenLegacy(input);
  const config = deepClone(DEFAULT_CONFIG);

  // Theme / appearance
  const theme = typeof legacy.theme === 'string' ? legacy.theme : 'system';
  if (theme === 'light') {
    config.appearance.themeMode = 'light';
    config.appearance.palette = 'better-start-light';
  } else if (theme === 'dark') {
    config.appearance.themeMode = 'dark';
    config.appearance.palette = 'better-start-dark';
  } else if (theme === 'catppuccin') {
    config.appearance.themeMode = 'dark';
    config.appearance.palette = 'catppuccin';
  } else if (theme === 'high-contrast') {
    config.appearance.themeMode = 'dark';
    config.appearance.palette = 'high-contrast';
  } else if (theme === 'custom') {
    config.appearance.themeMode = 'custom';
    config.appearance.palette = 'better-start-dark';
    config.appearance.custom = {
      background: typeof legacy.customThemeBackground === 'string' ? legacy.customThemeBackground : '',
      surface: '',
      text: typeof legacy.customThemeText === 'string' ? legacy.customThemeText : '',
      textSubtle: typeof legacy.customThemeTextSubtle === 'string' ? legacy.customThemeTextSubtle : '',
      accent: typeof legacy.customThemeAccent === 'string' ? legacy.customThemeAccent : '',
      border: '',
      focus: typeof legacy.customThemeAccent === 'string' ? legacy.customThemeAccent : ''
    };
  } else {
    config.appearance.themeMode = 'system';
    config.appearance.palette = 'better-start-light';
  }

  // General
  if (typeof legacy.pageTitle === 'string' && legacy.pageTitle.trim()) {
    config.general.pageTitle = legacy.pageTitle.trim().slice(0, 100);
  }
  if (typeof legacy.focusPage === 'boolean') config.general.focusPage = legacy.focusPage;
  if (typeof legacy.settingsIconHoverOnly === 'boolean') {
    config.general.settingsIconHoverOnly = legacy.settingsIconHoverOnly;
  }

  // Search
  if (typeof legacy.defaultSearch === 'string' && legacy.defaultSearch) {
    config.search.engine = legacy.defaultSearch;
  } else {
    config.search.engine = 'duckduckgo';
  }
  if (isPlainObject(legacy.customSearchEngines)) {
    config.search.customEngines = legacy.customSearchEngines;
  }
  if (typeof legacy.newTab === 'boolean') config.search.openInNewTab = legacy.newTab;

  // Commands
  if (isPlainObject(legacy.customCommands)) {
    config.commands.custom = legacy.customCommands;
  }
  if (Array.isArray(legacy.deletedCommands)) {
    config.commands.deleted = legacy.deletedCommands.filter((key) => typeof key === 'string');
  }
  if (Array.isArray(legacy.commandsOrder)) {
    config.commands.order = legacy.commandsOrder.filter((key) => typeof key === 'string');
  }
  if (typeof legacy.commandsColumns === 'number' && Number.isFinite(legacy.commandsColumns)) {
    config.appearance.layoutConfig.columns = Math.max(1, Math.min(12, Math.round(legacy.commandsColumns)));
  }

  // Clock
  if (typeof legacy.clockEnabled === 'boolean') config.widgets.clock.enabled = legacy.clockEnabled;
  if (typeof legacy.clock24h === 'boolean') config.widgets.clock.format24h = legacy.clock24h;
  if (typeof legacy.clockShowDate === 'boolean') config.widgets.clock.showDate = legacy.clockShowDate;
  if (typeof legacy.clockShowSeconds === 'boolean') config.widgets.clock.showSeconds = legacy.clockShowSeconds;
  if (typeof legacy.clockSecondaryTimezones === 'string') {
    config.widgets.clock.secondaryTimezones = legacy.clockSecondaryTimezones;
  }

  // Weather: preserve explicit legacy values; otherwise disabled for privacy.
  const legacyWeatherExplicit = typeof legacy.weatherEnabled === 'boolean';
  const weatherEnabled = legacyWeatherExplicit ? legacy.weatherEnabled === true : false;
  config.widgets.weather.enabled = weatherEnabled;
  config.privacy.weather = weatherEnabled;
  if (typeof legacy.weatherLocation === 'string') config.widgets.weather.location = legacy.weatherLocation.slice(0, 120);
  if (typeof legacy.weatherF === 'boolean') config.widgets.weather.units = legacy.weatherF ? 'fahrenheit' : 'celsius';
  if (typeof legacy.weatherHumidity === 'boolean') config.widgets.weather.humidity = legacy.weatherHumidity;
  if (typeof legacy.weatherWind === 'boolean') config.widgets.weather.wind = legacy.weatherWind;
  if (typeof legacy.weatherUV === 'boolean') config.widgets.weather.uv = legacy.weatherUV;

  const result = validateConfig(config);
  if (!result.ok || !result.config) {
    return { ok: false, errors: result.errors, warnings: [...warnings, ...result.warnings] };
  }
  return { ok: true, config: result.config, warnings: [...warnings, ...result.warnings] };
}

/**
 * Migrate any supported configuration input to the current validated schema.
 * @param {unknown} input
 * @returns {{ ok: true, config: any, migrated: boolean, warnings: any[] } | { ok: false, errors: any[], warnings: any[] }}
 */
export function migrateToCurrent(input) {
  const format = detectFormat(input);
  if (format === 'v2') {
    const result = validateConfig(input);
    if (!result.ok) return { ok: false, errors: result.errors, warnings: result.warnings };
    return { ok: true, config: result.config, migrated: false, warnings: result.warnings };
  }
  if (format === 'legacy-export' || format === 'legacy-flat') {
    const result = /** @type {any} */ (migrateLegacy(/** @type {Record<string, any>} */ (input)));
    if (!result.ok) return { ok: false, errors: result.errors, warnings: result.warnings };
    return { ok: true, config: result.config, migrated: true, warnings: result.warnings };
  }
  return {
    ok: false,
    errors: [{ path: 'schemaVersion', code: 'schema.version', message: 'Unrecognized configuration format or missing schemaVersion.' }],
    warnings: []
  };
}
