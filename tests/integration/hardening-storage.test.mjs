import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageService, StorageError, STORAGE_KEYS } from '../../src/platform/storage.js';
import { DEFAULT_CONFIG } from '../../src/core/defaults.js';
import { deepClone } from '../../src/core/utils.js';
import { FakeBacking, FakeRaw, quotaError } from './fake-storage.mjs';

function makeCommandSet(count) {
  const config = deepClone(DEFAULT_CONFIG);
  config.commands.custom = {};
  for (let i = 0; i < count; i += 1) {
    const key = `cmd${i}`;
    config.commands.custom[key] = {
      name: `Command ${i}`,
      url: `https://example.com/project/${i}/page?reference=${String(i).padStart(6, '0')}`,
      aliases: [`alias${i}a`, `alias${i}b`]
    };
  }
  return config;
}

test('P0-01 concurrent updates from independent instances preserve independent fields', async () => {
  const backing = new FakeBacking();
  const serviceA = new StorageService({ raw: new FakeRaw(backing) });
  const serviceB = new StorageService({ raw: new FakeRaw(backing) });
  await Promise.all([serviceA.init(), serviceB.init()]);
  await Promise.all([
    serviceA.updateConfig((draft) => {
      draft.general.pageTitle = 'Edited';
    }),
    serviceB.updateConfig((draft) => {
      draft.general.language = 'tr';
    })
  ]);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.config.general.pageTitle, 'Edited');
  assert.equal(state.config.general.language, 'tr');
  assert.equal(serviceA.getConfig().general.language, 'tr');
  assert.equal(serviceB.getConfig().general.pageTitle, 'Edited');
  serviceA.destroy();
  serviceB.destroy();
  reload.destroy();
});

test('P0-02 concurrent local data updates across independent instances preserve all categories', async () => {
  const backing = new FakeBacking();
  const serviceA = new StorageService({ raw: new FakeRaw(backing) });
  const serviceB = new StorageService({ raw: new FakeRaw(backing) });
  await Promise.all([serviceA.init(), serviceB.init()]);
  await Promise.all([
    serviceA.updateLocalData((draft) => {
      draft.notes = { text: 'note here', updatedAt: 123 };
    }),
    serviceB.updateLocalData((draft) => {
      draft.stopwatch.elapsedMs = 456;
    })
  ]);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.localData.notes.text, 'note here');
  assert.equal(state.localData.notes.updatedAt, 123);
  assert.equal(state.localData.stopwatch.elapsedMs, 456);
  serviceA.destroy();
  serviceB.destroy();
  reload.destroy();
});

test('P0-02 five and ten concurrent local writes and weather cache isolation', async () => {
  const backing = new FakeBacking();
  const services = Array.from({ length: 5 }, () => new StorageService({ raw: new FakeRaw(backing) }));
  await Promise.all(services.map((service) => service.init()));
  await Promise.all([
    services[0].updateLocalData((draft) => {
      draft.notes = { text: 'keep me', updatedAt: 1 };
    }),
    services[1].updateLocalData((draft) => {
      draft.todos = [{ id: 't1', text: 'task', done: false, createdAt: 1 }];
    }),
    services[2].updateLocalData((draft) => {
      draft.pomodoro.completedFocus = 2;
    }),
    services[3].updateLocalData((draft) => {
      draft.stopwatch.elapsedMs = 900;
    }),
    services[4].updateLocalData((draft) => {
      draft.timer.remainingMs = 1000;
    })
  ]);
  await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      services[index % services.length].updateLocalData((draft) => {
        draft.countdowns = [
          ...draft.countdowns.filter((item) => item.id !== `c${index}`),
          { id: `c${index}`, name: `C${index}`, target: '2027-01-01T00:00:00.000Z' }
        ];
      })
    )
  );
  await services[1].updateLocalData((draft) => {
    draft.weatherCache = {
      'berlin|c': { data: { tempC: 12, tempF: 54, desc: 'Clear', forecast: [] }, fetchedAt: 999 }
    };
  });
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.localData.notes.text, 'keep me');
  assert.equal(state.localData.todos[0].text, 'task');
  assert.equal(state.localData.pomodoro.completedFocus, 2);
  assert.equal(state.localData.stopwatch.elapsedMs, 900);
  assert.equal(state.localData.timer.remainingMs, 1000);
  assert.equal(state.localData.countdowns.length, 10);
  assert.equal(state.localData.weatherCache['berlin|c'].data.tempC, 12);
  for (const service of services) service.destroy();
  reload.destroy();
});

