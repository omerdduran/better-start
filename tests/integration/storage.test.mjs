import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageService, StorageError, STORAGE_KEYS, prepareImportedConfig } from '../../src/platform/storage.js';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { deepClone, sleep } from '../../src/core/utils.js';
import { FakeBacking, FakeRaw, quotaError } from './fake-storage.mjs';

test('fresh install uses local backend with privacy-safe defaults and writes no legacy keys', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  const state = await service.init();
  assert.equal(state.config.privacy.sync, false);
  assert.equal(state.config.privacy.weather, false);
  assert.equal(state.status.backend, 'local');
  assert.equal(state.status.syncAvailable, true);
  assert.equal(Object.keys(backing.areas.local).length, 0);
  assert.equal(Object.keys(backing.areas.sync).length, 0);
  assert.equal(state.localData.schemaVersion, 2);
  service.destroy();
});

test('save/load persists validated config and local data separately', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const next = service.getConfig();
  next.general.pageTitle = 'Persisted Title';
  await service.saveConfig(next);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'local note', updatedAt: 42 };
  });
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG].general.pageTitle, 'Persisted Title');
  assert.equal(backing.areas.local[STORAGE_KEYS.LOCAL].notes.text, 'local note');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);

  const service2 = new StorageService({ raw: new FakeRaw(backing) });
  const state2 = await service2.init();
  assert.equal(state2.config.general.pageTitle, 'Persisted Title');
  assert.equal(state2.localData.notes.text, 'local note');
  assert.equal(state2.status.migrated, false);
  service.destroy();
  service2.destroy();
});

test('invalid configuration is rejected before persistence and leaves current data intact', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const initial = service.getConfig();
  const bad = service.getConfig();
  bad.general.focusPage = 'yes';
  await assert.rejects(
    () => service.saveConfig(bad),
    (error) => error instanceof StorageError && error.code === 'storage.invalid' && error.issues.length > 0
  );
  assert.deepEqual(service.getConfig(), initial);
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG], undefined);
  const badMutate = await service
    .updateConfig((draft) => {
      draft.appearance.palette = 'nonexistent';
    })
    .catch((error) => error);
  assert.equal(badMutate.code, 'storage.invalid');
  assert.deepEqual(service.getConfig(), initial);
  service.destroy();
});

test('legacy flat sync data migrates to v2 in sync backend without deleting legacy keys', async () => {
  const backing = new FakeBacking();
  backing.areas.sync = {
    theme: 'catppuccin',
    defaultSearch: 'google',
    weatherEnabled: false,
    customCommands: { ghrepo: { name: 'Repo', url: 'https://github.com', searchTemplate: '/search?q={}' } },
    deletedCommands: ['u'],
    commandsOrder: ['g', 'ghrepo'],
    pageTitle: 'Legacy Sync',
    clock24h: true
  };
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  const state = await service.init();
  assert.equal(state.migrated, true);
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.privacy.sync, true);
  assert.equal(state.config.general.pageTitle, 'Legacy Sync');
  assert.equal(state.config.appearance.palette, 'catppuccin');
  assert.equal(state.config.search.engine, 'google');
  assert.equal(state.config.commands.custom.ghrepo.name, 'Repo');
  assert.equal(state.config.widgets.clock.format24h, true);
  // legacy keys are preserved untouched
  assert.equal(backing.areas.sync.theme, 'catppuccin');
  assert.equal(backing.areas.sync.pageTitle, 'Legacy Sync');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.ok(backing.areas.sync[STORAGE_KEYS.SYNC_MANIFEST], 'sync config should use a chunked manifest');
  assert.equal(backing.areas.local[STORAGE_KEYS.META].backend, 'sync');
  assert.equal(backing.areas.local[STORAGE_KEYS.META].migratedFromLegacy, true);
  service.destroy();

  // Second startup reads v2 and does not re-run migration
  const service2 = new StorageService({ raw: new FakeRaw(backing) });
  const state2 = await service2.init();
  assert.equal(state2.migrated, false);
  assert.equal(state2.config.general.pageTitle, 'Legacy Sync');
  assert.equal(state2.status.backend, 'sync');
  service2.destroy();
});

test('legacy local data migrates to local backend and absent weather stays disabled', async () => {
  const backing = new FakeBacking();
  backing.areas.local = { defaultSearch: 'bing', pageTitle: 'Local Legacy', focusPage: false, clockShowSeconds: true };
  const service = new StorageService({ raw: new FakeRaw(backing) });
  const state = await service.init();
  assert.equal(state.migrated, true);
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.privacy.sync, false);
  assert.equal(state.config.search.engine, 'bing');
  assert.equal(state.config.general.focusPage, false);
  assert.equal(state.config.widgets.weather.enabled, false);
  assert.equal(state.config.privacy.weather, false);
  assert.equal(state.config.widgets.clock.showSeconds, true);
  // legacy keys preserved
  assert.equal(backing.areas.local.defaultSearch, 'bing');
  service.destroy();
});

