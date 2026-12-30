// @ts-check
import { BUILTIN_COMMANDS, DEFAULT_CONFIG, SCHEMA_VERSION, SEARCH_ENGINES } from './defaults.js';
import { LAYOUTS, PALETTES, FONT_PRESETS, PATTERNS, VISUAL_STYLES } from './appearance.js';
import { deepClone, isPlainObject } from './utils.js';
import { inspectTemplate, isSafeGradient, isValidColor, validateTemplate, validateUrl } from './url.js';
import { isValidShortcut } from './shortcuts.js';

export const LIMITS = {
  maxImportBytes: 1024 * 1024,
  maxCommands: 500,
  maxWorkspaces: 50,
  maxLaunchGroups: 50,
  maxGroupItems: 50,
  maxCustomEngines: 50,
  maxBangs: 100,
  maxAliases: 10,
  maxSuggestions: 12,
  maxStringLength: 2048,
  maxNotesLength: 100000,
  maxTodos: 500,
  maxCountdowns: 50,
  maxReadingList: 200
};

const TOP_KEYS = new Set([
  'schemaVersion',
  'general',
  'search',
  'appearance',
  'privacy',
  'commands',
  'workspaces',
  'launchGroups',
  'widgets',
  'shortcuts'
]);

const COMMAND_KEY_RE = /^[^\s\u0000-\u001f]{1,32}$/;
const ALIAS_RE = /^[^\s\u0000-\u001f]{1,32}$/;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/;
const ASSET_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

/**
 * @param {string} path
 * @param {string} code
 * @param {Record<string, any>} [params]
 */
function makeError(path, code, params = {}) {
  return { path, code, params, message: errorMessage(code, params) };
}

/**
 * @param {string} code
 * @param {Record<string, any>} params
 */
export function errorMessage(code, params = {}) {
  const messages = {
    'type.object': 'Expected an object.',
    'type.array': 'Expected an array.',
    'type.string': 'Expected text.',
    'type.boolean': 'Expected true or false.',
    'type.number': 'Expected a number.',
    'number.range': `Must be between ${params.min} and ${params.max}.`,
    'string.length': `Length must be between ${params.min ?? 0} and ${params.max}.`,
    'string.pattern': 'Contains invalid characters.',
    'enum.invalid': `Must be one of: ${(params.allowed ?? []).join(', ')}.`,
    'unknown.property': `Unknown property "${params.key}" was ignored.`,
    'schema.version': `Unsupported schemaVersion. Expected ${SCHEMA_VERSION}.`,
    'url.empty': 'URL is required.',
    'url.type': 'URL must be text.',
    'url.too_long': `URL is longer than ${params.max} characters.`,
    'url.control_chars': 'URL contains control characters.',
    'url.scheme': 'Only http:// and https:// URLs are allowed.',
    'url.host': 'URL must include a host.',
    'url.invalid': 'URL is not valid.',
    'template.type': 'Template must be text.',
    'template.too_long': 'Template is too long.',
    'template.control_chars': 'Template contains control characters.',
    'template.scheme': 'Only http:// and https:// templates are allowed.',
    'template.malformed': 'Template placeholders are malformed.',
    'template.invalid_url': 'Template does not resolve to a valid URL.',
    'template.missing_placeholder': 'Template must contain a {} placeholder.',
    'command.key': 'Command key is invalid.',
    'command.duplicate': 'Command key is duplicated.',
    'command.count': `Too many custom commands (max ${params.max}).`,
    'command.alias_conflict': `Alias "${params.alias}" conflicts with another command key or alias.`,
    'command.parent_missing': `Parent command "${params.parent}" does not exist.`,
    'command.suggestion': 'Suggestion key is invalid.',
    'color.invalid': 'Color must be a valid hex or rgb color.',
    'gradient.invalid': 'Gradient is not a safe CSS linear/radial/conic gradient.',
    'background.video_muted': 'Video backgrounds must be muted.',
    'workspace.id': 'Workspace id is invalid or duplicated.',
    'workspace.empty': 'At least one workspace is required.',
    'workspace.name': 'Workspace name is required.',
    'workspace.active_missing': 'Active workspace was not found; defaulted to the first workspace.',
    'group.id': 'Launch group id is invalid or duplicated.',
    'group.name': 'Launch group name is required.',
    'group.item_url': 'Launch group item URL is invalid.',
    'search.engine_unknown': `Unknown search engine "${params.engine}".`,
    'search.engine_template': 'Custom search engine template must contain {}.',
    'bang.key': 'Bang key is invalid.',
    'shortcut.invalid': 'Shortcut is invalid.',
    'widget.unknown': 'Unknown widget was ignored.',
    'widget.number': 'Widget value is out of range.',
    'widget.weather_privacy': 'Weather widget is enabled but network access is disabled in privacy settings.',
    'local.notes_length': `Notes are longer than ${params.max} characters.`,
    'local.todos_count': `Too many tasks (max ${params.max}).`,
    'local.todo_text': 'Task text is required and must be under 500 characters.',
    'local.countdowns_count': 'Too many countdowns.',
    'local.countdown': 'Countdown is invalid.',
    'local.reading_count': 'Too many reading list items.',
    'local.reading_item': 'Reading list item is invalid.',
    'local.weather_cache': 'Weather cache entry is invalid.'
  };
  return messages[code] ?? code;
}

/**
 * @param {unknown} input
 * @returns {{ ok: boolean, errors: any[], warnings: any[], unknown: string[], config: any | null }}
 */