test('P0-03 failed import never leaks previous local configuration into sync', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const privateConfig = service.getConfig();
  privateConfig.general.pageTitle = 'Private Local Title';
  privateConfig.privacy.sync = false;
  await service.saveConfig(privateConfig);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'private note', updatedAt: 4 };
  });
  const previousLocal = deepClone(backing.areas.local);
  let failLocalOnce = true;
  raw.failSet = (area, items) => {
    if (area === 'local' && STORAGE_KEYS.LOCAL in items && failLocalOnce) {
      failLocalOnce = false;
      return quotaError();
    }
    return null;
  };
  const imported = service.getConfig();
  imported.privacy.sync = true;
  imported.privacy.weather = true;
  imported.widgets.weather.enabled = true;
  imported.general.pageTitle = 'Imported Title';
  const localData = { schemaVersion: 2, notes: { text: 'imported', updatedAt: 5 }, todos: [], countdowns: [], readingList: [] };
  await assert.rejects(
    () => service.replaceConfig(imported, { localData }),
    (error) => error instanceof StorageError
  );
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(service.getConfig().general.pageTitle, 'Private Local Title');
  assert.equal(service.getConfig().privacy.sync, false);
  assert.equal(service.getStatus().syncAvailable, true);
  assert.equal(backing.areas.local[STORAGE_KEYS.META]?.backend ?? 'local', 'local');
  assert.deepEqual(backing.areas.sync, {});
  assert.equal(backing.areas.local[STORAGE_KEYS.CONFIG].general.pageTitle, 'Private Local Title');
  assert.equal(backing.areas.local[STORAGE_KEYS.LOCAL].notes.text, 'private note');
  assert.equal(JSON.stringify(backing.areas.local).includes('Private Local Title'), true);
  assert.deepEqual(backing.areas.local[STORAGE_KEYS.CONFIG], previousLocal[STORAGE_KEYS.CONFIG]);

  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.general.pageTitle, 'Private Local Title');
  assert.equal(state.localData.notes.text, 'private note');
  service.destroy();
  reload.destroy();
});

test('P0-03 import cannot silently enable sync, weather or geocoding', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const imported = service.getConfig();
  imported.privacy.sync = true;
  imported.privacy.weather = true;
  imported.privacy.geocoding = true;
  imported.widgets.weather.enabled = true;
  imported.general.pageTitle = 'Imported';
  const result = await service.replaceConfig(imported);
  assert.equal(result.config.privacy.sync, false);
  assert.equal(result.config.privacy.weather, false);
  assert.equal(result.config.privacy.geocoding, false);
  assert.equal(result.config.widgets.weather.enabled, false);
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  assert.equal(backing.areas.local[STORAGE_KEYS.META]?.backend ?? 'local', 'local');
  service.destroy();
});

test('P1-01 sync storage chunks large configurations and migrates single-document storage', async () => {
  const backing = new FakeBacking();
  const legacy = new FakeRaw(backing);
  const service = new StorageService({ raw: legacy });
  await service.init();
  const config = makeCommandSet(100);
  await service.saveConfig(config);
  await service.setSyncEnabled(true);
  assert.equal(service.getStatus().backend, 'sync');
  assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
  const syncKeys = Object.keys(backing.areas.sync).filter((key) => key.startsWith('v2.sync'));
  assert.ok(syncKeys.length >= 2, `expected chunked sync representation, got ${syncKeys.join(',')}`);
  assert.ok(syncKeys.some((key) => key === 'v2.sync.manifest'));
  for (const key of syncKeys) {
    const bytes = Buffer.byteLength(key, 'utf8') + Buffer.byteLength(JSON.stringify(backing.areas.sync[key]), 'utf8');
    assert.ok(bytes <= 8192, `${key} is ${bytes} bytes, above 8192`);
  }
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(Object.keys(state.config.commands.custom).length, 100);
  assert.equal(state.status.backend, 'sync');
  service.destroy();
  reload.destroy();
});

