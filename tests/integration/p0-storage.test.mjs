import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageService, StorageError, STORAGE_KEYS } from '../../src/platform/storage.js';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { deepClone } from '../../src/core/utils.js';
import { addWorkspace } from '../../src/core/workspaces.js';
import { FakeBacking, FakeRaw, quotaError } from './fake-storage.mjs';

const TX = STORAGE_KEYS.TX;
const CONFIG = STORAGE_KEYS.CONFIG;
const LOCAL = STORAGE_KEYS.LOCAL;
const META = STORAGE_KEYS.META;
const MANIFEST = STORAGE_KEYS.SYNC_MANIFEST;

function makeController(decide) {
  const state = { crashed: false, triggered: false };
  const fn = (op) => {
    if (state.crashed) return 'crash';
    const decision = decide(op, state);
    if (!decision) return null;
    if (decision === 'crash') {
      state.crashed = true;
      state.triggered = true;
      return 'crash';
    }
    return decision;
  };
  fn.state = state;
  return fn;
}

function installController(raw, controller) {
  raw.failSet = (area, items, action) => {
    const decision = controller({ type: 'set', area, items, action });
    if (decision === 'crash') {
      const error = new Error('Simulated process termination');
      error.code = 'simulated.crash';
      return error;
    }
    return decision;
  };
  raw.failRemove = (area, keys, action) => {
    const decision = controller({ type: 'remove', area, keys, action });
    if (decision === 'crash') {
      const error = new Error('Simulated process termination');
      error.code = 'simulated.crash';
      return error;
    }
    return decision;
  };
}

function syncConfigKeys(area) {
  return Object.keys(area)
    .filter((key) => key === CONFIG || key === MANIFEST || key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX))
    .sort();
}

async function seedLocal(backing, { title = 'Local Stable', note = 'stable local note', command = true } = {}) {
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const config = service.getConfig();
  config.general.pageTitle = title;
  if (command) {
    config.commands.custom.stable = { name: 'Stable Command', url: 'https://example.com/stable' };
  }
  await service.saveConfig(config);
  await service.updateLocalData((draft) => {
    draft.notes = { text: note, updatedAt: 123 };
  });
  service.destroy();
}

async function seedSync(backing, { title = 'Synced Stable', note = 'synced profile local note', command = true } = {}) {
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const config = service.getConfig();
  config.general.pageTitle = title;
  if (command) config.commands.custom.stable = { name: 'Stable Command', url: 'https://example.com/stable' };
  await service.saveConfig(config);
  await service.updateLocalData((draft) => {
    draft.notes = { text: note, updatedAt: 123 };
  });
  await service.setSyncEnabled(true);
  service.destroy();
}

function importConfig(title, sync = false) {
  const config = deepClone(DEFAULT_CONFIG);
  config.general.pageTitle = title;
  config.privacy.sync = sync;
  config.commands.custom.imported = { name: 'Imported Commands', url: 'https://example.com/imported' };
  return config;
}

function legacySnapshot(backing) {
  const pick = (area) => {
    const out = {};
    for (const [key, value] of Object.entries(backing.areas[area])) {
      if (key.startsWith('v2.') && key !== TX) out[key] = deepClone(value);
    }
    return out;
  };
  return { local: pick('local'), sync: pick('sync'), includeSync: true };
}

async function crashLocalToSync(decide) {
  const backing = new FakeBacking();
  await seedLocal(backing, { title: 'Local Stable', note: 'stable local note' });
  const raw = new FakeRaw(backing);
  const controller = makeController(decide);
  installController(raw, controller);
  const service = new StorageService({ raw });
  await service.init();
  await assert.rejects(() => service.setSyncEnabled(true));
  assert.equal(controller.state.triggered, true, 'crash injection point must be reached');
  service.destroy();
  return { backing, controller };
}

async function crashSyncToLocal(decide) {
  const backing = new FakeBacking();
  await seedSync(backing, { title: 'Synced Stable', note: 'synced profile local note' });
  const raw = new FakeRaw(backing);
  const controller = makeController(decide);
  installController(raw, controller);
  const service = new StorageService({ raw });
  await service.init();
  await assert.rejects(() => service.setSyncEnabled(false));
  assert.equal(controller.state.triggered, true, 'crash injection point must be reached');
  service.destroy();
  return { backing, controller };
}

function assertEmptySync(backing) {
  assert.deepEqual(syncConfigKeys(backing.areas.sync), []);
}

function assertLocalState(backing, title) {
  assert.equal(backing.areas.local[CONFIG]?.general?.pageTitle, title);
  assert.equal(backing.areas.local[META]?.backend ?? 'local', 'local');
  assert.equal(backing.areas.local[TX], undefined);
}

function assertSyncState(backing, title) {
  assert.equal(backing.areas.local[META]?.backend, 'sync');
  assert.equal(backing.areas.local[CONFIG], undefined);
  assert.equal(backing.areas.local[TX], undefined);
  assert.ok(backing.areas.sync[MANIFEST], 'sync manifest should exist');
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  return reload.init().then((state) => {
    assert.equal(state.status.backend, 'sync');
    assert.equal(state.config.general.pageTitle, title);
    reload.destroy();
  });
}

// ---------- P0-06: interrupted transaction recovery ----------