export function validateConfig(input) {
  /** @type {any[]} */
  const errors = [];
  /** @type {any[]} */
  const warnings = [];
  /** @type {string[]} */
  const unknown = [];
  if (!isPlainObject(input)) {
    errors.push(makeError('', 'type.object'));
    return { ok: false, errors, warnings, unknown, config: null };
  }
  if (input.schemaVersion !== SCHEMA_VERSION) {
    errors.push(makeError('schemaVersion', 'schema.version'));
  }
  for (const key of Object.keys(input)) {
    if (!TOP_KEYS.has(key)) {
      unknown.push(key);
      warnings.push(makeError(key, 'unknown.property', { key }));
    }
  }
  if (input.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, errors, warnings, unknown, config: null };
  }

  const out = /** @type {any} */ (deepClone(DEFAULT_CONFIG));
  const addError = (/** @type {string} */ path, /** @type {string} */ code, /** @type {any} */ params = {}) => {
    errors.push(makeError(path, code, params));
  };
  const addWarning = (/** @type {string} */ path, /** @type {string} */ code, /** @type {any} */ params = {}) => {
    warnings.push(makeError(path, code, params));
  };
  const checkUnknownKeys = (/** @type {Record<string, any>} */ obj, /** @type {Set<string>} */ allowed, /** @type {string} */ base) => {
    for (const key of Object.keys(obj)) {
      if (!allowed.has(key)) {
        unknown.push(`${base}.${key}`);
        warnings.push(makeError(`${base}.${key}`, 'unknown.property', { key }));
      }
    }
  };
  const bool = (/** @type {unknown} */ value, /** @type {string} */ path, /** @type {boolean} */ fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'boolean') {
      addError(path, 'type.boolean');
      return fallback;
    }
    return value;
  };
  const num = (
    /** @type {unknown} */ value,
    /** @type {string} */ path,
    /** @type {number} */ fallback,
    /** @type {number} */ min,
    /** @type {number} */ max
  ) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      addError(path, 'type.number');
      return fallback;
    }
    if (value < min || value > max) {
      addError(path, 'number.range', { min, max });
      return fallback;
    }
    return value;
  };
  const str = (
    /** @type {unknown} */ value,
    /** @type {string} */ path,
    /** @type {string} */ fallback,
    /** @type {number} */ min,
    /** @type {number} */ max
  ) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string') {
      addError(path, 'type.string');
      return fallback;
    }
    if (value.length < min || value.length > max) {
      addError(path, 'string.length', { min, max });
      return fallback;
    }
    return value;
  };
  const oneOf = (/** @type {unknown} */ value, /** @type {string} */ path, /** @type {any} */ fallback, /** @type {any[]} */ allowed) => {
    if (value === undefined) return fallback;
    if (!allowed.includes(value)) {
      addError(path, 'enum.invalid', { allowed: allowed.map(String) });
      return fallback;
    }
    return value;
  };
  const color = (/** @type {unknown} */ value, /** @type {string} */ path, /** @type {string} */ fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string') {
      addError(path, 'type.string');
      return fallback;
    }
    if (value === '') return '';
    if (!isValidColor(value)) {
      addError(path, 'color.invalid');
      return fallback;
    }
    return value;
  };
  const object = (/** @type {unknown} */ value, /** @type {string} */ path, /** @type {boolean} */ required = false) => {
    if (value === undefined) {
      if (required) addError(path, 'type.object');
      return null;
    }
    if (!isPlainObject(value)) {
      addError(path, 'type.object');
      return null;
    }
    return value;
  };
  const inputObj = (/** @type {string} */ key) => object(/** @type {any} */ (input)[key], key);

  // general
  const general = inputObj('general');
  if (general) {
    checkUnknownKeys(general, new Set(['pageTitle', 'language', 'focusPage', 'settingsIconHoverOnly']), 'general');
    out.general.pageTitle = str(general.pageTitle, 'general.pageTitle', out.general.pageTitle, 1, 100);
    if (typeof general.pageTitle === 'string' && general.pageTitle.trim() === '') {
      addError('general.pageTitle', 'string.length', { min: 1, max: 100 });
    }
    out.general.language = oneOf(general.language, 'general.language', out.general.language, ['auto', 'en', 'tr', 'de']);
    out.general.focusPage = bool(general.focusPage, 'general.focusPage', out.general.focusPage);
    out.general.settingsIconHoverOnly = bool(
      general.settingsIconHoverOnly,
      'general.settingsIconHoverOnly',
      out.general.settingsIconHoverOnly
    );
  }

  // search
  const search = inputObj('search');
  if (search) {
    checkUnknownKeys(
      search,
      new Set(['engine', 'customEngines', 'openInNewTab', 'suggestions', 'suggestionDelay', 'showPreview', 'fuzzySearch', 'bangs']),
      'search'
    );
    out.search.engine = str(search.engine, 'search.engine', out.search.engine, 1, 40);
    out.search.openInNewTab = bool(search.openInNewTab, 'search.openInNewTab', out.search.openInNewTab);
    out.search.suggestions = bool(search.suggestions, 'search.suggestions', out.search.suggestions);
    out.search.suggestionDelay = num(search.suggestionDelay, 'search.suggestionDelay', out.search.suggestionDelay, 0, 5000);
    out.search.showPreview = bool(search.showPreview, 'search.showPreview', out.search.showPreview);
    out.search.fuzzySearch = bool(search.fuzzySearch, 'search.fuzzySearch', out.search.fuzzySearch);
    if (search.customEngines !== undefined) {
      const engines = object(search.customEngines, 'search.customEngines');
      if (engines) {
        const keys = Object.keys(engines);
        if (keys.length > LIMITS.maxCustomEngines) addError('search.customEngines', 'string.length', { max: LIMITS.maxCustomEngines });
        /** @type {Record<string, { name: string, template: string }>} */
        const custom = {};
        for (const key of keys.slice(0, LIMITS.maxCustomEngines)) {
          const path = `search.customEngines.${key}`;
          if (!/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(key)) {
            addError(path, 'string.pattern');
            continue;
          }
          const entry = object(engines[key], path);
          if (!entry) continue;
          checkUnknownKeys(entry, new Set(['name', 'template']), path);
          const name = str(entry.name, `${path}.name`, key, 1, 60);
          const template = str(entry.template, `${path}.template`, '', 1, 512);
          const templateCheck = validateTemplate(template);
          if (!templateCheck.ok) {
            addError(`${path}.template`, /** @type {any} */ (templateCheck.code));
          } else if (!/^https?:\/\//i.test(template.trim()) || !template.includes('{}')) {
            addError(`${path}.template`, 'search.engine_template');
          } else {
            custom[key] = { name, template: template.trim() };
          }
        }
        out.search.customEngines = custom;
      }
    }
    if (search.bangs !== undefined) {
      const bangs = object(search.bangs, 'search.bangs');
      if (bangs) {
        const keys = Object.keys(bangs);
        if (keys.length > LIMITS.maxBangs) addError('search.bangs', 'string.length', { max: LIMITS.maxBangs });
        /** @type {Record<string, { name: string, template: string }>} */
        const normalized = {};
        for (const key of keys.slice(0, LIMITS.maxBangs)) {
          const path = `search.bangs.${key}`;
          if (!/^[a-zA-Z0-9_-]{1,16}$/.test(key)) {
            addError(path, 'bang.key');
            continue;
          }
          const entry = object(bangs[key], path);
          if (!entry) continue;
          checkUnknownKeys(entry, new Set(['name', 'template']), path);
          const name = str(entry.name, `${path}.name`, key, 1, 60);
          const template = str(entry.template, `${path}.template`, '', 1, 512);
          const check = validateTemplate(template);
          if (!check.ok) addError(`${path}.template`, /** @type {any} */ (check.code));
          else if (!/^https?:\/\//i.test(template) || !template.includes('{}')) {
            addError(`${path}.template`, 'search.engine_template');
          } else {
            normalized[key] = { name, template: template.trim() };
          }
        }
        out.search.bangs = normalized;
      }
    }
    const engineExists =
      Boolean(SEARCH_ENGINES[/** @type {keyof typeof SEARCH_ENGINES} */ (out.search.engine)]) ||
      Boolean(out.search.customEngines[out.search.engine]);
    if (!engineExists) {
      addError('search.engine', 'search.engine_unknown', { engine: out.search.engine });
    }
  }

  // appearance
  const appearance = inputObj('appearance');
  if (appearance) {
    checkUnknownKeys(
      appearance,
      new Set([
        'themeMode',
        'palette',
        'visualStyle',
        'layout',
        'density',
        'motion',
        'fontFamily',
        'fontSize',
        'fontWeight',
        'letterSpacing',
        'borderRadius',
        'borderWidth',
        'commandSize',
        'iconSize',
        'spacing',
        'custom',
        'layoutConfig',
        'background'
      ]),
      'appearance'
    );
    out.appearance.themeMode = oneOf(appearance.themeMode, 'appearance.themeMode', out.appearance.themeMode, [
      'system',
      'light',
      'dark',
      'custom'
    ]);
    out.appearance.palette = oneOf(
      appearance.palette,
      'appearance.palette',
      out.appearance.palette,
      PALETTES.map((p) => p.id)
    );
    out.appearance.visualStyle = oneOf(appearance.visualStyle, 'appearance.visualStyle', out.appearance.visualStyle, VISUAL_STYLES);
    out.appearance.layout = oneOf(appearance.layout, 'appearance.layout', out.appearance.layout, LAYOUTS);
    out.appearance.density = oneOf(appearance.density, 'appearance.density', out.appearance.density, ['comfortable', 'compact']);
    out.appearance.motion = oneOf(appearance.motion, 'appearance.motion', out.appearance.motion, ['system', 'reduce', 'full']);
    out.appearance.fontFamily = oneOf(appearance.fontFamily, 'appearance.fontFamily', out.appearance.fontFamily, Object.keys(FONT_PRESETS));
    out.appearance.fontSize = num(appearance.fontSize, 'appearance.fontSize', out.appearance.fontSize, 12, 28);
    out.appearance.fontWeight = num(appearance.fontWeight, 'appearance.fontWeight', out.appearance.fontWeight, 300, 800);
    out.appearance.letterSpacing = num(appearance.letterSpacing, 'appearance.letterSpacing', out.appearance.letterSpacing, -1, 4);
    out.appearance.borderRadius = num(appearance.borderRadius, 'appearance.borderRadius', out.appearance.borderRadius, 0, 32);
    out.appearance.borderWidth = num(appearance.borderWidth, 'appearance.borderWidth', out.appearance.borderWidth, 0, 4);
    out.appearance.commandSize = oneOf(appearance.commandSize, 'appearance.commandSize', out.appearance.commandSize, [
      'small',
      'medium',
      'large'
    ]);
    out.appearance.iconSize = num(appearance.iconSize, 'appearance.iconSize', out.appearance.iconSize, 12, 32);
    out.appearance.spacing = num(appearance.spacing, 'appearance.spacing', out.appearance.spacing, 0.5, 3);

    if (appearance.custom !== undefined) {
      const custom = object(appearance.custom, 'appearance.custom');
      if (custom) {
        checkUnknownKeys(
          custom,
          new Set(['background', 'surface', 'text', 'textSubtle', 'accent', 'border', 'focus']),
          'appearance.custom'
        );
        for (const key of ['background', 'surface', 'text', 'textSubtle', 'accent', 'border', 'focus']) {
          out.appearance.custom[key] = color(custom[key], `appearance.custom.${key}`, out.appearance.custom[key]);
        }
      }
    }

    if (appearance.layoutConfig !== undefined) {
      const lc = object(appearance.layoutConfig, 'appearance.layoutConfig');
      if (lc) {
        checkUnknownKeys(
          lc,
          new Set([
            'align',
            'columns',
            'maxWidth',
            'spacing',
            'positionX',
            'positionY',
            'showCommands',
            'showIcons',
            'widgetsPlacement',
            'searchPlacement'
          ]),
          'appearance.layoutConfig'
        );
        out.appearance.layoutConfig.align = oneOf(lc.align, 'appearance.layoutConfig.align', out.appearance.layoutConfig.align, [
          'left',
          'center',
          'right'
        ]);
        out.appearance.layoutConfig.columns = Math.round(
          num(lc.columns, 'appearance.layoutConfig.columns', out.appearance.layoutConfig.columns, 1, 12)
        );
        out.appearance.layoutConfig.maxWidth = num(
          lc.maxWidth,
          'appearance.layoutConfig.maxWidth',
          out.appearance.layoutConfig.maxWidth,
          320,
          2400
        );
        out.appearance.layoutConfig.spacing = num(
          lc.spacing,
          'appearance.layoutConfig.spacing',
          out.appearance.layoutConfig.spacing,
          0,
          96
        );
        out.appearance.layoutConfig.positionX = num(
          lc.positionX,
          'appearance.layoutConfig.positionX',
          out.appearance.layoutConfig.positionX,
          0,
          100
        );
        out.appearance.layoutConfig.positionY = num(
          lc.positionY,
          'appearance.layoutConfig.positionY',
          out.appearance.layoutConfig.positionY,
          0,
          100
        );
        out.appearance.layoutConfig.showCommands = bool(
          lc.showCommands,
          'appearance.layoutConfig.showCommands',
          out.appearance.layoutConfig.showCommands
        );
        out.appearance.layoutConfig.showIcons = bool(
          lc.showIcons,
          'appearance.layoutConfig.showIcons',
          out.appearance.layoutConfig.showIcons
        );
        out.appearance.layoutConfig.widgetsPlacement = oneOf(
          lc.widgetsPlacement,
          'appearance.layoutConfig.widgetsPlacement',
          out.appearance.layoutConfig.widgetsPlacement,
          ['auto', 'top', 'bottom', 'side', 'hidden']
        );
        out.appearance.layoutConfig.searchPlacement = oneOf(
          lc.searchPlacement,
          'appearance.layoutConfig.searchPlacement',
          out.appearance.layoutConfig.searchPlacement,
          ['center', 'top', 'bottom']
        );
      }
    }

    if (appearance.background !== undefined) {
      const bg = object(appearance.background, 'appearance.background');
      if (bg) {
        checkUnknownKeys(
          bg,
          new Set([
            'type',
            'color',
            'gradient',
            'pattern',
            'patternOpacity',
            'assetId',
            'lightAssetId',
            'darkAssetId',
            'size',
            'position',
            'blur',
            'grain',
            'overlay',
            'overlayColor',
            'brightness',
            'contrast',
            'vignette',
            'videoMuted'
          ]),
          'appearance.background'
        );
        out.appearance.background = validateBackground(
          bg,
          'appearance.background',
          { addError, bool, num, oneOf, color, str },
          out.appearance.background
        );
      }
    }
  }

  // privacy
  const privacy = inputObj('privacy');
  if (privacy) {
    checkUnknownKeys(
      privacy,
      new Set(['weather', 'geocoding', 'remoteSuggestions', 'sync', 'remoteFavicons', 'tabSearch', 'bookmarkSearch']),
      'privacy'
    );
    for (const key of ['weather', 'geocoding', 'remoteSuggestions', 'sync', 'remoteFavicons', 'tabSearch', 'bookmarkSearch']) {
      out.privacy[key] = bool(privacy[key], `privacy.${key}`, out.privacy[key]);
    }
  }

  // commands
  const commands = inputObj('commands');
  if (commands) {
    checkUnknownKeys(commands, new Set(['custom', 'deleted', 'order']), 'commands');
    const reservedKeys = new Set([...builtinKeys(), ...(isPlainObject(commands.custom) ? Object.keys(commands.custom) : [])]);
    const reservedAliases = new Set(builtinAliases());
    if (commands.custom !== undefined) {
      const custom = object(commands.custom, 'commands.custom');
      if (custom) {
        const keys = Object.keys(custom);
        if (keys.length > LIMITS.maxCommands) addError('commands.custom', 'command.count', { max: LIMITS.maxCommands });
        /** @type {Record<string, any>} */
        const outCustom = {};
        for (const key of keys.slice(0, LIMITS.maxCommands)) {
          const path = `commands.custom.${key}`;
          if (!COMMAND_KEY_RE.test(key)) {
            addError(path, 'command.key');
            continue;
          }
          const normalized = validateCommand(
            custom[key],
            key,
            path,
            { addError, addWarning, checkUnknownKeys, str, bool },
            {
              reservedKeys,
              reservedAliases
            }
          );
          if (normalized) {
            outCustom[key] = normalized;
            for (const alias of normalized.aliases ?? []) {
              reservedAliases.add(alias);
            }
          }
        }
        out.commands.custom = outCustom;
      }
    }
    if (commands.deleted !== undefined) {
      if (!Array.isArray(commands.deleted)) addError('commands.deleted', 'type.array');
      else {
        const seen = new Set();
        /** @type {string[]} */
        const list = [];
        for (const [index, item] of commands.deleted.entries()) {
          if (typeof item !== 'string' || !COMMAND_KEY_RE.test(item)) {
            addError(`commands.deleted.${index}`, 'command.key');
            continue;
          }
          if (seen.has(item)) continue;
          seen.add(item);
          list.push(item);
          if (!builtinKeys().includes(item)) {
            addWarning(`commands.deleted.${index}`, 'command.parent_missing', { parent: item });
          }
        }
        if (list.length > LIMITS.maxCommands * 2) addError('commands.deleted', 'command.count', { max: LIMITS.maxCommands * 2 });
        out.commands.deleted = list;
      }
    }
    if (commands.order !== undefined) {
      if (!Array.isArray(commands.order)) addError('commands.order', 'type.array');
      else {
        const seen = new Set();
        /** @type {string[]} */
        const order = [];
        for (const [index, item] of commands.order.entries()) {
          if (typeof item !== 'string' || !COMMAND_KEY_RE.test(item)) {
            addError(`commands.order.${index}`, 'command.key');
            continue;
          }
          if (seen.has(item)) continue;
          seen.add(item);
          order.push(item);
        }
        out.commands.order = order;
      }
    }
    // Validate parent references against effective global keys.
    const effectiveKeys = new Set([...builtinKeys().filter((k) => !out.commands.deleted.includes(k)), ...Object.keys(out.commands.custom)]);
    for (const [key, cmd] of Object.entries(out.commands.custom)) {
      const parent = /** @type {any} */ (cmd).parent;
      if (parent && !effectiveKeys.has(parent)) {
        addError(`commands.custom.${key}.parent`, 'command.parent_missing', { parent });
      }
    }
    for (const [key, cmd] of Object.entries(out.commands.custom)) {
      for (const suggestion of /** @type {any} */ (cmd).suggestions ?? []) {
        if (!effectiveKeys.has(suggestion)) {
          addWarning(`commands.custom.${key}.suggestions`, 'command.suggestion', { suggestion });
        }
      }
    }
  }

  // workspaces
  const workspaces = inputObj('workspaces');
  if (workspaces) {
    checkUnknownKeys(workspaces, new Set(['activeId', 'items']), 'workspaces');
    if (!Array.isArray(workspaces.items)) {
      addError('workspaces.items', 'type.array');
    } else if (workspaces.items.length === 0) {
      addError('workspaces.items', 'workspace.empty');
    } else if (workspaces.items.length > LIMITS.maxWorkspaces) {
      addError('workspaces.items', 'string.length', { max: LIMITS.maxWorkspaces });
    } else {
      /** @type {any[]} */
      const items = [];
      const ids = new Set();
      for (const [index, raw] of workspaces.items.entries()) {
        const path = `workspaces.items.${index}`;
        const item = object(raw, path);
        if (!item) continue;
        checkUnknownKeys(
          item,
          new Set(['id', 'name', 'icon', 'palette', 'themeMode', 'layout', 'background', 'layoutConfig', 'widgets', 'commands']),
          path
        );
        const id = str(item.id, `${path}.id`, '', 1, 48);
        if (!ID_RE.test(id) || ids.has(id)) {
          addError(`${path}.id`, 'workspace.id');
          continue;
        }
        ids.add(id);
        const name = str(item.name, `${path}.name`, '', 1, 80);
        if (!name.trim()) addError(`${path}.name`, 'workspace.name');
        const icon = str(item.icon, `${path}.icon`, '', 0, 8);
        const palette = str(item.palette, `${path}.palette`, '', 0, 40);
        if (palette && !PALETTES.some((p) => p.id === palette)) {
          addError(`${path}.palette`, 'enum.invalid', { allowed: PALETTES.map((p) => p.id) });
        }
        const themeMode = str(item.themeMode, `${path}.themeMode`, '', 0, 20);
        if (themeMode && !['system', 'light', 'dark', 'custom'].includes(themeMode)) {
          addError(`${path}.themeMode`, 'enum.invalid', { allowed: ['system', 'light', 'dark', 'custom'] });
        }
        const layout = str(item.layout, `${path}.layout`, '', 0, 30);
        if (layout && !LAYOUTS.includes(layout)) {
          addError(`${path}.layout`, 'enum.invalid', { allowed: LAYOUTS });
        }
        let background = null;
        if (item.background !== null && item.background !== undefined) {
          const bg = object(item.background, `${path}.background`);
          if (bg) {
            background = validateBackground(
              bg,
              `${path}.background`,
              { addError, bool, num, oneOf, color, str },
              out.appearance.background,
              true
            );
          }
        }
        let layoutConfig = {};
        if (item.layoutConfig !== undefined) {
          const lc = object(item.layoutConfig, `${path}.layoutConfig`);
          if (lc) {
            checkUnknownKeys(
              lc,
              new Set([
                'align',
                'columns',
                'maxWidth',
                'spacing',
                'positionX',
                'positionY',
                'showCommands',
                'showIcons',
                'widgetsPlacement',
                'searchPlacement'
              ]),
              `${path}.layoutConfig`
            );
            layoutConfig = {};
            if (lc.align !== undefined)
              layoutConfig.align = oneOf(lc.align, `${path}.layoutConfig.align`, 'center', ['left', 'center', 'right']);
            if (lc.columns !== undefined) layoutConfig.columns = Math.round(num(lc.columns, `${path}.layoutConfig.columns`, 4, 1, 12));
            if (lc.maxWidth !== undefined) layoutConfig.maxWidth = num(lc.maxWidth, `${path}.layoutConfig.maxWidth`, 960, 320, 2400);
            if (lc.spacing !== undefined) layoutConfig.spacing = num(lc.spacing, `${path}.layoutConfig.spacing`, 16, 0, 96);
            if (lc.positionX !== undefined) layoutConfig.positionX = num(lc.positionX, `${path}.layoutConfig.positionX`, 50, 0, 100);
            if (lc.positionY !== undefined) layoutConfig.positionY = num(lc.positionY, `${path}.layoutConfig.positionY`, 50, 0, 100);
            if (lc.showCommands !== undefined) layoutConfig.showCommands = bool(lc.showCommands, `${path}.layoutConfig.showCommands`, true);
            if (lc.showIcons !== undefined) layoutConfig.showIcons = bool(lc.showIcons, `${path}.layoutConfig.showIcons`, true);
            if (lc.widgetsPlacement !== undefined)
              layoutConfig.widgetsPlacement = oneOf(lc.widgetsPlacement, `${path}.layoutConfig.widgetsPlacement`, 'auto', [
                'auto',
                'top',
                'bottom',
                'side',
                'hidden'
              ]);
            if (lc.searchPlacement !== undefined)
              layoutConfig.searchPlacement = oneOf(lc.searchPlacement, `${path}.layoutConfig.searchPlacement`, 'center', [
                'center',
                'top',
                'bottom'
              ]);
          }
        }
        let widgets = {};
        if (item.widgets !== undefined) {
          const w = object(item.widgets, `${path}.widgets`);
          if (w) {
            checkUnknownKeys(w, new Set(Object.keys(out.widgets)), `${path}.widgets`);
            widgets = {};
            for (const key of Object.keys(out.widgets)) {
              if (w[key] !== undefined) {
                if (!isPlainObject(w[key])) addError(`${path}.widgets.${key}`, 'type.object');
                else {
                  // Workspace widget overrides only allow scalar/simple overrides from the widget schema.
                  widgets[key] = {};
                  for (const [wk, wv] of Object.entries(w[key])) {
                    if (wk === 'enabled' && typeof wv === 'boolean') widgets[key].enabled = wv;
                    else if (typeof wv === 'string') widgets[key][wk] = wv;
                    else if (typeof wv === 'number' || typeof wv === 'boolean') widgets[key][wk] = wv;
                  }
                }
              }
            }
          }
        }
        const commandScope = validateWorkspaceCommands(
          item.commands,
          `${path}.commands`,
          { addError, addWarning, checkUnknownKeys, str, bool },
          {
            effectiveKeys: new Set([...builtinKeys(), ...Object.keys(out.commands.custom)])
          }
        );
        items.push({ id, name, icon, palette, themeMode, layout, background, layoutConfig, widgets, commands: commandScope });
      }
      if (items.length) {
        out.workspaces.items = items;
        const activeId = str(workspaces.activeId, 'workspaces.activeId', items[0].id, 1, 48);
        if (!ids.has(activeId)) {
          addWarning('workspaces.activeId', 'workspace.active_missing');
          out.workspaces.activeId = items[0].id;
        } else {
          out.workspaces.activeId = activeId;
        }
      }
    }
  }

  // launchGroups
  if (input.launchGroups !== undefined) {
    if (!Array.isArray(input.launchGroups)) addError('launchGroups', 'type.array');
    else if (input.launchGroups.length > LIMITS.maxLaunchGroups) {
      addError('launchGroups', 'string.length', { max: LIMITS.maxLaunchGroups });
    } else {
      /** @type {any[]} */
      const groups = [];
      const ids = new Set();
      for (const [index, raw] of input.launchGroups.entries()) {
        const path = `launchGroups.${index}`;
        const group = object(raw, path);
        if (!group) continue;
        checkUnknownKeys(group, new Set(['id', 'name', 'items', 'openIn', 'background', 'pinned']), path);
        const id = str(group.id, `${path}.id`, '', 1, 48);
        if (!ID_RE.test(id) || ids.has(id)) {
          addError(`${path}.id`, 'group.id');
          continue;
        }
        ids.add(id);
        const name = str(group.name, `${path}.name`, '', 1, 80);
        if (!name.trim()) addError(`${path}.name`, 'group.name');
        const openIn = oneOf(group.openIn, `${path}.openIn`, 'tabs', ['tabs', 'window']);
        const background = bool(group.background, `${path}.background`, false);
        const pinned = bool(group.pinned, `${path}.pinned`, false);
        /** @type {any[]} */
        const items = [];
        if (!Array.isArray(group.items)) addError(`${path}.items`, 'type.array');
        else if (group.items.length > LIMITS.maxGroupItems) {
          addError(`${path}.items`, 'string.length', { max: LIMITS.maxGroupItems });
        } else {
          for (const [itemIndex, rawItem] of group.items.entries()) {
            const ipath = `${path}.items.${itemIndex}`;
            const item = object(rawItem, ipath);
            if (!item) continue;
            checkUnknownKeys(item, new Set(['label', 'url']), ipath);
            const label = str(item.label, `${ipath}.label`, '', 0, 80);
            const urlCheck = /** @type {any} */ (validateUrl(item.url));
            if (!urlCheck.ok) {
              addError(`${ipath}.url`, urlCheck.code);
              continue;
            }
            items.push({ label, url: urlCheck.value });
          }
        }
        groups.push({ id, name, openIn, background, pinned, items });
      }
      out.launchGroups = groups;
    }
  }

  // widgets
  const widgets = inputObj('widgets');
  if (widgets) {
    for (const key of Object.keys(widgets)) {
      if (!(key in out.widgets)) {
        unknown.push(`widgets.${key}`);
        warnings.push(makeError(`widgets.${key}`, 'widget.unknown'));
      }
    }
    const w = widgets;
    const clock = object(w.clock, 'widgets.clock');
    if (clock) {
      checkUnknownKeys(
        clock,
        new Set(['enabled', 'format24h', 'showDate', 'showSeconds', 'dateFormat', 'secondaryTimezones', 'analog']),
        'widgets.clock'
      );
      out.widgets.clock.enabled = bool(clock.enabled, 'widgets.clock.enabled', out.widgets.clock.enabled);
      out.widgets.clock.format24h = bool(clock.format24h, 'widgets.clock.format24h', out.widgets.clock.format24h);
      out.widgets.clock.showDate = bool(clock.showDate, 'widgets.clock.showDate', out.widgets.clock.showDate);
      out.widgets.clock.showSeconds = bool(clock.showSeconds, 'widgets.clock.showSeconds', out.widgets.clock.showSeconds);
      out.widgets.clock.dateFormat = oneOf(clock.dateFormat, 'widgets.clock.dateFormat', out.widgets.clock.dateFormat, [
        'long',
        'medium',
        'short',
        'iso'
      ]);
      out.widgets.clock.secondaryTimezones = str(
        clock.secondaryTimezones,
        'widgets.clock.secondaryTimezones',
        out.widgets.clock.secondaryTimezones,
        0,
        2000
      );
      out.widgets.clock.analog = bool(clock.analog, 'widgets.clock.analog', out.widgets.clock.analog);
    }
    const weather = object(w.weather, 'widgets.weather');
    if (weather) {
      checkUnknownKeys(weather, new Set(['enabled', 'location', 'units', 'humidity', 'wind', 'uv', 'forecast']), 'widgets.weather');
      out.widgets.weather.enabled = bool(weather.enabled, 'widgets.weather.enabled', out.widgets.weather.enabled);
      out.widgets.weather.location = str(weather.location, 'widgets.weather.location', out.widgets.weather.location, 0, 120);
      out.widgets.weather.units = oneOf(weather.units, 'widgets.weather.units', out.widgets.weather.units, ['celsius', 'fahrenheit']);
      out.widgets.weather.humidity = bool(weather.humidity, 'widgets.weather.humidity', out.widgets.weather.humidity);
      out.widgets.weather.wind = bool(weather.wind, 'widgets.weather.wind', out.widgets.weather.wind);
      out.widgets.weather.uv = bool(weather.uv, 'widgets.weather.uv', out.widgets.weather.uv);
      out.widgets.weather.forecast = bool(weather.forecast, 'widgets.weather.forecast', out.widgets.weather.forecast);
    }
    const calendar = object(w.calendar, 'widgets.calendar');
    if (calendar) {
      checkUnknownKeys(calendar, new Set(['enabled', 'firstDay', 'weekNumbers']), 'widgets.calendar');
      out.widgets.calendar.enabled = bool(calendar.enabled, 'widgets.calendar.enabled', out.widgets.calendar.enabled);
      out.widgets.calendar.firstDay = oneOf(calendar.firstDay, 'widgets.calendar.firstDay', out.widgets.calendar.firstDay, [
        'locale',
        'monday',
        'sunday'
      ]);
      out.widgets.calendar.weekNumbers = bool(calendar.weekNumbers, 'widgets.calendar.weekNumbers', out.widgets.calendar.weekNumbers);
    }
    for (const key of ['countdown', 'notes', 'todo', 'stopwatch', 'timer', 'yearProgress', 'weekNumber', 'readingList']) {
      const entry = object(w[key], `widgets.${key}`);
      if (entry) {
        checkUnknownKeys(entry, new Set(['enabled']), `widgets.${key}`);
        out.widgets[key].enabled = bool(entry.enabled, `widgets.${key}.enabled`, out.widgets[key].enabled);
      }
    }
    const pomodoro = object(w.pomodoro, 'widgets.pomodoro');
    if (pomodoro) {
      checkUnknownKeys(
        pomodoro,
        new Set(['enabled', 'focusMinutes', 'shortBreakMinutes', 'longBreakMinutes', 'longBreakEvery']),
        'widgets.pomodoro'
      );
      out.widgets.pomodoro.enabled = bool(pomodoro.enabled, 'widgets.pomodoro.enabled', out.widgets.pomodoro.enabled);
      out.widgets.pomodoro.focusMinutes = Math.round(
        num(pomodoro.focusMinutes, 'widgets.pomodoro.focusMinutes', out.widgets.pomodoro.focusMinutes, 1, 180)
      );
      out.widgets.pomodoro.shortBreakMinutes = Math.round(
        num(pomodoro.shortBreakMinutes, 'widgets.pomodoro.shortBreakMinutes', out.widgets.pomodoro.shortBreakMinutes, 1, 60)
      );
      out.widgets.pomodoro.longBreakMinutes = Math.round(
        num(pomodoro.longBreakMinutes, 'widgets.pomodoro.longBreakMinutes', out.widgets.pomodoro.longBreakMinutes, 1, 120)
      );
      out.widgets.pomodoro.longBreakEvery = Math.round(
        num(pomodoro.longBreakEvery, 'widgets.pomodoro.longBreakEvery', out.widgets.pomodoro.longBreakEvery, 1, 12)
      );
    }
    const sunrise = object(w.sunrise, 'widgets.sunrise');
    if (sunrise) {
      checkUnknownKeys(sunrise, new Set(['enabled', 'latitude', 'longitude']), 'widgets.sunrise');
      out.widgets.sunrise.enabled = bool(sunrise.enabled, 'widgets.sunrise.enabled', out.widgets.sunrise.enabled);
      out.widgets.sunrise.latitude =
        sunrise.latitude === undefined || sunrise.latitude === null
          ? out.widgets.sunrise.latitude
          : num(sunrise.latitude, 'widgets.sunrise.latitude', null, -90, 90);
      out.widgets.sunrise.longitude =
        sunrise.longitude === undefined || sunrise.longitude === null
          ? out.widgets.sunrise.longitude
          : num(sunrise.longitude, 'widgets.sunrise.longitude', null, -180, 180);
      if ((out.widgets.sunrise.latitude === null) !== (out.widgets.sunrise.longitude === null)) {
        addError('widgets.sunrise', 'widget.number');
      }
    }
  }

  // shortcuts
  const shortcuts = inputObj('shortcuts');
  if (shortcuts) {
    checkUnknownKeys(shortcuts, new Set(['openPalette', 'openSettings']), 'shortcuts');
    for (const key of ['openPalette', 'openSettings']) {
      const value = str(shortcuts[key], `shortcuts.${key}`, out.shortcuts[key], 1, 40);
      if (!isValidShortcut(value)) addError(`shortcuts.${key}`, 'shortcut.invalid');
      out.shortcuts[key] = value;
    }
  }

  // Cross-field warnings
  if (out.widgets.weather.enabled && !out.privacy.weather) {
    addWarning('widgets.weather.enabled', 'widget.weather_privacy');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    unknown,
    config: errors.length === 0 ? out : null
  };
}