test('P1-01 500 commands sync or fail with actionable capacity error without truncation or data loss', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const config = makeCommandSet(500);
  await service.saveConfig(config);
  let result;
  try {
    await service.setSyncEnabled(true);
    result = 'saved';
  } catch (error) {
    assert.ok(error instanceof StorageError);
    assert.equal(error.code, 'storage.sync_capacity');
    assert.ok(error.details && error.details.requiredBytes > error.details.availableBytes);
    result = 'capacity-error';
  }
  if (result === 'saved') {
    const reload = new StorageService({ raw: new FakeRaw(backing) });
    const state = await reload.init();
    assert.equal(Object.keys(state.config.commands.custom).length, 500);
    reload.destroy();
  } else {
    assert.equal(service.getStatus().backend, 'local');
    assert.equal(backing.areas.sync[STORAGE_KEYS.CONFIG], undefined);
    assert.equal(Object.keys(service.getConfig().commands.custom).length, 500);
    assert.equal(Object.keys(backing.areas.local[STORAGE_KEYS.CONFIG].commands.custom).length, 500);
  }
  service.destroy();
});

test('P1-01 over-quota sync write preserves previous valid sync generation', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const first = makeCommandSet(20);
  first.general.pageTitle = 'First synced';
  await service.saveConfig(first);
  await service.setSyncEnabled(true);
  const beforeManifest = deepClone(backing.areas.sync['v2.sync.manifest']);
  const tooBig = makeCommandSet(500);
  for (const command of Object.values(tooBig.commands.custom)) {
    command.url = `https://example.com/${'x'.repeat(1500)}/${command.name}`;
  }
  tooBig.privacy.sync = true;
  await assert.rejects(
    () => service.saveConfig(tooBig),
    (error) => error.code === 'storage.sync_capacity'
  );
  assert.deepEqual(backing.areas.sync['v2.sync.manifest'], beforeManifest);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.config.general.pageTitle, 'First synced');
  assert.equal(Object.keys(state.config.commands.custom).length, 20);
  service.destroy();
  reload.destroy();
});

test('P1-01 incomplete latest sync generation falls back to previous retained generation', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const first = service.getConfig();
  first.general.pageTitle = 'Generation One';
  await service.saveConfig(first);
  await service.setSyncEnabled(true);
  const second = service.getConfig();
  second.general.pageTitle = 'Generation Two';
  await service.saveConfig(second);
  const manifest = backing.areas.sync['v2.sync.manifest'];
  assert.ok(manifest.previous, 'manifest should retain previous generation reference');
  const chunkKey = Object.keys(backing.areas.sync).find(
    (key) => key.startsWith(`v2.sync.${manifest.generation}.`) || key.startsWith(`v2.sync.chunk.${manifest.generation}.`)
  );
  delete backing.areas.sync[chunkKey];
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.general.pageTitle, 'Generation One');
  assert.ok(state.warnings.some((warning) => warning.code === 'storage.sync_incomplete'));
  service.destroy();
  reload.destroy();
});

test('P1-01 legacy single-document sync data migrates to chunked format', async () => {
  const backing = new FakeBacking();
  backing.areas.sync[STORAGE_KEYS.CONFIG] = makeCommandSet(40);
  backing.areas.local[STORAGE_KEYS.META] = { schemaVersion: 2, backend: 'sync' };
  const service = new StorageService({ raw: new FakeRaw(backing) });
  const state = await service.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(Object.keys(state.config.commands.custom).length, 40);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state2 = await reload.init();
  assert.equal(Object.keys(state2.config.commands.custom).length, 40);
  assert.equal(state2.status.backend, 'sync');
  service.destroy();
  reload.destroy();
});

