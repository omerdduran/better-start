import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { validateConfig } from '../../src/core/validation.js';
import { deepClone } from '../../src/core/utils.js';
import {
  resolveWorkspaceConfig,
  addWorkspace,
  renameWorkspace,
  duplicateWorkspace,
  deleteWorkspace,
  reorderWorkspace,
  switchWorkspace,
  restoreDefaultWorkspace,
  activeWorkspaceHiddenCommands
} from '../../src/core/workspaces.js';
import { createRegistry } from '../../src/core/commands/registry.js';

function base() {
  return deepClone(DEFAULT_CONFIG);
}

test('workspace CRUD operations validate and preserve data', () => {
  const config = base();
  config.commands.custom = { global: { name: 'Global', url: 'https://global.example' } };
  const id1 = addWorkspace(config, { name: 'Development', icon: 'DEV', palette: 'nord', layout: 'list' });
  assert.equal(id1, 'development');
  const id2 = addWorkspace(config, { name: 'Development' });
  assert.notEqual(id2, id1);
  assert.equal(config.workspaces.items.length, 3);
  assert.equal(validateConfig(config).ok, true, JSON.stringify(validateConfig(config).errors));

  assert.equal(renameWorkspace(config, id1, 'Dev'), true);
  assert.equal(renameWorkspace(config, id1, '   '), false);
  assert.equal(config.workspaces.items.find((w) => w.id === id1).name, 'Dev');
  assert.equal(switchWorkspace(config, id1), true);
  assert.equal(config.workspaces.activeId, id1);
  assert.equal(switchWorkspace(config, 'missing'), false);

  const copyId = duplicateWorkspace(config, id1);
  assert.ok(copyId);
  assert.equal(config.workspaces.items.find((w) => w.id === copyId).name, 'Dev copy');
  assert.equal(config.workspaces.items.find((w) => w.id === copyId).palette, 'nord');
  // independent command scope objects
  const original = config.workspaces.items.find((w) => w.id === id1);
  const copy = config.workspaces.items.find((w) => w.id === copyId);
  assert.notEqual(original.commands, copy.commands);

  const orderBefore = config.workspaces.items.map((w) => w.id);
  assert.equal(reorderWorkspace(config, id1, 1), true);
  assert.equal(reorderWorkspace(config, config.workspaces.items[0].id, -1), false);
  assert.notDeepEqual(
    config.workspaces.items.map((w) => w.id),
    orderBefore
  );

  const deleteResult = deleteWorkspace(config, copyId);
  assert.equal(deleteResult.ok, true);
  assert.equal(
    config.workspaces.items.some((w) => w.id === copyId),
    false
  );
  // global commands survive workspace deletion
  assert.equal(config.commands.custom.global.url, 'https://global.example');
});

test('at least one workspace must remain and missing active falls back', () => {
  const config = base();
  assert.equal(deleteWorkspace(config, 'default').ok, false);
  const broken = base();
  broken.workspaces.activeId = 'ghost';
  const validated = validateConfig(broken);
  assert.equal(validated.ok, true);
  assert.equal(validated.config.workspaces.activeId, 'default');
});

test('resolveWorkspaceConfig inherits globals and applies workspace overrides', () => {
  const config = base();
  config.widgets.clock.enabled = true;
  config.appearance.palette = 'better-start-light';
  config.appearance.layoutConfig.columns = 4;
  config.appearance.background = { ...config.appearance.background, color: '#111111', blur: 0 };
  const id = addWorkspace(config, { name: 'Dev', palette: 'nord', themeMode: 'dark', layout: 'terminal' });
  const ws = config.workspaces.items.find((w) => w.id === id);
  ws.layoutConfig = { columns: 2 };
  ws.background = { type: 'gradient', gradient: 'linear-gradient(135deg, #222222, #333333)' };
  ws.widgets = { clock: { enabled: false }, calendar: { enabled: true } };
  config.workspaces.activeId = id;

  const effective = resolveWorkspaceConfig(config);
  assert.equal(effective.appearance.palette, 'nord');
  assert.equal(effective.appearance.themeMode, 'dark');
  assert.equal(effective.appearance.layout, 'terminal');
  assert.equal(effective.appearance.layoutConfig.columns, 2);
  assert.equal(effective.appearance.layoutConfig.maxWidth, 960);
  assert.equal(effective.appearance.background.type, 'gradient');
  assert.equal(effective.appearance.background.gradient, 'linear-gradient(135deg, #222222, #333333)');
  assert.equal(effective.appearance.background.color, '#111111'); // inherited field
  assert.equal(effective.widgets.clock.enabled, false);
  assert.equal(effective.widgets.calendar.enabled, true);
  assert.equal(effective.widgets.weather.enabled, false);

  // Global config remains unmodified
  assert.equal(config.appearance.palette, 'better-start-light');
  assert.equal(config.appearance.layoutConfig.columns, 4);
  assert.equal(config.widgets.clock.enabled, true);

  // Explicit workspace resolution
  const defaultEffective = resolveWorkspaceConfig(config, 'default');
  assert.equal(defaultEffective.appearance.palette, 'better-start-light');
  assert.equal(defaultEffective.appearance.layoutConfig.columns, 4);
  assert.equal(defaultEffective.workspaces.activeId, 'default');
});

test('workspace command scope works end-to-end with registry and hidden commands', () => {
  const config = base();
  const id = addWorkspace(config, { name: 'Work' });
  const ws = config.workspaces.items.find((w) => w.id === id);
  ws.commands.extra = { wiki: { name: 'Wiki', url: 'https://wiki.example' } };
  ws.commands.overrides = { g: { name: 'Work GitHub', url: 'https://github.com/work' } };
  ws.commands.hidden = ['a', 'r'];
  config.workspaces.activeId = id;
  assert.deepEqual(activeWorkspaceHiddenCommands(config), ['a', 'r']);
  assert.equal(validateConfig(config).ok, true);

  const reg = createRegistry(config);
  assert.equal(reg.getExact('wiki').name, 'Wiki');
  assert.equal(reg.getExact('g').name, 'Work GitHub');
  assert.equal(
    reg.visible().some((c) => c.key === 'a'),
    false
  );
  assert.equal(
    reg.visible().some((c) => c.key === 'r'),
    false
  );
  assert.equal(
    reg.visible().some((c) => c.key === 'wiki'),
    true
  );

  // deleting workspace leaves global registry clean
  deleteWorkspace(config, id);
  const globalReg = createRegistry(config);
  assert.equal(globalReg.getExact('wiki'), null);
  assert.equal(globalReg.getExact('g').name, 'GitHub');
  assert.equal(
    globalReg.visible().some((c) => c.key === 'a'),
    true
  );
});

test('restoreDefaultWorkspace recreates or returns the built-in default', () => {
  const config = base();
  const id = addWorkspace(config, { name: 'Work' });
  config.workspaces.activeId = id;
  deleteWorkspace(config, 'default');
  assert.equal(
    config.workspaces.items.some((w) => w.id === 'default'),
    false
  );
  const restored = restoreDefaultWorkspace(config);
  assert.equal(restored, 'default');
  assert.equal(config.workspaces.items[0].id, 'default');
  assert.equal(restoreDefaultWorkspace(config), 'default');
  assert.equal(config.workspaces.items.filter((w) => w.id === 'default').length, 1);
});