/**
 * @param {Record<string, any>} bg
 * @param {string} path
 * @param {{ addError: Function, bool: Function, num: Function, oneOf: Function, color: Function, str: Function }} helpers
 * @param {any} defaults
 * @param {boolean} [partial]
 */
export function validateBackground(bg, path, helpers, defaults, partial = false) {
  const { addError, bool, num, oneOf, color, str } = helpers;
  /** @type {any} */
  const out = partial ? {} : { ...defaults };
  const has = (/** @type {string} */ k) => bg[k] !== undefined;
  if (!partial || has('type')) {
    const type = oneOf(bg.type, `${path}.type`, defaults.type, ['solid', 'gradient', 'image', 'video', 'pattern']);
    if (partial && bg.type !== undefined) out.type = type;
    else out.type = type;
  }
  if (!partial || has('color')) {
    const value = color(bg.color, `${path}.color`, defaults.color);
    if (partial && has('color')) out.color = value;
    else if (!partial) out.color = value;
  }
  if (!partial || has('gradient')) {
    if (bg.gradient !== undefined) {
      if (typeof bg.gradient !== 'string') addError(`${path}.gradient`, 'type.string');
      else if (bg.gradient && !isSafeGradient(bg.gradient)) addError(`${path}.gradient`, 'gradient.invalid');
      else if (partial || !partial) {
        if (partial) out.gradient = bg.gradient;
        else out.gradient = bg.gradient;
      }
    }
  }
  if (!partial || has('pattern')) {
    const value = oneOf(bg.pattern, `${path}.pattern`, defaults.pattern, PATTERNS);
    if (partial && has('pattern')) out.pattern = value;
    else if (!partial) out.pattern = value;
  }
  if (!partial) {
    out.patternOpacity = num(bg.patternOpacity, `${path}.patternOpacity`, defaults.patternOpacity, 0, 1);
    out.size = oneOf(bg.size, `${path}.size`, defaults.size, ['cover', 'contain', 'auto']);
    out.position = oneOf(bg.position, `${path}.position`, defaults.position, [
      'center',
      'top',
      'bottom',
      'left',
      'right',
      'top left',
      'top right',
      'bottom left',
      'bottom right'
    ]);
    out.blur = num(bg.blur, `${path}.blur`, defaults.blur, 0, 40);
    out.grain = num(bg.grain, `${path}.grain`, defaults.grain, 0, 1);
    out.overlay = num(bg.overlay, `${path}.overlay`, defaults.overlay, 0, 0.9);
    out.overlayColor = color(bg.overlayColor, `${path}.overlayColor`, defaults.overlayColor);
    out.brightness = num(bg.brightness, `${path}.brightness`, defaults.brightness, 0.5, 2);
    out.contrast = num(bg.contrast, `${path}.contrast`, defaults.contrast, 0.5, 2);
    out.vignette = bool(bg.vignette, `${path}.vignette`, defaults.vignette);
    const muted = bool(bg.videoMuted, `${path}.videoMuted`, true);
    if (!muted) addError(`${path}.videoMuted`, 'background.video_muted');
    out.videoMuted = true;
  } else {
    const simpleNum = { patternOpacity: [0, 1], blur: [0, 40], grain: [0, 1], overlay: [0, 0.9], brightness: [0.5, 2], contrast: [0.5, 2] };
    for (const [k, [min, max]] of Object.entries(simpleNum)) {
      if (has(k)) out[k] = num(bg[k], `${path}.${k}`, defaults[k], min, max);
    }
    if (has('overlayColor')) out.overlayColor = color(bg.overlayColor, `${path}.overlayColor`, defaults.overlayColor);
    if (has('size')) out.size = oneOf(bg.size, `${path}.size`, defaults.size, ['cover', 'contain', 'auto']);
    if (has('position'))
      out.position = oneOf(bg.position, `${path}.position`, defaults.position, [
        'center',
        'top',
        'bottom',
        'left',
        'right',
        'top left',
        'top right',
        'bottom left',
        'bottom right'
      ]);
    if (has('vignette')) out.vignette = bool(bg.vignette, `${path}.vignette`, defaults.vignette);
  }
  for (const key of ['assetId', 'lightAssetId', 'darkAssetId']) {
    if (!partial || has(key)) {
      const value = str(bg[key], `${path}.${key}`, partial ? '' : defaults[key], 0, 64);
      if (value && !ASSET_ID_RE.test(value)) addError(`${path}.${key}`, 'string.pattern');
      out[key] = value;
    }
  }
  return out;
}