test('P0-06 local->sync interruption matrix restores local config, sync records and journal', async () => {
  const points = [
    {
      name: 'before first sync data write',
      decide: (op) => (op.type === 'set' && op.area === 'sync' ? 'crash' : null),
      expectSyncWritten: false
    },
    {
      name: 'after sync generation written',
      decide: (op) => (op.type === 'set' && op.area === 'local' && op.items[META]?.backend === 'sync' ? 'crash' : null),
      expectSyncWritten: true
    },
    {
      name: 'after metadata write',
      decide: (op) => {
        if (op.type === 'remove' && op.area === 'local') {
          const keys = Array.isArray(op.keys) ? op.keys : [op.keys];
          return keys.includes(CONFIG) ? 'crash' : null;
        }
        return null;
      },
      expectSyncWritten: true
    },
    {
      name: 'after old backend cleanup (immediately before commit)',
      decide: (op) => (op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null),
      expectSyncWritten: true
    }
  ];
  for (const point of points) {
    const { backing } = await crashLocalToSync(point.decide);
    if (point.expectSyncWritten) {
      assert.ok(backing.areas.sync[MANIFEST], `${point.name}: uncommitted sync manifest should exist at crash point`);
      assert.ok(
        Object.keys(backing.areas.sync).some((key) => key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX)),
        `${point.name}: uncommitted sync chunks should exist at crash point`
      );
    } else {
      assert.deepEqual(syncConfigKeys(backing.areas.sync), []);
    }
    assert.ok(backing.areas.local[TX], `${point.name}: prepared journal should remain`);

    const recovered = new StorageService({ raw: new FakeRaw(backing) });
    const state = await recovered.init();
    assert.equal(state.config.general.pageTitle, 'Local Stable', point.name);
    assert.equal(state.status.backend, 'local', point.name);
    assert.equal(state.config.privacy.sync, false, point.name);
    assert.equal(state.localData.notes.text, 'stable local note', point.name);
    assert.equal(state.config.commands.custom.stable?.url, 'https://example.com/stable', point.name);
    assertLocalState(backing, 'Local Stable');
    assertEmptySync(backing);
    assert.ok(
      state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
      point.name
    );
    assert.equal(backing.areas.local[CONFIG].privacy.sync, false, point.name);
    recovered.destroy();

    // Repeated recovery is idempotent and does not re-report success.
    const repeat = new StorageService({ raw: new FakeRaw(backing) });
    const state2 = await repeat.init();
    assert.equal(state2.config.general.pageTitle, 'Local Stable', point.name);
    assert.equal(state2.status.backend, 'local', point.name);
    assert.equal(
      state2.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
      false,
      point.name
    );
    assertLocalState(backing, 'Local Stable');
    assertEmptySync(backing);
    repeat.destroy();
  }
});

test('P0-06 sync->local interruption matrix restores synchronized config, local state and sync generation', async () => {
  const points = [
    {
      name: 'before first local data write',
      decide: (op) => (op.type === 'set' && op.area === 'local' && op.items[CONFIG] ? 'crash' : null),
      expectSyncDeleted: false
    },
    {
      name: 'after local configuration write',
      decide: (op) => (op.type === 'set' && op.area === 'local' && op.items[META]?.backend === 'local' ? 'crash' : null),
      expectSyncDeleted: false
    },
    {
      name: 'after metadata write',
      decide: (op) => (op.type === 'remove' && op.area === 'sync' ? 'crash' : null),
      expectSyncDeleted: false
    },
    {
      name: 'after old backend cleanup (immediately before commit)',
      decide: (op) => (op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null),
      expectSyncDeleted: true
    }
  ];
  for (const point of points) {
    const { backing } = await crashSyncToLocal(point.decide);
    if (point.expectSyncDeleted) assertEmptySync(backing);
    else assert.ok(backing.areas.sync[MANIFEST], `${point.name}: synchronized config should still exist at crash point`);
    assert.ok(backing.areas.local[TX], `${point.name}: prepared journal should remain`);

    const recovered = new StorageService({ raw: new FakeRaw(backing) });
    const state = await recovered.init();
    assert.equal(state.config.general.pageTitle, 'Synced Stable', point.name);
    assert.equal(state.status.backend, 'sync', point.name);
    assert.equal(state.config.privacy.sync, true, point.name);
    assert.equal(state.localData.notes.text, 'synced profile local note', point.name);
    assert.equal(state.config.commands.custom.stable?.url, 'https://example.com/stable', point.name);
    assert.ok(
      state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
      point.name
    );
    await assertSyncState(backing, 'Synced Stable');
    recovered.destroy();

    const repeat = new StorageService({ raw: new FakeRaw(backing) });
    const state2 = await repeat.init();
    assert.equal(state2.config.general.pageTitle, 'Synced Stable', point.name);
    assert.equal(state2.status.backend, 'sync', point.name);
    assert.equal(
      state2.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
      false,
      point.name
    );
    repeat.destroy();
  }
});