test('P1-01 external deletion of sync data falls back safely without overwriting local data', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'local safe', updatedAt: 1 };
  });
  const sync = service.getConfig();
  sync.privacy.sync = true;
  sync.general.pageTitle = 'Synced';
  await service.saveConfig(sync);
  backing.areas.sync = {};
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.status.backend, 'local');
  assert.equal(state.config.privacy.sync, false);
  assert.equal(state.localData.notes.text, 'local safe');
  service.destroy();
  reload.destroy();
});

test('P0-03 import config write failure preserves previous local config and local data', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const previous = service.getConfig();
  previous.general.pageTitle = 'Before Import';
  await service.saveConfig(previous);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'keep local', updatedAt: 2 };
  });
  const beforeLocal = deepClone(backing.areas.local);
  const imported = service.getConfig();
  imported.general.pageTitle = 'Failed Import';
  let failOnce = true;
  raw.failSet = (area, items) => {
    if (area === 'local' && STORAGE_KEYS.CONFIG in items && failOnce) {
      failOnce = false;
      return quotaError();
    }
    return null;
  };
  await assert.rejects(
    () => service.replaceConfig(imported),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(service.getConfig().general.pageTitle, 'Before Import');
  assert.deepEqual(backing.areas.local, beforeLocal);
  assert.deepEqual(backing.areas.sync, {});
  raw.failSet = null;
  service.destroy();
});

test('P0-03 backend switch metadata failure rolls back sync config and local state', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const previous = service.getConfig();
  previous.general.pageTitle = 'Stay Local';
  await service.saveConfig(previous);
  const beforeLocal = deepClone(backing.areas.local);
  const beforeSync = deepClone(backing.areas.sync);
  let failMetaOnce = true;
  raw.failSet = (area, items) => {
    if (area === 'local' && STORAGE_KEYS.META in items && failMetaOnce) {
      failMetaOnce = false;
      return quotaError();
    }
    return null;
  };
  await assert.rejects(
    () => service.setSyncEnabled(true),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(service.getConfig().general.pageTitle, 'Stay Local');
  assert.deepEqual(backing.areas.local, beforeLocal);
  assert.deepEqual(backing.areas.sync, beforeSync);
  raw.failSet = null;
  service.destroy();
});

test('P0-03 old backend cleanup failure rolls back backend switch completely', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const previous = service.getConfig();
  previous.general.pageTitle = 'Local Prior';
  await service.saveConfig(previous);
  const beforeLocal = deepClone(backing.areas.local);
  const beforeSync = deepClone(backing.areas.sync);
  let failCleanupOnce = true;
  raw.failRemove = (area, keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    if (area === 'local' && list.includes(STORAGE_KEYS.CONFIG) && failCleanupOnce) {
      failCleanupOnce = false;
      return quotaError();
    }
    return null;
  };
  await assert.rejects(
    () => service.setSyncEnabled(true),
    (error) => error.code === 'storage.quota'
  );
  assert.equal(service.getStatus().backend, 'local');
  assert.equal(service.getConfig().general.pageTitle, 'Local Prior');
  assert.deepEqual(backing.areas.local, beforeLocal);
  assert.deepEqual(backing.areas.sync, beforeSync);
  raw.failRemove = null;
  service.destroy();
});