/**
 * @param {unknown} raw
 * @param {string} key
 * @param {string} path
 * @param {{ addError: Function, addWarning: Function, checkUnknownKeys: Function, str: Function, bool: Function }} helpers
 * @param {{ reservedKeys: Set<string>, reservedAliases: Set<string> }} ctx
 */
export function validateCommand(raw, key, path, helpers, ctx) {
  const { addError, addWarning, checkUnknownKeys, str, bool } = helpers;
  if (!isPlainObject(raw)) {
    addError(path, 'type.object');
    return null;
  }
  checkUnknownKeys(
    raw,
    new Set(['name', 'url', 'searchTemplate', 'aliases', 'suggestions', 'hidden', 'parent', 'localhost', 'category']),
    path
  );
  const name = str(raw.name, `${path}.name`, '', 0, 80);
  const urlResult = validateUrl(raw.url);
  if (!urlResult.ok) {
    addError(`${path}.url`, /** @type {any} */ (urlResult).code);
  }
  let searchTemplate = '';
  if (raw.searchTemplate !== undefined) {
    searchTemplate = str(raw.searchTemplate, `${path}.searchTemplate`, '', 0, 512).trim();
    const check = validateTemplate(searchTemplate);
    if (!check.ok) addError(`${path}.searchTemplate`, /** @type {any} */ (check.code));
    else if (searchTemplate && inspectTemplate(searchTemplate).max === 0) {
      addError(`${path}.searchTemplate`, 'template.missing_placeholder');
    }
  }
  /** @type {string[]} */
  const aliases = [];
  if (raw.aliases !== undefined) {
    if (!Array.isArray(raw.aliases)) addError(`${path}.aliases`, 'type.array');
    else {
      if (raw.aliases.length > LIMITS.maxAliases) addError(`${path}.aliases`, 'string.length', { max: LIMITS.maxAliases });
      for (const [index, alias] of raw.aliases.slice(0, LIMITS.maxAliases).entries()) {
        if (typeof alias !== 'string' || !ALIAS_RE.test(alias)) {
          addError(`${path}.aliases.${index}`, 'command.key');
          continue;
        }
        if (alias === key) {
          addError(`${path}.aliases.${index}`, 'command.alias_conflict', { alias });
          continue;
        }
        if (ctx.reservedKeys.has(alias) && alias !== key) {
          addError(`${path}.aliases.${index}`, 'command.alias_conflict', { alias });
          continue;
        }
        if (ctx.reservedAliases.has(alias) || aliases.includes(alias)) {
          addError(`${path}.aliases.${index}`, 'command.alias_conflict', { alias });
          continue;
        }
        aliases.push(alias);
      }
    }
  }
  /** @type {string[]} */
  const suggestions = [];
  if (raw.suggestions !== undefined) {
    if (!Array.isArray(raw.suggestions)) addError(`${path}.suggestions`, 'type.array');
    else {
      for (const [index, suggestion] of raw.suggestions.slice(0, LIMITS.maxSuggestions).entries()) {
        if (typeof suggestion !== 'string' || !COMMAND_KEY_RE.test(suggestion)) {
          addError(`${path}.suggestions.${index}`, 'command.suggestion');
          continue;
        }
        if (!suggestions.includes(suggestion)) suggestions.push(suggestion);
      }
      if (raw.suggestions.length > LIMITS.maxSuggestions)
        addWarning(`${path}.suggestions`, 'string.length', { max: LIMITS.maxSuggestions });
    }
  }
  const hidden = bool(raw.hidden, `${path}.hidden`, false);
  let parent = '';
  if (raw.parent !== undefined && raw.parent !== null && raw.parent !== '') {
    parent = str(raw.parent, `${path}.parent`, '', 1, 32);
    if (parent && !COMMAND_KEY_RE.test(parent)) addError(`${path}.parent`, 'command.key');
  }
  const localhost = bool(raw.localhost, `${path}.localhost`, false);
  const category = str(raw.category, `${path}.category`, '', 0, 40);
  /** @type {any} */
  const item = {};
  if (name) item.name = name;
  if (urlResult.ok) item.url = urlResult.value;
  if (searchTemplate) item.searchTemplate = searchTemplate;
  if (aliases.length) item.aliases = aliases;
  if (suggestions.length) item.suggestions = suggestions;
  if (hidden) item.hidden = true;
  if (parent) item.parent = parent;
  if (localhost) item.localhost = true;
  if (category) item.category = category;
  return item;
}