test('P0-06 sync->sync and local->local replacement recover exact previous state and preserve private local data', async () => {
  // Sync replacement with imported local data (crash after both writes).
  const syncBacking = new FakeBacking();
  await seedSync(syncBacking, { title: 'Old Sync', note: 'old private note' });
  const syncBefore = deepClone(syncBacking.areas);
  const syncRaw = new FakeRaw(syncBacking);
  const syncController = makeController((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  installController(syncRaw, syncController);
  const syncService = new StorageService({ raw: syncRaw });
  await syncService.init();
  await assert.rejects(() =>
    syncService.replaceConfig(importConfig('New Sync', true), {
      localData: { schemaVersion: 2, notes: { text: 'new private note', updatedAt: 999 }, todos: [], countdowns: [], readingList: [] }
    })
  );
  assert.equal(syncController.state.triggered, true);
  assert.equal(JSON.stringify(syncBacking.areas.sync).includes('new private note'), false);
  syncService.destroy();

  const syncRecovered = new StorageService({ raw: new FakeRaw(syncBacking) });
  const syncState = await syncRecovered.init();
  assert.equal(syncState.status.backend, 'sync');
  assert.equal(syncState.config.general.pageTitle, 'Old Sync');
  assert.equal(syncState.localData.notes.text, 'old private note');
  assert.equal(
    syncState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assert.deepEqual(syncBacking.areas.sync, syncBefore.sync);
  assert.deepEqual(syncBacking.areas.local[LOCAL], syncBefore.local[LOCAL]);
  assert.equal(syncBacking.areas.local[TX], undefined);
  assert.equal(JSON.stringify(syncBacking.areas.sync).includes('local'), false);
  syncRecovered.destroy();

  // Local replacement with local personal data (sync area must remain untouched).
  const localBacking = new FakeBacking();
  await seedLocal(localBacking, { title: 'Old Local', note: 'old local note' });
  localBacking.areas.sync.legacyKey = 'untouched sync legacy';
  const localBefore = deepClone(localBacking.areas);
  const localRaw = new FakeRaw(localBacking);
  const localController = makeController((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  installController(localRaw, localController);
  const localService = new StorageService({ raw: localRaw });
  await localService.init();
  await assert.rejects(() =>
    localService.replaceConfig(importConfig('New Local', true), {
      localData: { schemaVersion: 2, notes: { text: 'new local note', updatedAt: 999 }, todos: [], countdowns: [], readingList: [] }
    })
  );
  assert.equal(localController.state.triggered, true);
  assert.equal(localBacking.areas.local[CONFIG].general.pageTitle, 'New Local');
  assert.equal(localBacking.areas.local[LOCAL].notes.text, 'new local note');
  assert.ok(localBacking.areas.local[TX]);
  localService.destroy();

  const localRecovered = new StorageService({ raw: new FakeRaw(localBacking) });
  const localState = await localRecovered.init();
  assert.equal(localState.status.backend, 'local');
  assert.equal(localState.config.general.pageTitle, 'Old Local');
  assert.equal(localState.config.privacy.sync, false);
  assert.equal(localState.localData.notes.text, 'old local note');
  assert.equal(
    localState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assert.deepEqual(localBacking.areas.local[CONFIG], localBefore.local[CONFIG]);
  assert.deepEqual(localBacking.areas.local[LOCAL], localBefore.local[LOCAL]);
  assert.equal(localBacking.areas.local[TX], undefined);
  assert.deepEqual(localBacking.areas.sync, localBefore.sync);
  assert.deepEqual(syncConfigKeys(localBacking.areas.sync), []);
  localRecovered.destroy();
});

test('P0-06 reset with synchronized configuration recovers old synced state and then resets safely', async () => {
  const backing = new FakeBacking();
  await seedSync(backing, { title: 'Synced Before Reset', note: 'notes stay local' });
  const beforeSync = deepClone(backing.areas.sync);
  const raw = new FakeRaw(backing);
  const controller = makeController((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  installController(raw, controller);
  const service = new StorageService({ raw });
  await service.init();
  await assert.rejects(() => service.resetConfig({ includeLocal: false }));
  assert.equal(controller.state.triggered, true);
  assert.equal(backing.areas.local[CONFIG].general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assert.equal(backing.areas.local[META].backend, 'local');
  assertEmptySync(backing);
  assert.ok(backing.areas.local[TX]);
  service.destroy();

  const recovered = new StorageService({ raw: new FakeRaw(backing) });
  const state = await recovered.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.general.pageTitle, 'Synced Before Reset');
  assert.equal(state.localData.notes.text, 'notes stay local');
  assert.deepEqual(backing.areas.sync, beforeSync);
  assert.equal(backing.areas.local[META].backend, 'sync');
  assert.equal(backing.areas.local[CONFIG], undefined);
  assert.equal(backing.areas.local[TX], undefined);
  assert.ok(state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'));
  recovered.destroy();

  const reset = new StorageService({ raw: new FakeRaw(backing) });
  await reset.init();
  const result = await reset.resetConfig({ includeLocal: false });
  assert.equal(result.config.general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assert.equal(result.localData.notes.text, 'notes stay local');
  assert.equal(reset.getStatus().backend, 'local');
  assert.equal(backing.areas.local[CONFIG].general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assert.equal(backing.areas.local[META].backend, 'local');
  assertEmptySync(backing);
  assert.equal(backing.areas.local[TX], undefined);
  reset.destroy();
});

test('P0-06 interruption before first journal write and immediately after commit are safe', async () => {
  // Journal preparation failure leaves the previous state untouched.
  const backing = new FakeBacking();
  await seedLocal(backing, { title: 'Before Journal' });
  const before = deepClone(backing.areas);
  const raw = new FakeRaw(backing);
  let failedJournal = false;
  raw.failSet = (area, items) => {
    if (!failedJournal && area === 'local' && items[TX]?.state === 'prepared') {
      failedJournal = true;
      return quotaError();
    }
    return null;
  };
  const service = new StorageService({ raw });
  await service.init();
  await assert.rejects(
    () => service.setSyncEnabled(true),
    (error) => error.code === 'storage.transaction_journal_failed'
  );
  assert.deepEqual(backing.areas, before);
  service.destroy();

  // Committed journal marker is cleared on next startup without rollback.
  const committedBacking = new FakeBacking();
  await seedLocal(committedBacking, { title: 'Commit Source' });
  const commitRaw = new FakeRaw(committedBacking);
  let failedRemove = false;
  commitRaw.failRemove = (area, keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    if (!failedRemove && area === 'local' && list.includes(TX) && committedBacking.areas.local[TX]?.state === 'committed') {
      failedRemove = true;
      return quotaError();
    }
    return null;
  };
  const committer = new StorageService({ raw: commitRaw });
  await committer.init();
  await committer.setSyncEnabled(true);
  assert.equal(failedRemove, true);
  assert.equal(committedBacking.areas.local[TX]?.state, 'committed');
  assert.equal(committedBacking.areas.local[META].backend, 'sync');
  assert.ok(committedBacking.areas.sync[MANIFEST]);
  committer.destroy();

  const afterCommit = new StorageService({ raw: new FakeRaw(committedBacking) });
  const state = await afterCommit.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.general.pageTitle, 'Commit Source');
  assert.equal(
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    false
  );
  assert.equal(committedBacking.areas.local[TX], undefined);
  assert.equal(committedBacking.areas.local[META].backend, 'sync');
  afterCommit.destroy();
});

test('P0-06 interruption during rollback and during startup recovery remains retryable', async () => {
  // Interruption during rollback after a failed metadata write.
  const rollbackBacking = new FakeBacking();
  await seedLocal(rollbackBacking, { title: 'Rollback Stable', note: 'rollback note' });
  const rollbackBefore = deepClone(rollbackBacking.areas);
  const rollbackRaw = new FakeRaw(rollbackBacking);
  let failedMeta = false;
  const rollbackController = makeController((op, state) => {
    if (!failedMeta && op.type === 'set' && op.area === 'local' && op.items[META]?.backend === 'sync') {
      failedMeta = true;
      return quotaError();
    }
    if (failedMeta && !state.crashed && op.type === 'set' && op.area === 'local' && op.items[CONFIG]) {
      return 'crash';
    }
    return null;
  });
  installController(rollbackRaw, rollbackController);
  const rollbackService = new StorageService({ raw: rollbackRaw });
  await rollbackService.init();
  await assert.rejects(
    () => rollbackService.setSyncEnabled(true),
    (error) => error.code === 'storage.rollback_failed'
  );
  assert.equal(rollbackController.state.triggered, true);
  assert.ok(rollbackBacking.areas.local[TX], 'interrupted rollback must keep journal');
  rollbackService.destroy();

  const rollbackRecovered = new StorageService({ raw: new FakeRaw(rollbackBacking) });
  const rbState = await rollbackRecovered.init();
  assert.equal(rbState.status.backend, 'local');
  assert.equal(rbState.config.general.pageTitle, 'Rollback Stable');
  assert.equal(rbState.localData.notes.text, 'rollback note');
  assert.equal(
    rbState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(rollbackBacking, 'Rollback Stable');
  assertEmptySync(rollbackBacking);
  assert.deepEqual(rollbackBacking.areas.local[CONFIG], rollbackBefore.local[CONFIG]);
  rollbackRecovered.destroy();

  // Interruption during startup recovery itself (crash after sync cleanup, before local restore).
  const { backing: startupBacking } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const startupRaw = new FakeRaw(startupBacking);
  const startupController = makeController((op) => (op.type === 'set' && op.area === 'local' && op.items[CONFIG] ? 'crash' : null));
  installController(startupRaw, startupController);
  const interrupted = new StorageService({ raw: startupRaw });
  await assert.rejects(
    () => interrupted.init(),
    (error) => error.code === 'storage.recovery_failed'
  );
  assert.equal(startupController.state.triggered, true);
  assert.equal(startupBacking.areas.local[TX]?.state, 'recovering');
  assertEmptySync(startupBacking);
  interrupted.destroy();

  const resumed = new StorageService({ raw: new FakeRaw(startupBacking) });
  const resumedState = await resumed.init();
  assert.equal(resumedState.status.backend, 'local');
  assert.equal(resumedState.config.general.pageTitle, 'Local Stable');
  assert.equal(resumedState.localData.notes.text, 'stable local note');
  assert.equal(
    resumedState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(startupBacking, 'Local Stable');
  assertEmptySync(startupBacking);
  resumed.destroy();
});

test('P0-06 temporarily unavailable sync preserves journal, blocks writes, and retries after availability returns', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const crashState = deepClone(backing.areas);

  // Initialization reports pending recovery instead of skipping sync or clearing the journal.
  const offlineRaw = new FakeRaw(backing, { syncUnavailable: true });
  const pending = new StorageService({ raw: offlineRaw });
  await assert.rejects(
    () => pending.init(),
    (error) => error instanceof StorageError && error.code === 'storage.recovery_pending'
  );
  assert.deepEqual(backing.areas, crashState);
  assert.equal(backing.areas.local[TX]?.state, 'prepared');

  // Once sync becomes available, retrying the same service recovers fully.
  offlineRaw.syncUnavailable = false;
  const retried = await pending.init();
  assert.equal(retried.status.backend, 'local');
  assert.equal(retried.config.general.pageTitle, 'Local Stable');
  assert.equal(retried.localData.notes.text, 'stable local note');
  assert.equal(
    retried.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(backing, 'Local Stable');
  assertEmptySync(backing);
  pending.destroy();

  // An already-initialized live instance cannot write over an unresolved journal while sync is unavailable.
  const liveBacking = new FakeBacking();
  await seedLocal(liveBacking, { title: 'Live Before' });
  const liveRaw = new FakeRaw(liveBacking);
  const live = new StorageService({ raw: liveRaw });
  await live.init();
  liveBacking.areas = deepClone(crashState);
  liveRaw.syncUnavailable = true;
  await assert.rejects(
    () =>
      live.updateConfig((draft) => {
        draft.general.pageTitle = 'Must Not Overwrite';
      }),
    (error) => error.code === 'storage.recovery_pending'
  );
  assert.deepEqual(liveBacking.areas, crashState);
  // Recovery is retried and then the normal mutation proceeds on the restored local backend.
  liveRaw.syncUnavailable = false;
  await live.updateConfig((draft) => {
    draft.general.pageTitle = 'After Recovery';
  });
  assert.equal(liveBacking.areas.local[CONFIG].general.pageTitle, 'After Recovery');
  assert.equal(liveBacking.areas.local[TX], undefined);
  assertEmptySync(liveBacking);
  assert.equal(live.getStatus().backend, 'local');
  live.destroy();
});

test('P0-06 invalid journals and missing synchronized chunks fail safely without discarding valid recovery data', async () => {
  // Invalid journal payloads are preserved under the recovery key and never reported as recovered.
  for (const invalid of ['broken-journal', { version: 2, state: 'prepared', operation: 'x', snapshot: null }]) {
    const backing = new FakeBacking();
    await seedLocal(backing, { title: 'Valid Local', note: 'keep notes' });
    backing.areas.local[TX] = invalid;
    const service = new StorageService({ raw: new FakeRaw(backing) });
    const state = await service.init();
    assert.equal(state.config.general.pageTitle, 'Valid Local');
    assert.equal(state.localData.notes.text, 'keep notes');
    assert.equal(state.status.backend, 'local');
    assert.equal(backing.areas.local[TX], undefined);
    assert.ok(Array.isArray(backing.areas.local[STORAGE_KEYS.CORRUPT_TX]));
    assert.deepEqual(backing.areas.local[STORAGE_KEYS.CORRUPT_TX].at(-1).value, invalid);
    assert.ok(state.warnings.some((warning) => warning.code === 'storage.tx_invalid'));
    assert.equal(
      state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
      false
    );
    service.destroy();
  }

  // Real crash snapshot with a missing synchronized chunk in the journal snapshot fails explicitly.
  const backing = new FakeBacking();
  await seedSync(backing, { title: 'Sync To Preserve', note: 'notes local' });
  const raw = new FakeRaw(backing);
  const controller = makeController((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  installController(raw, controller);
  const service = new StorageService({ raw });
  await service.init();
  await assert.rejects(() => service.setSyncEnabled(false));
  service.destroy();
  assert.equal(backing.areas.local[TX]?.version, 2);
  const snapshotSync = backing.areas.local[TX].snapshot.sync;
  const chunkKey = Object.keys(snapshotSync).find((key) => key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX));
  assert.ok(chunkKey, 'journal snapshot should contain synchronized chunks');
  const savedChunk = snapshotSync[chunkKey];
  delete snapshotSync[chunkKey];
  const beforeFailedRecovery = deepClone(backing.areas);

  const failed = new StorageService({ raw: new FakeRaw(backing) });
  await assert.rejects(
    () => failed.init(),
    (error) => error.code === 'storage.recovery_failed' && error.details?.reason === 'incomplete-sync-snapshot'
  );
  assert.deepEqual(backing.areas, beforeFailedRecovery, 'incomplete recovery data must be preserved untouched');
  assert.ok(backing.areas.local[TX]);
  failed.destroy();

  // Restoring the missing chunk allows an idempotent retry to recover the committed sync state.
  backing.areas.local[TX].snapshot.sync[chunkKey] = savedChunk;
  const retried = new StorageService({ raw: new FakeRaw(backing) });
  const state = await retried.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.general.pageTitle, 'Sync To Preserve');
  assert.equal(
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  await assertSyncState(backing, 'Sync To Preserve');
  retried.destroy();
});

test('P0-06 recovery preserves unrelated local records edited after the interrupted transaction', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  // A legitimate local-data edit occurs after the crashed transaction and
  // before recovery. It is not owned by the switch-backend transaction.
  backing.areas.local[LOCAL].notes.text = 'edited after crash';
  backing.areas.local.legacySentinel = 'preserve unrelated key';
  const recovered = new StorageService({ raw: new FakeRaw(backing) });
  const state = await recovered.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.general.pageTitle, 'Local Stable');
  assert.equal(state.localData.notes.text, 'edited after crash');
  assert.equal(backing.areas.local[LOCAL].notes.text, 'edited after crash');
  assert.equal(backing.areas.local.legacySentinel, 'preserve unrelated key');
  assertLocalState(backing, 'Local Stable');
  assertEmptySync(backing);
  assert.ok(state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'));
  recovered.destroy();
});

test('P0-06 missing chunks in the uncommitted current generation still recover the previous state', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const chunkKey = Object.keys(backing.areas.sync).find((key) => key.startsWith(STORAGE_KEYS.SYNC_CHUNK_PREFIX));
  assert.ok(chunkKey);
  delete backing.areas.sync[chunkKey];
  const recovered = new StorageService({ raw: new FakeRaw(backing) });
  const state = await recovered.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.general.pageTitle, 'Local Stable');
  assert.equal(
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(backing, 'Local Stable');
  assertEmptySync(backing);
  recovered.destroy();
});

test('P0-06 standalone local-only operation and local transaction recovery work without sync support', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing, { isExtension: false });
  const service = new StorageService({ raw });
  const state = await service.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.status.syncAvailable, false);
  await service.updateConfig((draft) => {
    draft.general.pageTitle = 'Standalone Local';
  });
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'standalone note', updatedAt: 1 };
  });
  await assert.rejects(
    () => service.setSyncEnabled(true),
    (error) => error.code === 'storage.sync_unavailable'
  );
  assert.deepEqual(syncConfigKeys(backing.areas.sync), []);
  service.destroy();

  // A real local replacement transaction interrupted before commit recovers in standalone.
  const crashRaw = new FakeRaw(backing, { isExtension: false });
  const controller = makeController((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  installController(crashRaw, controller);
  const crashService = new StorageService({ raw: crashRaw });
  await crashService.init();
  const replacement = importConfig('Standalone Replacement', true);
  await assert.rejects(() => crashService.replaceConfig(replacement));
  assert.equal(controller.state.triggered, true);
  assert.ok(backing.areas.local[TX]);
  crashService.destroy();

  const recovered = new StorageService({ raw: new FakeRaw(backing, { isExtension: false }) });
  const recoveredState = await recovered.init();
  assert.equal(recoveredState.status.backend, 'local');
  assert.equal(recoveredState.config.general.pageTitle, 'Standalone Local');
  assert.equal(recoveredState.config.privacy.sync, false);
  assert.equal(recoveredState.localData.notes.text, 'standalone note');
  assert.equal(
    recoveredState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assert.equal(backing.areas.local[TX], undefined);
  assert.deepEqual(syncConfigKeys(backing.areas.sync), []);
  recovered.destroy();
});

test('P0-06 concurrent initialization from two tabs recovers once and converges on the same state', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const serviceA = new StorageService({ raw: new FakeRaw(backing) });
  const serviceB = new StorageService({ raw: new FakeRaw(backing) });
  const [stateA, stateB] = await Promise.all([serviceA.init(), serviceB.init()]);
  assert.equal(stateA.config.general.pageTitle, 'Local Stable');
  assert.equal(stateB.config.general.pageTitle, 'Local Stable');
  assert.equal(stateA.status.backend, 'local');
  assert.equal(stateB.status.backend, 'local');
  const recoveredWarnings = [stateA, stateB].filter((state) =>
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction')
  );
  assert.equal(recoveredWarnings.length, 1, 'exactly one initialization should perform physical recovery');
  assertLocalState(backing, 'Local Stable');
  assertEmptySync(backing);
  serviceA.destroy();
  serviceB.destroy();
});

test('P0-06 storage quota failure during recovery keeps journal and retries to exact previous state', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const raw = new FakeRaw(backing);
  let failedRestore = false;
  raw.failSet = (area, items) => {
    if (!failedRestore && area === 'local' && items[CONFIG]?.general?.pageTitle === 'Local Stable') {
      failedRestore = true;
      return quotaError();
    }
    return null;
  };
  const quotaService = new StorageService({ raw });
  await assert.rejects(
    () => quotaService.init(),
    (error) => error.code === 'storage.recovery_failed'
  );
  assert.equal(failedRestore, true);
  assert.ok(backing.areas.local[TX], 'quota failure during recovery must retain journal');
  assert.equal(backing.areas.local[TX].state, 'recovering');
  assertEmptySync(backing);
  assert.equal(backing.areas.local[CONFIG], undefined);
  quotaService.destroy();

  const retried = new StorageService({ raw: new FakeRaw(backing) });
  const state = await retried.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.general.pageTitle, 'Local Stable');
  assert.equal(state.localData.notes.text, 'stable local note');
  assert.equal(
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(backing, 'Local Stable');
  assertEmptySync(backing);
  retried.destroy();
});

test('P0-06 recovery preserves newer synchronized generations from another device and flags the conflict', async () => {
  const { backing } = await crashLocalToSync((op) =>
    op.type === 'set' && op.area === 'local' && op.items[TX]?.state === 'committed' ? 'crash' : null
  );
  const journal = backing.areas.local[TX];
  assert.equal(journal.version, 2);
  // Simulate another device committing a newer generation while this journal was pending.
  const externalBacking = new FakeBacking();
  await seedSync(externalBacking, { title: 'Newer From Other Device' });
  const externalManifest = deepClone(externalBacking.areas.sync[MANIFEST]);
  assert.notEqual(externalManifest.txId, journal.id);
  const externalSync = deepClone(externalBacking.areas.sync);
  backing.areas.sync = externalSync;

  const recovered = new StorageService({ raw: new FakeRaw(backing) });
  const state = await recovered.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.general.pageTitle, 'Local Stable');
  assert.ok(state.warnings.some((warning) => warning.code === 'storage.recovery_conflict'));
  assert.equal(
    state.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    false
  );
  assert.deepEqual(backing.areas.sync, externalSync, 'newer external sync generation must be preserved');
  assertLocalState(backing, 'Local Stable');
  assert.ok(Array.isArray(backing.areas.local[STORAGE_KEYS.CORRUPT_TX]));
  assert.equal(backing.areas.local[STORAGE_KEYS.CORRUPT_TX].at(-1).value.id, journal.id);
  recovered.destroy();
});

test('P0-06 legacy v1 journals from the previous release candidate recover in both directions and preserve local data', async () => {
  // Legacy local->sync journal (v1 full snapshot, uncommitted new sync generation).
  const localBacking = new FakeBacking();
  await seedLocal(localBacking, { title: 'Legacy Local', note: 'legacy note' });
  const localSnapshot = legacySnapshot(localBacking);
  const newSyncSource = new FakeBacking();
  await seedLocal(newSyncSource, { title: 'Legacy Local', note: 'legacy note' });
  const newSyncService = new StorageService({ raw: new FakeRaw(newSyncSource) });
  await newSyncService.init();
  await newSyncService.setSyncEnabled(true);
  newSyncService.destroy();
  localBacking.areas.local = {
    [LOCAL]: deepClone(localSnapshot.local[LOCAL]),
    [TX]: { version: 1, state: 'prepared', operation: 'switch-backend', id: 'legacy-ls', snapshot: localSnapshot },
    [META]: { schemaVersion: 2, backend: 'sync', updatedAt: 1 }
  };
  localBacking.areas.sync = deepClone(newSyncSource.areas.sync);
  const localRecovered = new StorageService({ raw: new FakeRaw(localBacking) });
  const localState = await localRecovered.init();
  assert.equal(localState.status.backend, 'local');
  assert.equal(localState.config.general.pageTitle, 'Legacy Local');
  assert.equal(localState.localData.notes.text, 'legacy note');
  assert.equal(
    localState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  assertLocalState(localBacking, 'Legacy Local');
  assertEmptySync(localBacking);
  localRecovered.destroy();

  // Legacy sync->local journal (v1 full snapshot, synchronized data deleted before crash).
  const syncBacking = new FakeBacking();
  await seedSync(syncBacking, { title: 'Legacy Sync', note: 'legacy sync note' });
  const syncSnapshot = legacySnapshot(syncBacking);
  syncBacking.areas.sync = {};
  syncBacking.areas.local[CONFIG] = importConfig('Legacy Local Replacement', false);
  syncBacking.areas.local[META] = { schemaVersion: 2, backend: 'local', updatedAt: 1 };
  syncBacking.areas.local[TX] = {
    version: 1,
    state: 'prepared',
    operation: 'switch-backend',
    id: 'legacy-sl',
    snapshot: syncSnapshot
  };
  const syncRecovered = new StorageService({ raw: new FakeRaw(syncBacking) });
  const syncState = await syncRecovered.init();
  assert.equal(syncState.status.backend, 'sync');
  assert.equal(syncState.config.general.pageTitle, 'Legacy Sync');
  assert.equal(syncState.localData.notes.text, 'legacy sync note');
  assert.equal(
    syncState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'),
    true
  );
  await assertSyncState(syncBacking, 'Legacy Sync');
  syncRecovered.destroy();

  // Legacy local replacement journal restores local config and personal data.
  const replaceBacking = new FakeBacking();
  await seedLocal(replaceBacking, { title: 'Legacy Before Import', note: 'legacy old note' });
  const replaceSnapshot = legacySnapshot(replaceBacking);
  replaceBacking.areas.local[CONFIG] = importConfig('Legacy Imported', false);
  replaceBacking.areas.local[LOCAL].notes.text = 'legacy imported note';
  replaceBacking.areas.local[TX] = {
    version: 1,
    state: 'prepared',
    operation: 'replace-config',
    id: 'legacy-replace',
    snapshot: replaceSnapshot
  };
  const replaceRecovered = new StorageService({ raw: new FakeRaw(replaceBacking) });
  const replaceState = await replaceRecovered.init();
  assert.equal(replaceState.config.general.pageTitle, 'Legacy Before Import');
  assert.equal(replaceState.localData.notes.text, 'legacy old note');
  assert.equal(replaceBacking.areas.local[TX], undefined);
  replaceRecovered.destroy();
});

// ---------- P0-07: authoritative backend selection across contexts ----------

function createManualRaw(backing) {
  const raw = new FakeRaw(backing);
  let listener = null;
  raw.storage.onChanged = (callback) => {
    listener = callback;
    return () => {
      if (listener === callback) listener = null;
    };
  };
  raw.deliver = (changes, area = 'local') => listener?.(changes, area);
  return raw;
}

async function newService(backing, { manual = false } = {}) {
  const raw = manual ? createManualRaw(backing) : new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  return { service, raw };
}

function restart(backing) {
  const service = new StorageService({ raw: new FakeRaw(backing) });
  return service.init().then((state) => ({ service, state }));
}

test('P0-07 stale context import after sync is disabled writes local only and persists after restart', async () => {
  const backing = new FakeBacking();
  const A = await newService(backing);
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Shared Sync Title';
  });
  await A.service.setSyncEnabled(true);
  const B = await newService(backing, { manual: true });
  assert.equal(B.service.getStatus().backend, 'sync');
  // B observed sync, then events stop arriving when A disables sync.
  await A.service.setSyncEnabled(false);
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Authoritative Local Title';
  });
  assert.equal(backing.areas.local[META].backend, 'local');
  assert.equal(B.service.getStatus().backend, 'sync', 'stale context still believes sync is active');

  const imported = importConfig('Imported Through Stale Context', true);
  const privateLocal = {
    schemaVersion: 2,
    notes: { text: 'private imported note', updatedAt: 321 },
    todos: [],
    countdowns: [],
    readingList: []
  };
  const result = await B.service.replaceConfig(imported, { localData: privateLocal });
  assert.equal(result.config.general.pageTitle, 'Imported Through Stale Context');
  assert.equal(result.config.privacy.sync, false);
  assert.ok(result.warnings.some((warning) => warning.code === 'import.sync_preserved'));
  assert.equal(B.service.getStatus().backend, 'local');
  assert.equal(backing.areas.local[META].backend, 'local');
  assert.equal(backing.areas.local[CONFIG].general.pageTitle, 'Imported Through Stale Context');
  assert.equal(backing.areas.local[CONFIG].privacy.sync, false);
  assert.equal(backing.areas.local[LOCAL].notes.text, 'private imported note');
  assertEmptySync(backing);
  assert.equal(JSON.stringify(backing.areas.sync).includes('private imported note'), false);
  A.service.destroy();
  B.service.destroy();

  const restarted = await restart(backing);
  assert.equal(restarted.state.status.backend, 'local');
  assert.equal(restarted.state.config.general.pageTitle, 'Imported Through Stale Context');
  assert.equal(restarted.state.config.privacy.sync, false);
  assert.equal(restarted.state.localData.notes.text, 'private imported note');
  restarted.service.destroy();
});

test('P0-07 stale ordinary edits (appearance, commands, workspaces, reset) never write to disabled sync', async () => {
  const scenarios = {
    appearance: (draft) => {
      draft.appearance.palette = 'catppuccin';
    },
    commands: (draft) => {
      draft.commands.custom.afterDisable = { name: 'After Disable', url: 'https://example.com/after' };
    },
    workspaces: (draft) => {
      addWorkspace(draft, { name: 'Stale Workspace Edit' });
    }
  };
  for (const [name, mutate] of Object.entries(scenarios)) {
    const backing = new FakeBacking();
    const A = await newService(backing);
    await A.service.updateConfig((draft) => {
      draft.general.pageTitle = 'Sync Campaign';
    });
    await A.service.setSyncEnabled(true);
    const B = await newService(backing, { manual: true });
    assert.equal(B.service.getStatus().backend, 'sync');
    await A.service.setSyncEnabled(false);
    assertEmptySync(backing);

    await B.service.updateConfig(mutate);
    assert.equal(backing.areas.local[META].backend, 'local', name);
    assert.equal(B.service.getStatus().backend, 'local', name);
    assertEmptySync(backing);
    assert.equal(backing.areas.local[TX], undefined, name);
    A.service.destroy();
    B.service.destroy();
    const restarted = await restart(backing);
    assert.equal(restarted.state.status.backend, 'local', name);
    if (name === 'appearance') assert.equal(restarted.state.config.appearance.palette, 'catppuccin');
    if (name === 'commands') assert.equal(restarted.state.config.commands.custom.afterDisable.url, 'https://example.com/after');
    if (name === 'workspaces') assert.ok(restarted.state.config.workspaces.items.some((item) => item.name === 'Stale Workspace Edit'));
    restarted.service.destroy();
  }

  // Reset invoked from a stale synced context resets locally and cannot populate sync.
  const resetBacking = new FakeBacking();
  const A = await newService(resetBacking);
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Reset Sync';
  });
  await A.service.setSyncEnabled(true);
  const B = await newService(resetBacking, { manual: true });
  await A.service.setSyncEnabled(false);
  assert.equal(B.service.getStatus().backend, 'sync');
  await B.service.resetConfig({ includeLocal: false });
  assert.equal(resetBacking.areas.local[META].backend, 'local');
  assert.equal(resetBacking.areas.local[CONFIG].general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  assertEmptySync(resetBacking);
  A.service.destroy();
  B.service.destroy();
  const resetRestart = await restart(resetBacking);
  assert.equal(resetRestart.state.status.backend, 'local');
  assert.equal(resetRestart.state.config.general.pageTitle, DEFAULT_CONFIG.general.pageTitle);
  resetRestart.service.destroy();
});

test('P0-07 stale contexts cannot re-enable sync or overwrite newer privacy decisions with saveConfig', async () => {
  const backing = new FakeBacking();
  const A = await newService(backing);
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Privacy Source';
    draft.privacy.geocoding = true;
  });
  await A.service.setSyncEnabled(true);
  const B = await newService(backing, { manual: true });
  const staleDocument = B.service.getConfig();
  assert.equal(staleDocument.privacy.sync, true);
  assert.equal(staleDocument.privacy.geocoding, true);

  await A.service.setSyncEnabled(false);
  await A.service.updateConfig((draft) => {
    draft.privacy.geocoding = false;
    draft.general.pageTitle = 'Fresh Local';
  });
  staleDocument.general.pageTitle = 'Stale Document Title';
  await B.service.saveConfig(staleDocument);
  assert.equal(backing.areas.local[META].backend, 'local');
  assert.equal(backing.areas.local[CONFIG].general.pageTitle, 'Stale Document Title');
  assert.equal(backing.areas.local[CONFIG].privacy.sync, false);
  assert.equal(backing.areas.local[CONFIG].privacy.geocoding, false, 'stale privacy choice must not override newer decision');
  assertEmptySync(backing);
  A.service.destroy();
  B.service.destroy();

  const restarted = await restart(backing);
  assert.equal(restarted.state.status.backend, 'local');
  assert.equal(restarted.state.config.privacy.sync, false);
  assert.equal(restarted.state.config.privacy.geocoding, false);
  assert.equal(restarted.state.config.general.pageTitle, 'Stale Document Title');
  restarted.service.destroy();
});