test('P0-03 interrupted transaction is rolled back on restart and committed journal is cleared', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const stable = service.getConfig();
  stable.general.pageTitle = 'Stable State';
  await service.saveConfig(stable);
  await service.updateLocalData((draft) => {
    draft.notes = { text: 'stable notes', updatedAt: 5 };
  });
  const snapshot = {
    local: {
      [STORAGE_KEYS.CONFIG]: deepClone(backing.areas.local[STORAGE_KEYS.CONFIG]),
      [STORAGE_KEYS.LOCAL]: deepClone(backing.areas.local[STORAGE_KEYS.LOCAL])
    },
    sync: {},
    includeSync: true
  };
  // Simulate a crash after partially writing a new configuration.
  const partial = deepClone(stable);
  partial.general.pageTitle = 'Partial Crash';
  backing.areas.local[STORAGE_KEYS.CONFIG] = partial;
  backing.areas.local[STORAGE_KEYS.TX] = {
    version: 1,
    state: 'prepared',
    operation: 'replace-config',
    id: 'crash-test',
    snapshot
  };
  const recovered = new StorageService({ raw: new FakeRaw(backing) });
  const recoveredState = await recovered.init();
  assert.equal(recoveredState.config.general.pageTitle, 'Stable State');
  assert.equal(recoveredState.localData.notes.text, 'stable notes');
  assert.equal(backing.areas.local[STORAGE_KEYS.TX], undefined);
  assert.ok(recoveredState.warnings.some((warning) => warning.code === 'storage.recovered_transaction'));
  recovered.destroy();

  // A committed journal marker is cleared without rolling back the new state.
  const committed = deepClone(stable);
  committed.general.pageTitle = 'Committed State';
  backing.areas.local[STORAGE_KEYS.CONFIG] = committed;
  backing.areas.local[STORAGE_KEYS.TX] = { version: 1, state: 'committed', operation: 'replace-config', snapshot };
  const afterCommit = new StorageService({ raw: new FakeRaw(backing) });
  const commitState = await afterCommit.init();
  assert.equal(commitState.config.general.pageTitle, 'Committed State');
  assert.equal(backing.areas.local[STORAGE_KEYS.TX], undefined);
  afterCommit.destroy();
  service.destroy();
});

test('P0-03 rollback failure is reported explicitly and recovered on restart', async () => {
  const backing = new FakeBacking();
  const raw = new FakeRaw(backing);
  const service = new StorageService({ raw });
  await service.init();
  const previous = service.getConfig();
  previous.general.pageTitle = 'Rollback Source';
  await service.saveConfig(previous);
  const imported = service.getConfig();
  imported.general.pageTitle = 'Rollback Target';
  let failConfigWrites = false;
  raw.failSet = (area, items) => {
    if (area === 'local' && STORAGE_KEYS.CONFIG in items) {
      if (!failConfigWrites) {
        failConfigWrites = true;
        return quotaError();
      }
      // Fail the snapshots restoration write as well.
      if (items[STORAGE_KEYS.CONFIG]?.general?.pageTitle === 'Rollback Source') return quotaError();
    }
    return null;
  };
  await assert.rejects(
    () => service.replaceConfig(imported),
    (error) => error.code === 'storage.rollback_failed' && error.details?.originalCode === 'storage.quota'
  );
  assert.ok(backing.areas.local[STORAGE_KEYS.TX], 'journal should remain for restart recovery');
  raw.failSet = null;
  const restarted = new StorageService({ raw: new FakeRaw(backing) });
  const state = await restarted.init();
  assert.equal(state.config.general.pageTitle, 'Rollback Source');
  assert.equal(backing.areas.local[STORAGE_KEYS.TX], undefined);
  restarted.destroy();
  service.destroy();
});

test('P0-03 import preserves sync backend and blocks new network permissions', async () => {
  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const initial = service.getConfig();
  initial.privacy.weather = false;
  initial.general.pageTitle = 'Sync Base';
  await service.saveConfig(initial);
  await service.setSyncEnabled(true);
  const imported = service.getConfig();
  imported.general.pageTitle = 'Imported Sync';
  imported.privacy.weather = true;
  imported.privacy.geocoding = true;
  imported.widgets.weather.enabled = true;
  imported.privacy.tabSearch = true;
  const result = await service.replaceConfig(imported);
  assert.equal(result.config.privacy.sync, true);
  assert.equal(result.config.privacy.weather, false);
  assert.equal(result.config.privacy.geocoding, false);
  assert.equal(result.config.widgets.weather.enabled, false);
  assert.equal(result.config.privacy.tabSearch, false);
  assert.equal(service.getStatus().backend, 'sync');
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.status.backend, 'sync');
  assert.equal(state.config.general.pageTitle, 'Imported Sync');
  assert.equal(state.config.privacy.weather, false);
  service.destroy();
  reload.destroy();
});