/**
 * @param {unknown} raw
 * @param {string} path
 * @param {{ addError: Function, addWarning: Function, checkUnknownKeys: Function, str: Function, bool: Function }} helpers
 * @param {{ effectiveKeys: Set<string> }} ctx
 */
function validateWorkspaceCommands(raw, path, helpers, ctx) {
  const { addError, checkUnknownKeys } = helpers;
  const out = { extra: {}, hidden: [], order: [], overrides: {} };
  if (raw === undefined) return out;
  if (!isPlainObject(raw)) {
    addError(path, 'type.object');
    return out;
  }
  checkUnknownKeys(raw, new Set(['extra', 'hidden', 'order', 'overrides']), path);
  if (raw.extra !== undefined) {
    if (!isPlainObject(raw.extra)) addError(`${path}.extra`, 'type.object');
    else {
      const keys = Object.keys(raw.extra);
      if (keys.length > 200) addError(`${path}.extra`, 'command.count', { max: 200 });
      const reservedKeys = new Set([...ctx.effectiveKeys, ...keys]);
      const reservedAliases = new Set(builtinAliases());
      for (const key of keys.slice(0, 200)) {
        if (!COMMAND_KEY_RE.test(key)) {
          addError(`${path}.extra.${key}`, 'command.key');
          continue;
        }
        const command = validateCommand(raw.extra[key], key, `${path}.extra.${key}`, helpers, {
          reservedKeys,
          reservedAliases
        });
        if (command) {
          out.extra[key] = command;
          for (const alias of command.aliases ?? []) reservedAliases.add(alias);
        }
      }
    }
  }
  for (const field of ['hidden', 'order']) {
    if (raw[field] !== undefined) {
      if (!Array.isArray(raw[field])) addError(`${path}.${field}`, 'type.array');
      else {
        const list = [];
        for (const item of raw[field]) {
          if (typeof item !== 'string' || !COMMAND_KEY_RE.test(item)) {
            addError(`${path}.${field}`, 'command.key');
            continue;
          }
          if (!list.includes(item)) list.push(item);
        }
        if (list.length > 500) addError(`${path}.${field}`, 'command.count', { max: 500 });
        out[field] = list;
      }
    }
  }
  if (raw.overrides !== undefined) {
    if (!isPlainObject(raw.overrides)) addError(`${path}.overrides`, 'type.object');
    else {
      const keys = Object.keys(raw.overrides);
      if (keys.length > 500) addError(`${path}.overrides`, 'command.count', { max: 500 });
      const reservedKeys = new Set(ctx.effectiveKeys);
      const reservedAliases = new Set(builtinAliases());
      for (const key of keys.slice(0, 500)) {
        if (!COMMAND_KEY_RE.test(key)) {
          addError(`${path}.overrides.${key}`, 'command.key');
          continue;
        }
        if (!ctx.effectiveKeys.has(key)) {
          addError(`${path}.overrides.${key}`, 'command.parent_missing', { parent: key });
          continue;
        }
        const command = validateCommand(raw.overrides[key], key, `${path}.overrides.${key}`, helpers, {
          reservedKeys,
          reservedAliases
        });
        if (command) out.overrides[key] = command;
      }
    }
  }
  return out;
}