test('P0-07 ordinary mutation from a stale local context respects sync enabled by another context', async () => {
  const backing = new FakeBacking();
  const A = await newService(backing);
  const B = await newService(backing, { manual: true });
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Sync Turned On';
  });
  await A.service.setSyncEnabled(true);
  assert.equal(B.service.getStatus().backend, 'local', 'B did not receive the sync enable event');
  await B.service.updateConfig((draft) => {
    draft.commands.custom.fromLocalStale = { name: 'From Stale Local', url: 'https://example.com/stale-local' };
  });
  assert.equal(B.service.getStatus().backend, 'sync');
  assert.equal(backing.areas.local[META].backend, 'sync');
  assert.equal(backing.areas.local[CONFIG], undefined);
  assert.ok(backing.areas.sync[MANIFEST]);
  assert.equal(backing.areas.local[TX], undefined);
  A.service.destroy();
  B.service.destroy();
  const restarted = await restart(backing);
  assert.equal(restarted.state.status.backend, 'sync');
  assert.equal(restarted.state.config.general.pageTitle, 'Sync Turned On');
  assert.equal(restarted.state.config.commands.custom.fromLocalStale.url, 'https://example.com/stale-local');
  restarted.service.destroy();
});

test('P0-07 two, five and ten contexts preserve concurrent edits and stale import behavior', async () => {
  for (const count of [2, 5, 10]) {
    const backing = new FakeBacking();
    const services = await Promise.all(Array.from({ length: count }, () => newService(backing, { manual: true })));
    await Promise.all(
      services.map(({ service }, index) =>
        service.updateConfig((draft) => {
          draft.commands.custom[`tab${index}`] = {
            name: `Tab ${index}`,
            url: `https://example.com/tab/${index}`
          };
          if (index === 0) draft.general.pageTitle = `Title-${count}`;
        })
      )
    );
    const restarted = await restart(backing);
    assert.equal(restarted.state.config.general.pageTitle, `Title-${count}`);
    for (let index = 0; index < count; index += 1) {
      assert.equal(restarted.state.config.commands.custom[`tab${index}`]?.url, `https://example.com/tab/${index}`);
    }
    assertEmptySync(backing);
    restarted.service.destroy();
    for (const { service } of services) service.destroy();
  }
});