test('sync write failure during migration falls back to local storage with a warning', async () => {
  const backing = new FakeBacking();
  backing.areas.sync = { defaultSearch: 'google', pageTitle: 'Sync Legacy' };
  const raw = new FakeRaw(backing, {
    failSet: (area) => (area === 'sync' ? quotaError() : null)
  });
  const service = new StorageService({ raw });
  const state = await service.init();
  assert.equal(state.migrated, true);
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.privacy.sync, false);
  assert.equal(state.config.general.pageTitle, 'Sync Legacy');
  assert.ok(state.warnings.some((w) => w.code === 'storage.migration_sync_failed'));
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.sync.defaultSearch, 'google');
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG].general.pageTitle, 'Sync Legacy');
  service.destroy();
});

test('corrupted configuration and local data are preserved for recovery and defaults load', async () => {
  const backing = new FakeBacking();
  backing.areas.local[STORAGE_KEYS.CONFIG] = { schemaVersion: 2, general: { focusPage: 'broken' } };
  backing.areas.local[STORAGE_KEYS.LOCAL] = { schemaVersion: 2, todos: 'not-an-array' };
  const service = new StorageService({ raw: new FakeRaw(backing) });
  const state = await service.init();
  assert.equal(state.config.general.focusPage, true);
  assert.equal(state.config.schemaVersion, 2);
  assert.ok(['storage.corrupt_config', 'storage.corrupt_local'].includes(state.recovery.code));
  assert.equal(state.localData.todos.length, 0);
  // damaged raw document was not deleted automatically
  assert.deepEqual(backing.areas.local[STORAGE_KEYS.CONFIG], { schemaVersion: 2, general: { focusPage: 'broken' } });
  assert.deepEqual(state.localData.todos, []);
  service.destroy();

  const onlyConfig = new FakeBacking();
  onlyConfig.areas.local[STORAGE_KEYS.CONFIG] = 'garbage';
  const service2 = new StorageService({ raw: new FakeRaw(onlyConfig) });
  const state2 = await service2.init();
  assert.equal(state2.recovery.code, 'storage.corrupt_config');
  assert.equal(state2.config.general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  service2.destroy();
});

test('sync availability fallback is detected once at init and never per-operation', async () => {
  const backing = new FakeBacking();
  backing.areas.sync[STORAGE_KEYS.CONFIG] = deepClone(DEFAULT_CONFIG);
  backing.areas.local[STORAGE_KEYS.META] = { schemaVersion: 2, backend: 'sync' };
  const raw = new FakeRaw(backing, { syncUnavailable: true });
  const service = new StorageService({ raw });
  const state = await service.init();
  assert.equal(state.status.syncAvailable, false);
  assert.equal(state.status.fallback, true);
  assert.equal(state.status.backend, 'local');
  assert.ok(state.warnings.some((w) => w.code === 'storage.sync_fallback'));
  assert.equal(state.config.schemaVersion, 2);
  assert.equal(service.getConfig().privacy.sync, false);
  // Saving with sync enabled is rejected explicitly rather than silently swapped
  const next = service.getConfig();
  next.privacy.sync = true;
  await assert.rejects(
    () => service.saveConfig(next),
    (error) => error.code === 'storage.sync_unavailable'
  );
  service.destroy();
});

test('backend switching writes sync, removes stale copies, and disables back to local', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const syncConfig = service.getConfig();
  syncConfig.general.pageTitle = 'Synced';
  await service.saveConfig(syncConfig);
  await service.setSyncEnabled(true);
  assert.equal(service.getStatus().backend, 'sync');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.ok(backing.areas.sync[STORAGE_KEYS.SYNC_MANIFEST], 'sync config should use a chunked manifest');
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.META].backend, 'sync');
  const syncedCheck = new StorageService({ raw: new FakeRaw(backing) });
  const syncedState = await syncedCheck.init();
  assert.equal(syncedState.config.general.pageTitle, 'Synced');
  syncedCheck.destroy();

  await service.updateConfig((draft) => {
    draft.general.pageTitle = 'Local Again';
  });
  await service.setSyncEnabled(false);
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG].general.pageTitle, 'Local Again');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.sync[STORAGE_KEYS.SYNC_MANIFEST], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.META].backend, 'local');
  service.destroy();
});

test('quota failure on backend switch rolls back metadata and state', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const original = service.getConfig();
  const beforeLocal = await backing.get('local', null);
  raw.failSet = (area) => (area === 'sync' ? quotaError() : null);
  await assert.rejects(
    () => service.setSyncEnabled(true),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(service.getStatus().backend, 'local');
  assert.deepEqual(service.getConfig(), original);
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.META], undefined);
  assert.deepEqual(await backing.get('local', null), beforeLocal);
  service.destroy();
});