let _builtinKeys = null;
let _builtinAliases = null;
const BUILTIN_KEYS_CAPTURE = BUILTIN_COMMANDS.map((c) => c.key);
const BUILTIN_ALIASES_CAPTURE = BUILTIN_COMMANDS.flatMap((c) => (c.aliases ? [...c.aliases] : []));
/** @returns {string[]} */
export function builtinKeys() {
  if (!_builtinKeys) _builtinKeys = [...BUILTIN_KEYS_CAPTURE];
  return _builtinKeys;
}
/** @returns {string[]} */
export function builtinAliases() {
  if (!_builtinAliases) _builtinAliases = [...BUILTIN_ALIASES_CAPTURE];
  return _builtinAliases;
}

/**
 * Validate local-only user data (notes, tasks, reading list, countdowns, cache).
 * @param {unknown} input
 */
export function validateLocalData(input) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: [makeError('', 'type.object')], warnings, data: null };
  }
  if (input.schemaVersion !== SCHEMA_VERSION) {
    errors.push(makeError('schemaVersion', 'schema.version'));
    return { ok: false, errors, warnings, data: null };
  }
  const out = deepClone({
    schemaVersion: SCHEMA_VERSION,
    notes: { text: '', updatedAt: 0 },
    todos: [],
    countdowns: [],
    readingList: [],
    pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 25 * 60 * 1000, completedFocus: 0 },
    stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [] },
    timer: { running: false, endsAt: 0, remainingMs: 5 * 60 * 1000, durationMs: 5 * 60 * 1000 },
    weatherCache: {}
  });
  const addError = (path, code, params = {}) => errors.push(makeError(path, code, params));
  if (input.notes !== undefined) {
    if (!isPlainObject(input.notes)) addError('notes', 'type.object');
    else {
      const text = typeof input.notes.text === 'string' ? input.notes.text : '';
      if (text.length > LIMITS.maxNotesLength) addError('notes.text', 'local.notes_length', { max: LIMITS.maxNotesLength });
      out.notes.text = text.slice(0, LIMITS.maxNotesLength);
      out.notes.updatedAt = typeof input.notes.updatedAt === 'number' && Number.isFinite(input.notes.updatedAt) ? input.notes.updatedAt : 0;
    }
  }
  if (input.todos !== undefined) {
    if (!Array.isArray(input.todos)) addError('todos', 'type.array');
    else if (input.todos.length > LIMITS.maxTodos) addError('todos', 'local.todos_count', { max: LIMITS.maxTodos });
    else {
      for (const [index, raw] of input.todos.entries()) {
        if (!isPlainObject(raw) || typeof raw.text !== 'string' || raw.text.trim().length === 0 || raw.text.length > 500) {
          addError(`todos.${index}`, 'local.todo_text');
          continue;
        }
        out.todos.push({
          id: typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : `t${index}`,
          text: raw.text.trim(),
          done: raw.done === true,
          createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0
        });
      }
    }
  }
  if (input.countdowns !== undefined) {
    if (!Array.isArray(input.countdowns)) addError('countdowns', 'type.array');
    else if (input.countdowns.length > LIMITS.maxCountdowns) addError('countdowns', 'local.countdowns_count');
    else {
      for (const [index, raw] of input.countdowns.entries()) {
        if (
          !isPlainObject(raw) ||
          typeof raw.name !== 'string' ||
          !raw.name.trim() ||
          raw.name.length > 80 ||
          typeof raw.target !== 'string'
        ) {
          addError(`countdowns.${index}`, 'local.countdown');
          continue;
        }
        const time = Date.parse(raw.target);
        if (!Number.isFinite(time)) {
          addError(`countdowns.${index}`, 'local.countdown');
          continue;
        }
        out.countdowns.push({
          id: typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : `c${index}`,
          name: raw.name.trim(),
          target: new Date(time).toISOString()
        });
      }
    }
  }
  if (input.readingList !== undefined) {
    if (!Array.isArray(input.readingList)) addError('readingList', 'type.array');
    else if (input.readingList.length > LIMITS.maxReadingList) addError('readingList', 'local.reading_count');
    else {
      for (const [index, raw] of input.readingList.entries()) {
        if (!isPlainObject(raw)) {
          addError(`readingList.${index}`, 'local.reading_item');
          continue;
        }
        const urlResult = validateUrl(raw.url);
        if (!urlResult.ok || typeof raw.title !== 'string' || raw.title.length > 200) {
          addError(`readingList.${index}`, 'local.reading_item');
          continue;
        }
        out.readingList.push({
          id: typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : `r${index}`,
          title: raw.title.trim() || urlResult.value,
          url: urlResult.value,
          addedAt: typeof raw.addedAt === 'number' && Number.isFinite(raw.addedAt) ? raw.addedAt : 0
        });
      }
    }
  }
  if (input.pomodoro !== undefined) {
    if (!isPlainObject(input.pomodoro)) addError('pomodoro', 'type.object');
    else {
      out.pomodoro = {
        mode: ['focus', 'short', 'long'].includes(input.pomodoro.mode) ? input.pomodoro.mode : 'focus',
        running: input.pomodoro.running === true,
        endsAt: typeof input.pomodoro.endsAt === 'number' && Number.isFinite(input.pomodoro.endsAt) ? input.pomodoro.endsAt : 0,
        remainingMs:
          typeof input.pomodoro.remainingMs === 'number' && Number.isFinite(input.pomodoro.remainingMs)
            ? Math.max(0, input.pomodoro.remainingMs)
            : 25 * 60 * 1000,
        completedFocus:
          typeof input.pomodoro.completedFocus === 'number' && Number.isFinite(input.pomodoro.completedFocus)
            ? Math.max(0, Math.floor(input.pomodoro.completedFocus))
            : 0
      };
    }
  }
  if (input.stopwatch !== undefined) {
    if (!isPlainObject(input.stopwatch)) addError('stopwatch', 'type.object');
    else {
      out.stopwatch = {
        running: input.stopwatch.running === true,
        startedAt:
          typeof input.stopwatch.startedAt === 'number' && Number.isFinite(input.stopwatch.startedAt) ? input.stopwatch.startedAt : 0,
        elapsedMs:
          typeof input.stopwatch.elapsedMs === 'number' && Number.isFinite(input.stopwatch.elapsedMs)
            ? Math.max(0, input.stopwatch.elapsedMs)
            : 0,
        laps: Array.isArray(input.stopwatch.laps)
          ? input.stopwatch.laps.filter((n) => typeof n === 'number' && Number.isFinite(n)).slice(0, 100)
          : []
      };
    }
  }
  if (input.timer !== undefined) {
    if (!isPlainObject(input.timer)) addError('timer', 'type.object');
    else {
      const durationMs =
        typeof input.timer.durationMs === 'number' && Number.isFinite(input.timer.durationMs) && input.timer.durationMs > 0
          ? Math.min(input.timer.durationMs, 24 * 3600 * 1000)
          : 5 * 60 * 1000;
      out.timer = {
        running: input.timer.running === true,
        endsAt: typeof input.timer.endsAt === 'number' && Number.isFinite(input.timer.endsAt) ? input.timer.endsAt : 0,
        remainingMs:
          typeof input.timer.remainingMs === 'number' && Number.isFinite(input.timer.remainingMs)
            ? Math.max(0, input.timer.remainingMs)
            : durationMs,
        durationMs
      };
    }
  }
  if (input.weatherCache !== undefined) {
    if (!isPlainObject(input.weatherCache)) addError('weatherCache', 'type.object');
    else {
      let count = 0;
      for (const [key, value] of Object.entries(input.weatherCache)) {
        if (count >= 8) break;
        if (!isPlainObject(value) || typeof value.fetchedAt !== 'number' || !isPlainObject(value.data)) {
          addError(`weatherCache.${key}`, 'local.weather_cache');
          continue;
        }
        if (key.length > 120) continue;
        out.weatherCache[key] = value;
        count += 1;
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings, data: errors.length === 0 ? out : null };
}