test('P0-07 delayed and out-of-order notifications reconcile to authoritative storage, not stale events', async () => {
  const backing = new FakeBacking();
  const A = await newService(backing);
  const B = await newService(backing, { manual: true });
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Sync Event Base';
  });
  await A.service.setSyncEnabled(true);
  // B observes sync by restarting while sync is authoritative.
  B.service.destroy();
  const B2 = await newService(backing, { manual: true });
  assert.equal(B2.service.getStatus().backend, 'sync');
  await A.service.setSyncEnabled(false);
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Local Event Authoritative';
  });
  // Deliver stale/out-of-order events: old sync manifest change and then a local event.
  B2.raw.deliver({ [MANIFEST]: { oldValue: null, newValue: { fake: true } } }, 'sync');
  B2.raw.deliver(
    { [CONFIG]: { oldValue: { general: { pageTitle: 'Old' } }, newValue: { general: { pageTitle: 'Fake Old Event' } } } },
    'local'
  );
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(B2.service.getStatus().backend, 'local');
  assert.equal(B2.service.getConfig().general.pageTitle, 'Local Event Authoritative');
  // Missing events entirely still use authoritative state on mutation.
  await B2.service.updateConfig((draft) => {
    draft.general.pageTitle = 'After Out-Of-Order Events';
  });
  assert.equal(backing.areas.local[CONFIG].general.pageTitle, 'After Out-Of-Order Events');
  assertEmptySync(backing);
  A.service.destroy();
  B2.service.destroy();
  const restarted = await restart(backing);
  assert.equal(restarted.state.config.general.pageTitle, 'After Out-Of-Order Events');
  assert.equal(restarted.state.status.backend, 'local');
  restarted.service.destroy();
});

