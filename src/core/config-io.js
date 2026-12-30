// @ts-check
import { APP_VERSION, DEFAULT_CONFIG, SCHEMA_VERSION } from './defaults.js';
import { validateConfig, validateLocalData, LIMITS } from './validation.js';
import { migrateToCurrent } from './migrations.js';
import { deepClone, isPlainObject, stableStringify } from './utils.js';

export class ImportError extends Error {
  /**
   * @param {string} code
   * @param {any[]} [issues]
   */
  constructor(code, issues = []) {
    super(code);
    this.name = 'ImportError';
    this.code = code;
    this.issues = issues;
  }
}

/**
 * Export configuration as a deterministic JSON document. Local personal data
 * is only included when explicitly requested; media is never included.
 * @param {any} config
 * @param {any} [localData]
 * @param {{ includeLocal?: boolean }} [options]
 */
export function exportConfiguration(config, localData, options = {}) {
  const validation = validateConfig(config);
  if (!validation.ok || !validation.config) {
    throw new ImportError('export.invalid_config', validation.errors);
  }
  /** @type {Record<string, any>} */
  const out = { ...deepClone(validation.config) };
  if (options.includeLocal && localData) {
    const localValidation = validateLocalData(localData);
    if (!localValidation.ok || !localValidation.data) {
      throw new ImportError('export.invalid_local_data', localValidation.errors);
    }
    out.localData = deepClone(localValidation.data);
  }
  return stableStringify(out, 2);
}

/**
 * Parse import file text with size and JSON guards.
 * @param {string} text
 */
export function parseImportText(text) {
  if (typeof text !== 'string' || !text.trim()) throw new ImportError('import.empty');
  if (new TextEncoder().encode(text).length > LIMITS.maxImportBytes) {
    throw new ImportError('import.file_too_large');
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('import.invalid_json');
  }
  if (!isPlainObject(data)) throw new ImportError('import.not_object');
  return data;
}

/**
 * Validate an imported configuration document (including legacy formats and
 * optional localData wrapper). Nothing is persisted here.
 * @param {unknown} data
 * @returns {{ ok: true, config: any, localData: any | null, migrated: boolean, warnings: any[] } | { ok: false, code?: string, errors: any[], warnings: any[] }}
 */
export function prepareImport(data) {
  if (!isPlainObject(data)) {
    return { ok: false, code: 'import.not_object', errors: [], warnings: [] };
  }
  /** @type {any} */
  let candidate = { ...data };
  /** @type {any} */
  let localData = null;
  if ('localData' in candidate) {
    const localResult = validateLocalData(candidate.localData);
    if (!localResult.ok || !localResult.data) {
      return { ok: false, code: 'import.invalid_local_data', errors: localResult.errors, warnings: [] };
    }
    localData = localResult.data;
    delete candidate.localData;
  }
  // Reject v2-looking documents with unknown top-level extensions? Validation
  // warns and strips unknown properties; keep strict on structure.
  const migration = /** @type {any} */ (migrateToCurrent(candidate));
  if (!migration.ok || !migration.config) {
    return {
      ok: false,
      code: 'import.invalid_config',
      errors: /** @type {any} */ (migration.errors) ?? [],
      warnings: migration.warnings ?? []
    };
  }
  return {
    ok: true,
    config: migration.config,
    localData,
    migrated: migration.migrated,
    warnings: migration.warnings ?? []
  };
}

/**
 * Export a shareable theme document.
 * @param {any} config
 */
export function exportTheme(config) {
  const validation = validateConfig(config);
  const source = validation.ok && validation.config ? validation.config : DEFAULT_CONFIG;
  const a = source.appearance;
  return stableStringify(
    {
      schemaVersion: 1,
      kind: 'better-start-theme',
      appVersion: APP_VERSION,
      appearance: {
        themeMode: a.themeMode,
        palette: a.palette,
        visualStyle: a.visualStyle,
        fontFamily: a.fontFamily,
        fontSize: a.fontSize,
        fontWeight: a.fontWeight,
        letterSpacing: a.letterSpacing,
        borderRadius: a.borderRadius,
        borderWidth: a.borderWidth,
        commandSize: a.commandSize,
        iconSize: a.iconSize,
        spacing: a.spacing,
        density: a.density,
        motion: a.motion,
        custom: a.custom
      }
    },
    null
  );
}

/**
 * Validate and apply a theme JSON document to a config draft. Returns errors.
 * @param {string} text
 * @param {any} config
 */
export function importTheme(text, config) {
  let data;
  try {
    data = JSON.parse(String(text));
  } catch {
    return { ok: false, errors: [{ path: '', code: 'json.invalid' }] };
  }
  if (!isPlainObject(data) || data.schemaVersion !== 1 || data.kind !== 'better-start-theme' || !isPlainObject(data.appearance)) {
    return { ok: false, errors: [{ path: '', code: 'schema.version' }] };
  }
  const candidate = deepClone(config);
  const allowed = {
    themeMode: true,
    palette: true,
    visualStyle: true,
    fontFamily: true,
    fontSize: true,
    fontWeight: true,
    letterSpacing: true,
    borderRadius: true,
    borderWidth: true,
    commandSize: true,
    iconSize: true,
    spacing: true,
    density: true,
    motion: true,
    custom: true
  };
  for (const key of Object.keys(data.appearance)) {
    if (!allowed[/** @type {keyof typeof allowed} */ (key)]) {
      return { ok: false, errors: [{ path: `appearance.${key}`, code: 'unknown.property' }] };
    }
    candidate.appearance[key] = data.appearance[key];
  }
  const validation = validateConfig(candidate);
  if (!validation.ok || !validation.config) {
    return { ok: false, errors: validation.errors };
  }
  return { ok: true, appearance: validation.config.appearance };
}

export { SCHEMA_VERSION };
