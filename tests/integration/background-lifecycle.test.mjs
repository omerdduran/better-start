import test from 'node:test';
import assert from 'node:assert/strict';

function makeChrome() {
  const local = {};
  const sync = {};
  const onChangedListeners = new Set();
  const omniboxChanged = new Set();
  const omniboxEntered = new Set();
  let failNextGet = false;
  let failNextInitListener = false;
  const storageArea = (area) => ({
    async get(keys) {
      if (failNextGet) {
        failNextGet = false;
        throw new Error('Simulated storage failure');
      }
      const store = area === 'sync' ? sync : local;
      if (keys === null || keys === undefined) return JSON.parse(JSON.stringify(store));
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const result = {};
      for (const key of list) if (key in store) result[key] = JSON.parse(JSON.stringify(store[key]));
      return result;
    },
    async set(items) {
      const store = area === 'sync' ? sync : local;
      const changes = {};
      for (const [key, value] of Object.entries(items)) {
        changes[key] = { oldValue: store[key], newValue: JSON.parse(JSON.stringify(value)) };
        store[key] = JSON.parse(JSON.stringify(value));
      }
      for (const listener of [...onChangedListeners]) listener(changes, area);
    },
    async remove(keys) {
      const store = area === 'sync' ? sync : local;
      for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
    }
  });
  return {
    local,
    sync,
    failNextGetOnce() {
      failNextGet = true;
    },
    failNextInitOnce() {
      failNextInitListener = true;
    },
    counts() {
      return {
        storageChanged: onChangedListeners.size,
        omniboxChanged: omniboxChanged.size,
        omniboxEntered: omniboxEntered.size
      };
    },
    async emitStorageChange(changes, area = 'local') {
      for (const listener of [...onChangedListeners]) listener(changes, area);
    },
    api: {
      runtime: { id: 'background-test' },
      storage: {
        local: storageArea('local'),
        sync: storageArea('sync'),
        onChanged: {
          addListener: (fn) => {
            if (failNextInitListener) {
              failNextInitListener = false;
              throw new Error('Simulated listener registration failure');
            }
            onChangedListeners.add(fn);
          },
          removeListener: (fn) => onChangedListeners.delete(fn)
        }
      },
      omnibox: {
        onInputChanged: { addListener: (fn) => omniboxChanged.add(fn) },
        onInputEntered: { addListener: (fn) => omniboxEntered.add(fn) }
      },
      tabs: {
        async create() {
          return { id: 1 };
        },
        async update() {},
        async query() {
          return [];
        }
      },
      search: {
        async query() {
          return undefined;
        }
      }
    }
  };
}

test('P1-05 background invalidates and destroys storage services without leaking listeners', async () => {
  const fake = makeChrome();
  globalThis.chrome = fake.api;
  const background = await import('../../src/background.js');
  assert.deepEqual(fake.counts(), { storageChanged: 1, omniboxChanged: 1, omniboxEntered: 1 });

  const first = [];
  await background.handleInputChanged('g', (items) => first.push(...items));
  assert.equal(first.length, 1);
  // Invalidation listener + one active StorageService listener.
  assert.equal(fake.counts().storageChanged, 2);
  await background.handleInputChanged('g', () => {});
  assert.equal(fake.counts().storageChanged, 2, 'cached service should be reused without extra listener');

  for (let i = 0; i < 10; i += 1) {
    await fake.emitStorageChange({ 'v2.config': { newValue: { changed: i } } }, 'local');
    assert.equal(fake.counts().storageChanged, 1, `obsolete service listener should be removed (cycle ${i})`);
    await background.handleInputChanged('g', () => {});
    assert.equal(fake.counts().storageChanged, 2, `exactly one service listener should be attached (cycle ${i})`);
  }

  // Failed initialization must not poison the cached promise.
  await fake.emitStorageChange({ 'v2.meta': { newValue: {} } }, 'local');
  fake.failNextInitOnce();
  const failedItems = [];
  await background.handleInputChanged('g', (items) => failedItems.push(...items));
  assert.equal(failedItems.length, 0);
  assert.equal(fake.counts().storageChanged, 1);
  const retryItems = [];
  await background.handleInputChanged('g', (items) => retryItems.push(...items));
  assert.equal(retryItems.length, 1);
  assert.equal(fake.counts().storageChanged, 2);

  // Omnibox general search delegates to the browser search API; direct and
  // site-specific commands still open tabs.
  const searchCalls = [];
  const tabCalls = [];
  fake.api.search.query = async (info) => {
    searchCalls.push(info);
  };
  fake.api.tabs.create = async (props) => {
    tabCalls.push(props);
    return { id: tabCalls.length };
  };
  await background.handleInputEntered('privacy search', 'currentTab');
  assert.deepEqual(searchCalls, [{ text: 'privacy search', disposition: 'CURRENT_TAB' }]);
  await background.handleInputEntered('g', 'newForegroundTab');
  await background.handleInputEntered('r linux', 'newBackgroundTab');
  assert.equal(tabCalls.length, 2);
  assert.equal(tabCalls[0].url, 'https://github.com');
  assert.equal(tabCalls[1].url, 'https://reddit.com/search/?q=linux');
  assert.equal(tabCalls[1].active, false);
});