test('P0-07 simultaneous backend transitions and ordinary edits serialize consistently in both directions', async () => {
  // Local -> sync concurrent with ordinary edit.
  const upBacking = new FakeBacking();
  const A = await newService(upBacking);
  const B = await newService(upBacking, { manual: true });
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Transition Up';
  });
  await Promise.all([
    A.service.setSyncEnabled(true),
    B.service.updateConfig((draft) => {
      draft.appearance.palette = 'catppuccin';
    })
  ]);
  assert.equal(upBacking.areas.local[META].backend, 'sync');
  assert.equal(upBacking.areas.local[CONFIG], undefined);
  assert.ok(upBacking.areas.sync[MANIFEST]);
  let restarted = await restart(upBacking);
  assert.equal(restarted.state.status.backend, 'sync');
  assert.equal(restarted.state.config.general.pageTitle, 'Transition Up');
  assert.equal(restarted.state.config.appearance.palette, 'catppuccin');
  restarted.service.destroy();
  A.service.destroy();
  B.service.destroy();

  // Sync -> local concurrent with ordinary edit.
  const downBacking = new FakeBacking();
  const C = await newService(downBacking);
  await C.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Transition Down';
  });
  await C.service.setSyncEnabled(true);
  const D = await newService(downBacking, { manual: true });
  assert.equal(D.service.getStatus().backend, 'sync');
  await Promise.all([
    C.service.setSyncEnabled(false),
    D.service.updateConfig((draft) => {
      draft.commands.custom.concurrent = { name: 'Concurrent', url: 'https://example.com/concurrent' };
    })
  ]);
  assert.equal(downBacking.areas.local[META].backend, 'local');
  assertEmptySync(downBacking);
  restarted = await restart(downBacking);
  assert.equal(restarted.state.status.backend, 'local');
  assert.equal(restarted.state.config.general.pageTitle, 'Transition Down');
  assert.equal(restarted.state.config.commands.custom.concurrent.url, 'https://example.com/concurrent');
  restarted.service.destroy();
  C.service.destroy();
  D.service.destroy();
});