test('cross-tab config and local data updates propagate through storage events', async () => {
  const backing = new FakeBacking();
  const serviceA = new StorageService({ raw: new FakeRaw(backing) });
  const serviceB = new StorageService({ raw: new FakeRaw(backing) });
  await serviceA.init();
  await serviceB.init();
  let eventsB = 0;
  serviceB.subscribe(() => {
    eventsB += 1;
  });
  const next = serviceA.getConfig();
  next.general.pageTitle = 'From Tab A';
  await serviceA.saveConfig(next);
  await sleep(20);
  assert.equal(serviceB.getConfig().general.pageTitle, 'From Tab A');
  assert.ok(eventsB >= 1);

  await serviceA.updateLocalData((draft) => {
    draft.notes = { text: 'shared local', updatedAt: 7 };
  });
  await sleep(20);
  assert.equal(serviceB.getLocalData().notes.text, 'shared local');
  serviceA.destroy();
  serviceB.destroy();
});

test('sync config keeps local personal data out of sync storage when synced backend is active', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  await service.setSyncEnabled(true);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'private notes never synced', updatedAt: 1 };
    draft.todos = [{ id: 't1', text: 'private task', done: false, createdAt: 1 }];
  });
  assert.equal(backing.areas.sync[STORAGE_KEYS.LOCAL], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.LOCAL].notes.text, 'private notes never synced');
  assert.equal(JSON.stringify(backing.areas.sync).includes('private notes'), false);
  service.destroy();
});

test('reset restores defaults locally, removes sync config, and optionally clears local data', async () => {
  const backing = new FakeBacking();
  backing.areas.local.legacyKey = 'keep-me';
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const syncConfig = service.getConfig();
  syncConfig.general.pageTitle = 'Before Reset';
  await service.saveConfig(syncConfig);
  await service.setSyncEnabled(true);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'keep?', updatedAt: 1 };
  });

  const result = await service.resetConfig({ includeLocal: false });
  assert.equal(result.config.general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assert.equal(result.config.privacy.sync, false);
  assert.equal(result.localData.notes.text, 'keep?');
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG].general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assert.equal(backing.areas.local.legacyKey, 'keep-me');

  await service.resetConfig({ includeLocal: true });
  assert.equal(service.getLocalData().notes.text, '');
  assert.equal(backing.areas.local[STORAGE_KEYS.LOCAL], undefined);
  service.destroy();
});

test('replaceConfig validates both documents and rolls back on localData write failure', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const initialConfig = service.getConfig();
  const nextConfig = service.getConfig();
  nextConfig.general.pageTitle = 'Import Target';

  await assert.rejects(
    () => service.replaceConfig(nextConfig, { localData: { schemaVersion: 2, todos: 'bad' } }),
    (error) => error.code === 'storage.invalid'
  );
  assert.equal(service.getConfig().general.pageTitle, initialConfig.general.pageTitle);

  // Local write failure after config write triggers rollback.
  let failLocalOnce = true;
  raw.failSet = (area, items) => {
    if (area === 'local' && STORAGE_KEYS.LOCAL in items && failLocalOnce) {
      failLocalOnce = false;
      return quotaError();
    }
    return null;
  };
  const localData = { schemaVersion: 2, notes: { text: 'imported local', updatedAt: 3 }, todos: [], countdowns: [], readingList: [] };
  await assert.rejects(
    () => service.replaceConfig(nextConfig, { localData }),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(service.getConfig().general.pageTitle, initialConfig.general.pageTitle);
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(service.getLocalData().notes.text, '');

  raw.failSet = null;
  const result = await service.replaceConfig(nextConfig, { localData });
  assert.equal(result.config.general.pageTitle, 'Import Target');
  assert.equal(result.localData.notes.text, 'imported local');
  service.destroy();
});

test('concurrent updates are serialized without losing changes', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  await Promise.all([
    service.updateConfig((draft) => {
      draft.commands.order.push('one');
    }),
    service.updateConfig((draft) => {
      draft.commands.order.push('two');
    }),
    service.updateConfig((draft) => {
      draft.commands.order.push('three');
    })
  ]);
  const order = service.getConfig().commands.order;
  assert.deepEqual(order.slice().sort(), ['one', 'three', 'two']);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  await reload.init();
  assert.deepEqual(reload.getConfig().commands.order.slice().sort(), ['one', 'three', 'two']);
  service.destroy();
  reload.destroy();
});

test('prepareImportedConfig handles v2 and legacy formats', () => {
  const legacy = prepareImportedConfig({ settings: { defaultSearch: 'brave' }, customCommands: {} });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.migrated, true);
  assert.equal(legacy.config.search.engine, 'brave');
  const v2 = prepareImportedConfig(deepClone(DEFAULT_CONFIG));
  assert.equal(v2.ok, true);
  assert.equal(v2.migrated, false);
  assert.equal(prepareImportedConfig({ foo: 'bar' }).ok, false);
  assert.equal(prepareImportedConfig('nope').ok, false);
});