test('P1-01 realistic sync sizes, Unicode and large aliases round-trip within documented quotas', async () => {
  const sizes = [50, 100, 250, 500];
  for (const size of sizes) {
    const backing = new FakeBacking();
    const service = new StorageService({ raw: new FakeRaw(backing) });
    await service.init();
    const config = deepClone(DEFAULT_CONFIG);
    for (let i = 0; i < size; i += 1) {
      config.commands.custom[`cmd${i}`] = {
        name: `Command ${i}`,
        url: `https://example.com/${i}`,
        aliases: size <= 100 ? [`alias${i}a`, `alias${i}b`, `alias${i}c`] : [`a${i}`]
      };
    }
    config.general.pageTitle = `Size ${size}`;
    await service.saveConfig(config);
    await service.setSyncEnabled(true);
    const cs = await service.getStatus();
    assert.equal(cs.backend, 'sync');
    const syncKeys = Object.keys(backing.areas.sync).filter((key) => key.startsWith('v2.'));
    assert.ok(syncKeys.some((key) => key === 'v2.sync.manifest'));
    assert.ok(syncKeys.length >= 2);
    for (const key of syncKeys) {
      const bytes = Buffer.byteLength(key, 'utf8') + Buffer.byteLength(JSON.stringify(backing.areas.sync[key]), 'utf8');
      assert.ok(bytes <= 8192, `${key} exceeded per-item quota at size ${size}: ${bytes}`);
    }
    const total = syncKeys.reduce(
      (sum, key) => sum + Buffer.byteLength(key, 'utf8') + Buffer.byteLength(JSON.stringify(backing.areas.sync[key]), 'utf8'),
      0
    );
    assert.ok(total <= 102400, `total sync bytes ${total} exceeded quota at size ${size}`);
    const reload = new StorageService({ raw: new FakeRaw(backing) });
    const state = await reload.init();
    assert.equal(Object.keys(state.config.commands.custom).length, size);
    assert.equal(state.config.general.pageTitle, `Size ${size}`);
    service.destroy();
    reload.destroy();
  }

  const backing = new FakeBacking();
  const service = new StorageService({ raw: new FakeRaw(backing) });
  await service.init();
  const unicode = service.getConfig();
  unicode.general.pageTitle = 'Çalışma Alanı — 日本語 — 🚀';
  for (let i = 0; i < 25; i += 1) {
    unicode.commands.custom[`u${i}`] = {
      name: `Komut ${i} — 日本語 — 🚀`,
      url: `https://example.com/${encodeURIComponent('路径')}/${i}`,
      aliases: [`çok-uzun-alias-${i}-${'ğ'.repeat(8)}`, `别名-${i}`]
    };
  }
  await service.saveConfig(unicode);
  await service.setSyncEnabled(true);
  const reload = new StorageService({ raw: new FakeRaw(backing) });
  const state = await reload.init();
  assert.equal(state.config.general.pageTitle, unicode.general.pageTitle);
  assert.equal(state.config.commands.custom.u12.name, unicode.commands.custom.u12.name);
  assert.deepEqual(state.config.commands.custom.u12.aliases, unicode.commands.custom.u12.aliases);
  for (const [key, value] of Object.entries(backing.areas.sync)) {
    if (!key.startsWith('v2.')) continue;
    const bytes = Buffer.byteLength(key, 'utf8') + Buffer.byteLength(JSON.stringify(value), 'utf8');
    assert.ok(bytes <= 8192, `${key} bytes ${bytes}`);
  }
  service.destroy();
  reload.destroy();
});