test('P0-07 multiple backend transitions and failed writes maintain authoritative metadata and rollback', async () => {
  const backing = new FakeBacking();
  const A = await newService(backing);
  const stale = await newService(backing, { manual: true });
  await A.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Multi Transition';
  });
  for (let index = 0; index < 4; index += 1) {
    const enable = index % 2 === 0;
    await A.service.setSyncEnabled(enable);
    await stale.service.updateConfig((draft) => {
      draft.commands.custom[`transition${index}`] = {
        name: `Transition ${index}`,
        url: `https://example.com/transition/${index}`
      };
    });
    assert.equal(backing.areas.local[META].backend, enable ? 'sync' : 'local');
    if (enable) assert.ok(backing.areas.sync[MANIFEST]);
    else assertEmptySync(backing);
  }
  const restarted = await restart(backing);
  assert.equal(restarted.state.status.backend, 'local');
  assert.equal(restarted.state.config.general.pageTitle, 'Multi Transition');
  for (let index = 0; index < 4; index += 1) {
    assert.equal(restarted.state.config.commands.custom[`transition${index}`]?.url, `https://example.com/transition/${index}`);
  }
  assertEmptySync(backing);
  restarted.service.destroy();

  // Failed ordinary write from stale context after sync was disabled does not write sync or alter local.
  const failBacking = new FakeBacking();
  const E = await newService(failBacking);
  await E.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Failure Base';
  });
  await E.service.setSyncEnabled(true);
  const F = await newService(failBacking, { manual: true });
  await E.service.setSyncEnabled(false);
  const localBefore = deepClone(failBacking.areas.local);
  F.raw.failSet = (area, items) => (area === 'local' && CONFIG in items ? quotaError() : null);
  await assert.rejects(
    () =>
      F.service.updateConfig((draft) => {
        draft.general.pageTitle = 'Must Fail';
      }),
    (error) => error.code === 'storage.quota'
  );
  assert.deepEqual(failBacking.areas.local, localBefore);
  assertEmptySync(failBacking);
  assert.equal(F.service.getConfig().general.pageTitle, 'Failure Base');
  E.service.destroy();
  F.service.destroy();
  const failRestart = await restart(failBacking);
  assert.equal(failRestart.state.config.general.pageTitle, 'Failure Base');
  assert.equal(failRestart.state.status.backend, 'local');
  failRestart.service.destroy();

  // Failed backend switch rolls back authority and in-memory state.
  const rollbackBacking = new FakeBacking();
  const G = await newService(rollbackBacking);
  await G.service.updateConfig((draft) => {
    draft.general.pageTitle = 'Switch Rollback';
  });
  const beforeSwitch = deepClone(rollbackBacking.areas);
  G.raw.failSet = (area, items) => (area === 'local' && META in items ? quotaError() : null);
  await assert.rejects(
    () => G.service.setSyncEnabled(true),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(G.service.getStatus().backend, 'local');
  assert.equal(G.service.getConfig().general.pageTitle, 'Switch Rollback');
  assert.deepEqual(rollbackBacking.areas, beforeSwitch);
  G.service.destroy();
});
