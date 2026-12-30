// @ts-check
import { BUILTIN_COMMANDS } from '../defaults.js';
import { deepClone, deepFreeze, isPlainObject } from '../utils.js';
import { scoreCommand, searchCommands } from '../fuzzy.js';

/** @typedef {'builtin' | 'custom' | 'workspace'} CommandSource */

const BUILTIN_MAP = new Map(BUILTIN_COMMANDS.map((cmd) => [cmd.key, deepFreeze({ ...cmd, isBuiltin: true })]));

/**
 * Return a read-only built-in command definition.
 * @param {string} key
 */
export function getBuiltinCommand(key) {
  return BUILTIN_MAP.get(key) ?? null;
}

/**
 * @param {any} raw
 * @param {string} key
 * @param {CommandSource} source
 * @param {any} base
 */
function normalizeCommand(raw, key, source, base = {}) {
  const merged = { ...base, ...(isPlainObject(raw) ? raw : {}) };
  /** @type {any} */
  const command = {
    key: String(merged.key ?? key),
    name: typeof merged.name === 'string' ? merged.name : '',
    url: typeof merged.url === 'string' ? merged.url : '',
    searchTemplate: typeof merged.searchTemplate === 'string' ? merged.searchTemplate : '',
    aliases: Array.isArray(merged.aliases) ? [...new Set(merged.aliases.filter((a) => typeof a === 'string'))] : [],
    suggestions: Array.isArray(merged.suggestions) ? [...new Set(merged.suggestions.filter((s) => typeof s === 'string'))] : [],
    hidden: merged.hidden === true,
    parent: typeof merged.parent === 'string' ? merged.parent : '',
    localhost: merged.localhost === true || key === '0',
    category: typeof merged.category === 'string' ? merged.category : '',
    isBuiltin: source === 'builtin',
    source
  };
  for (const field of ['description', 'icon']) {
    if (typeof merged[field] === 'string') command[field] = merged[field];
  }
  return command;
}

/**
 * @param {any} config
 * @returns {any}
 */
export function getActiveWorkspace(config) {
  const items = Array.isArray(config?.workspaces?.items) ? config.workspaces.items : [];
  const activeId = config?.workspaces?.activeId;
  return items.find((w) => w.id === activeId) ?? items[0] ?? null;
}

/**
 * Build an immutable effective command registry for a workspace.
 * Ordering: effective order array first (matching keys), then built-ins in
 * canonical order, then custom keys in insertion order.
 *
 * @param {any} config
 * @param {{ workspaceId?: string }} [options]
 */
export function createRegistry(config, options = {}) {
  const workspace =
    (options.workspaceId
      ? config?.workspaces?.items?.find((/** @type {any} */ w) => w.id === options.workspaceId)
      : getActiveWorkspace(config)) ?? null;
  const deleted = new Set(Array.isArray(config?.commands?.deleted) ? config.commands.deleted : []);
  /** @type {Map<string, any>} */
  const map = new Map();

  for (const builtin of BUILTIN_COMMANDS) {
    if (!deleted.has(builtin.key)) {
      map.set(builtin.key, normalizeCommand(builtin, builtin.key, 'builtin'));
    }
  }
  const customGlobal = isPlainObject(config?.commands?.custom) ? config.commands.custom : {};
  for (const [key, raw] of Object.entries(customGlobal)) {
    map.set(key, normalizeCommand(raw, key, 'custom'));
  }

  const scope = workspace?.commands ?? {};
  const extra = isPlainObject(scope.extra) ? scope.extra : {};
  for (const [key, raw] of Object.entries(extra)) {
    const existing = map.get(key);
    const base = existing ? { ...existing } : {};
    map.set(key, normalizeCommand(raw, key, 'workspace', base));
  }
  const overrides = isPlainObject(scope.overrides) ? scope.overrides : {};
  for (const [key, raw] of Object.entries(overrides)) {
    const existing = map.get(key);
    if (!existing) continue;
    map.set(key, normalizeCommand(raw, key, 'workspace', existing));
  }

  const workspaceHidden = new Set(Array.isArray(scope.hidden) ? scope.hidden : []);

  // Apply order stably.
  const orderInput =
    Array.isArray(scope.order) && scope.order.length ? scope.order : Array.isArray(config?.commands?.order) ? config.commands.order : [];
  const order = [...new Set(orderInput.filter((/** @type {any} */ k) => typeof k === 'string'))];
  /** @type {Map<string, any>} */
  const ordered = new Map();
  for (const key of order) {
    if (map.has(key) && !ordered.has(key)) ordered.set(key, map.get(key));
  }
  for (const [key, cmd] of map) {
    if (!ordered.has(key)) ordered.set(key, cmd);
  }

  const list = [...ordered.values()].map((cmd) => deepFreeze({ ...cmd, hiddenInWorkspace: workspaceHidden.has(cmd.key) }));
  const byKey = new Map(list.map((cmd) => [cmd.key, cmd]));

  /** @type {Map<string, any>} */
  const byAlias = new Map();
  for (const cmd of list) {
    for (const alias of cmd.aliases) {
      // Command keys always win over aliases; first alias claim wins.
      if (byKey.has(alias) || byAlias.has(alias)) continue;
      byAlias.set(alias, cmd);
    }
  }

  /** @type {Map<string, any[]>} */
  const children = new Map();
  for (const cmd of list) {
    let parent = cmd.parent;
    if (!parent && cmd.key.includes('.')) {
      const inferred = cmd.key.split('.')[0];
      if (byKey.has(inferred)) parent = inferred;
    }
    if (parent && byKey.has(parent) && parent !== cmd.key) {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(cmd);
    }
  }

  const registry = {
    /** @param {string} key */
    get(key) {
      return byKey.get(key) ?? byAlias.get(key) ?? null;
    },
    /** @param {string} key */
    getExact(key) {
      return byKey.get(key) ?? null;
    },
    /** @param {string} alias */
    getByAlias(alias) {
      return byAlias.get(alias) ?? null;
    },
    list() {
      return list;
    },
    visible() {
      return list.filter((cmd) => !cmd.hidden && !cmd.hiddenInWorkspace && Boolean(cmd.name) && Boolean(cmd.url));
    },
    all() {
      return list;
    },
    /** @param {string} key */
    childrenOf(key) {
      return children.get(key) ?? [];
    },
    /** @param {string} query @param {number} [limit] */
    search(query, limit = 8) {
      return searchCommands(
        query,
        list.filter((cmd) => Boolean(cmd.url)),
        limit
      ).map((entry) => {
        const score = scoreCommand(query, entry.command);
        return { command: entry.command, score: score?.score ?? 0, tier: score?.tier ?? '' };
      });
    },
    aliases() {
      return byAlias;
    },
    workspace() {
      return workspace;
    },
    has(key) {
      return byKey.has(key) || byAlias.has(key);
    }
  };
  return Object.freeze(registry);
}

/**
 * Clone a command for editing/storage without internal registry fields.
 * @param {any} command
 */
export function toStoredCommand(command) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const key of ['name', 'url', 'searchTemplate', 'aliases', 'suggestions', 'hidden', 'parent', 'localhost', 'category']) {
    const value = command?.[key];
    if (value === undefined || value === '' || value === false || value === null) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = deepClone(value);
  }
  return out;
}
