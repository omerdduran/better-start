// @ts-check
import { deepClone, isPlainObject } from './utils.js';
import { getActiveWorkspace } from './commands/registry.js';

/**
 * Resolve effective config for the active (or specified) workspace.
 * Inheritance: global defaults < workspace overrides (appearance fields,
 * layoutConfig partial, background partial, widget overrides). Commands are
 * combined by createRegistry().
 * @param {any} config
 * @param {string} [workspaceId]
 */
export function resolveWorkspaceConfig(config, workspaceId) {
  const workspace = workspaceId ? config.workspaces.items.find((/** @type {any} */ w) => w.id === workspaceId) : getActiveWorkspace(config);
  const out = deepClone(config);
  if (!workspace) return out;
  if (workspace.palette) out.appearance.palette = workspace.palette;
  if (workspace.themeMode) out.appearance.themeMode = workspace.themeMode;
  if (workspace.layout) out.appearance.layout = workspace.layout;
  if (isPlainObject(workspace.layoutConfig)) {
    Object.assign(out.appearance.layoutConfig, workspace.layoutConfig);
  }
  if (isPlainObject(workspace.background)) {
    out.appearance.background = { ...out.appearance.background, ...workspace.background };
  }
  if (isPlainObject(workspace.widgets)) {
    for (const [id, override] of Object.entries(workspace.widgets)) {
      if (out.widgets[id] && isPlainObject(override)) {
        out.widgets[id] = { ...out.widgets[id], ...override };
      }
    }
  }
  out.workspaces.activeId = workspace.id;
  return out;
}

/**
 * @param {any} config
 * @returns {string[]}
 */
export function workspaceIds(config) {
  return config.workspaces.items.map((/** @type {any} */ w) => w.id);
}

/**
 * @param {string} base
 * @param {Set<string>} used
 */
function uniqueId(base, used) {
  const slug =
    String(base || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'workspace';
  let id = slug;
  let n = 2;
  while (used.has(id)) {
    id = `${slug}-${n}`;
    n += 1;
  }
  return id;
}

/**
 * @param {string} id
 * @param {string} name
 * @returns {any}
 */
export function createEmptyWorkspace(id, name) {
  return {
    id,
    name,
    icon: '',
    palette: '',
    themeMode: '',
    layout: '',
    background: null,
    layoutConfig: {},
    widgets: {},
    commands: { extra: {}, hidden: [], order: [], overrides: {} }
  };
}

/**
 * Add a workspace and return the new workspace id.
 * @param {any} config
 * @param {Partial<{ id: string, name: string, icon: string, layout: string, palette: string, themeMode: string }>} input
 */
export function addWorkspace(config, input = {}) {
  const used = new Set(workspaceIds(config));
  const existingNames = new Set(config.workspaces.items.map((/** @type {any} */ w) => w.name.toLowerCase()));
  let baseName = (input.name || '').trim() || 'Workspace';
  let name = baseName;
  let counter = 2;
  while (existingNames.has(name.toLowerCase())) {
    name = `${baseName} ${counter}`;
    counter += 1;
  }
  const id = input.id && !used.has(input.id) ? input.id : uniqueId(input.id || name, used);
  const workspace = createEmptyWorkspace(id, name.slice(0, 80));
  if (input.icon) workspace.icon = input.icon.slice(0, 8);
  if (input.layout) workspace.layout = input.layout;
  if (input.palette) workspace.palette = input.palette;
  if (input.themeMode) workspace.themeMode = input.themeMode;
  config.workspaces.items.push(workspace);
  return id;
}

/**
 * Duplicate a workspace. Global commands are not duplicated; workspace extras
 * and overrides are deep-cloned so edits stay independent.
 * @param {any} config
 * @param {string} workspaceId
 * @returns {string | null}
 */
export function duplicateWorkspace(config, workspaceId) {
  const index = config.workspaces.items.findIndex((/** @type {any} */ w) => w.id === workspaceId);
  if (index === -1) return null;
  const source = config.workspaces.items[index];
  const copy = deepClone(source);
  const used = new Set(workspaceIds(config));
  const id = uniqueId(`${source.id}-copy`, used);
  copy.id = id;
  const names = new Set(config.workspaces.items.map((/** @type {any} */ w) => w.name.toLowerCase()));
  let name = `${source.name} copy`;
  let counter = 2;
  while (names.has(name.toLowerCase())) {
    name = `${source.name} copy ${counter}`;
    counter += 1;
  }
  copy.name = name.slice(0, 80);
  config.workspaces.items.splice(index + 1, 0, copy);
  return id;
}

/**
 * Delete a workspace unless it is the last one. Global commands are untouched.
 * @param {any} config
 * @param {string} workspaceId
 * @returns {{ ok: boolean, code?: string }}
 */
export function deleteWorkspace(config, workspaceId) {
  if (config.workspaces.items.length <= 1) return { ok: false, code: 'workspace.last' };
  const index = config.workspaces.items.findIndex((/** @type {any} */ w) => w.id === workspaceId);
  if (index === -1) return { ok: false, code: 'workspace.missing' };
  config.workspaces.items.splice(index, 1);
  if (config.workspaces.activeId === workspaceId) {
    config.workspaces.activeId = config.workspaces.items[Math.max(0, index - 1)].id;
  }
  return { ok: true };
}

/**
 * @param {any} config
 * @param {string} workspaceId
 * @param {string} name
 */
export function renameWorkspace(config, workspaceId, name) {
  const workspace = config.workspaces.items.find((/** @type {any} */ w) => w.id === workspaceId);
  if (!workspace) return false;
  const trimmed = String(name ?? '')
    .trim()
    .slice(0, 80);
  if (!trimmed) return false;
  workspace.name = trimmed;
  return true;
}

/**
 * Move a workspace by offset (-1 / +1).
 * @param {any} config
 * @param {string} workspaceId
 * @param {number} delta
 */
export function reorderWorkspace(config, workspaceId, delta) {
  const items = config.workspaces.items;
  const index = items.findIndex((/** @type {any} */ w) => w.id === workspaceId);
  const target = index + delta;
  if (index === -1 || target < 0 || target >= items.length) return false;
  const [item] = items.splice(index, 1);
  items.splice(target, 0, item);
  return true;
}

/**
 * @param {any} config
 * @param {string} workspaceId
 */
export function switchWorkspace(config, workspaceId) {
  if (!config.workspaces.items.some((/** @type {any} */ w) => w.id === workspaceId)) return false;
  config.workspaces.activeId = workspaceId;
  return true;
}

/**
 * Ensure the built-in default workspace exists (restore default).
 * @param {any} config
 * @returns {string}
 */
export function restoreDefaultWorkspace(config) {
  const existing = config.workspaces.items.find((/** @type {any} */ w) => w.id === 'default');
  if (existing) return existing.id;
  const used = new Set(workspaceIds(config));
  const id = used.has('default') ? uniqueId('default', used) : 'default';
  const workspace = createEmptyWorkspace(id, 'Default');
  config.workspaces.items.unshift(workspace);
  return id;
}

/**
 * Return workspace-specific hidden commands for the active workspace.
 * @param {any} config
 */
export function activeWorkspaceHiddenCommands(config) {
  const workspace = getActiveWorkspace(config);
  return Array.isArray(workspace?.commands?.hidden) ? workspace.commands.hidden : [];
}
