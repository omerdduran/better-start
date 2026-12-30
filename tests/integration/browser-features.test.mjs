import test from 'node:test';
import assert from 'node:assert/strict';
import {
  openUrl,
  hasOptionalPermission,
  requestOptionalPermission,
  removeOptionalPermission,
  searchOpenTabs,
  searchBookmarks,
  activateTab,
  openLaunchGroup
} from '../../src/platform/tabs.js';
import { validateAssetFile, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '../../src/platform/assets.js';
import { WebStorage } from '../../src/platform/browser.js';

function fakeBrowser(options = {}) {
  const calls = [];
  const permissions = new Set(options.granted ?? []);
  const browser = {
    isExtension: options.isExtension ?? true,
    _calls: calls,
    tabs: {
      async query(queryInfo) {
        calls.push(['tabs.query', queryInfo]);
        return options.tabs ?? [];
      },
      async create(props) {
        calls.push(['tabs.create', props]);
        if (options.failCreate && options.failCreate(props)) throw new Error('create failed');
        return { id: calls.length, ...props };
      },
      async update(id, props) {
        calls.push(['tabs.update', id, props]);
        return { id, ...props };
      }
    },
    windows: {
      async update(id, props) {
        calls.push(['windows.update', id, props]);
      },
      async create(props) {
        calls.push(['windows.create', props]);
        if (options.failWindowCreate) throw new Error('window failed');
        return { id: 99, tabs: [{ id: 100, ...props }] };
      }
    },
    permissions: {
      async contains(perms) {
        calls.push(['permissions.contains', perms]);
        return (perms.permissions ?? []).every((p) => permissions.has(p));
      },
      async request(perms) {
        calls.push(['permissions.request', perms]);
        if (options.denyRequest) return false;
        for (const p of perms.permissions ?? []) permissions.add(p);
        return true;
      },
      async remove(perms) {
        calls.push(['permissions.remove', perms]);
        for (const p of perms.permissions ?? []) permissions.delete(p);
        return true;
      }
    },
    bookmarks: {
      async search(query) {
        calls.push(['bookmarks.search', query]);
        return options.bookmarks ?? [];
      }
    }
  };
  return browser;
}

test('openUrl validates schemes and respects modes/degradation', async () => {
  const browser = fakeBrowser();
  const bad = await openUrl('javascript:alert(1)', { browser });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'url.scheme');
  const data = await openUrl('data:text/html,hi', { browser });
  assert.equal(data.ok, false);

  await openUrl('https://example.com', { browser, mode: 'newTab' });
  await openUrl('https://example.com', { browser, mode: 'background' });
  assert.deepEqual(
    browser._calls.filter((c) => c[0] === 'tabs.create').map((c) => c[1]),
    [
      { url: 'https://example.com', active: true },
      { url: 'https://example.com', active: false }
    ]
  );

  const failed = await openUrl('https://example.com', {
    browser: fakeBrowser({ failCreate: () => true }),
    mode: 'newTab'
  });
  assert.equal(failed.ok, false);

  const win = { open: () => null, location: { href: '' } };
  const blocked = await openUrl('https://example.com', { browser: { isExtension: false }, win, mode: 'newTab' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'open.popup_blocked');
  const current = await openUrl('https://example.com/a', { browser: { isExtension: false }, win, mode: 'current' });
  assert.equal(current.ok, true);
  assert.equal(win.location.href, 'https://example.com/a');
});

test('optional permission helpers handle grant, denial, revocation and standalone', async () => {
  const browser = fakeBrowser();
  assert.equal(await hasOptionalPermission(browser, 'tabs'), false);
  assert.equal((await requestOptionalPermission(browser, 'tabs')).granted, true);
  assert.equal(await hasOptionalPermission(browser, 'tabs'), true);
  assert.equal(await removeOptionalPermission(browser, 'tabs'), true);
  assert.equal(await hasOptionalPermission(browser, 'tabs'), false);
  const denied = await requestOptionalPermission(fakeBrowser({ denyRequest: true }), 'bookmarks');
  assert.equal(denied.granted, false);
  const unavailable = await requestOptionalPermission({ isExtension: false }, 'tabs');
  assert.equal(unavailable.granted, false);
  assert.equal(unavailable.unavailable, true);
  const unavailableExt = await requestOptionalPermission(
    {
      isExtension: true,
      permissions: {
        request: async () => {
          throw new Error('nope');
        }
      }
    },
    'tabs'
  );
  assert.equal(unavailableExt.granted, false);
  assert.ok(unavailableExt.error);
});

test('tab search is permission-gated, on-demand and filters unsafe URLs', async () => {
  const tabs = [
    { id: 1, windowId: 10, title: 'GitHub Issues', url: 'https://github.com/issues' },
    { id: 2, windowId: 10, title: 'GitHub Pulls', url: 'https://github.com/pulls' },
    { id: 3, windowId: 11, title: 'Internal', url: 'chrome://settings' },
    { id: 4, windowId: 10, title: 'Malicious', url: 'javascript:alert(1)' }
  ];
  const browser = fakeBrowser({ tabs });
  const denied = await searchOpenTabs('github', { browser });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'permission.denied');
  await requestOptionalPermission(browser, 'tabs');
  const results = await searchOpenTabs('github', { browser, limit: 5 });
  assert.equal(results.ok, true);
  assert.equal(results.items.length, 2);
  assert.equal(results.items[0].url.startsWith('https://github.com/'), true);
  assert.equal(
    results.items.some((t) => t.url.startsWith('chrome:') || t.url.startsWith('javascript:')),
    false
  );
  const activated = await activateTab(browser, results.items[0]);
  assert.equal(activated.ok, true);
  const standalone = await searchOpenTabs('x', { browser: { isExtension: false } });
  assert.equal(standalone.ok, false);
  assert.equal(standalone.code, 'tabs.unavailable');
});

test('bookmark search is read-only, permission-gated and validates URLs', async () => {
  const browser = fakeBrowser({
    bookmarks: [
      { id: 'b1', title: 'Docs', url: 'https://developer.mozilla.org/' },
      { id: 'b2', title: 'Evil', url: 'javascript:alert(1)' },
      { id: 'b3', title: 'Docs Local', url: 'https://docs.example.com/guide' }
    ]
  });
  const denied = await searchBookmarks('docs', { browser });
  assert.equal(denied.code, 'permission.denied');
  await requestOptionalPermission(browser, 'bookmarks');
  const results = await searchBookmarks('docs', { browser });
  assert.equal(results.ok, true);
  assert.equal(results.items.length, 2);
  assert.equal(
    results.items.every((item) => item.url.startsWith('https://')),
    true
  );
  assert.equal(
    browser._calls.some((c) => c[0] === 'bookmarks.search'),
    true
  );
  assert.equal(
    browser._calls.some((c) => String(c[0]).includes('bookmarks.create') || String(c[0]).includes('bookmarks.update')),
    false
  );
});

test('launch groups report partial failures, guard invalid entries and support window mode', async () => {
  const group = {
    id: 'thesis',
    name: 'Thesis',
    items: [
      { label: 'A', url: 'https://a.example' },
      { label: 'B', url: 'https://b.example' },
      { label: 'Bad', url: 'javascript:alert(1)' }
    ],
    openIn: 'tabs',
    background: false,
    pinned: false
  };
  const browser = fakeBrowser({ failCreate: (props) => props.url === 'https://b.example' });
  const partial = await openLaunchGroup(group, { browser });
  assert.equal(partial.opened, 1);
  assert.equal(partial.total, 2);
  assert.equal(partial.ok, false);
  assert.equal(partial.errors.length, 1);

  const windowBrowser = fakeBrowser();
  const windowResult = await openLaunchGroup(
    { ...group, openIn: 'window', pinned: true },
    { browser: windowBrowser, pinnedOverride: true }
  );
  assert.equal(windowResult.ok, true);
  assert.equal(windowResult.opened, 2);
  assert.equal(windowBrowser._calls[0][0], 'windows.create');
  assert.equal(
    windowBrowser._calls.filter((c) => c[0] === 'tabs.create').every((c) => c[1].windowId === 99),
    true
  );

  const fallback = await openLaunchGroup({ ...group, openIn: 'window' }, { browser: fakeBrowser({ failWindowCreate: true }) });
  assert.equal(fallback.ok, true);

  const empty = await openLaunchGroup({ ...group, items: [] }, { browser });
  assert.equal(empty.ok, false);
  assert.equal(empty.total, 0);

  const popups = [];
  const standalone = await openLaunchGroup(group, {
    browser: { isExtension: false },
    win: {
      open: (...args) => {
        popups.push(args);
        return {};
      }
    }
  });
  assert.equal(standalone.opened, 2);
  assert.equal(popups.length, 2);
  const blockedWin = await openLaunchGroup(group, { browser: { isExtension: false }, win: { open: () => null } });
  assert.equal(blockedWin.opened, 0);
});

test('asset file validation and quota-errored web storage backend', async () => {
  assert.equal(validateAssetFile({ type: 'image/png', size: 1000 }, 'image').ok, true);
  assert.equal(validateAssetFile({ type: 'image/svg+xml', size: 1000 }, 'image').ok, false);
  assert.equal(validateAssetFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }, 'image').code, 'asset.too_large');
  assert.equal(validateAssetFile({ type: 'video/mp4', size: 1000 }, 'video').ok, true);
  assert.equal(validateAssetFile({ type: 'video/mp4', size: MAX_VIDEO_BYTES + 1 }, 'video').code, 'asset.too_large');
  assert.equal(validateAssetFile({ type: 'image/png', size: 0 }, 'image').ok, false);

  const memory = new Map();
  const storageObj = {
    get length() {
      return memory.size;
    },
    key: (i) => [...memory.keys()][i] ?? null,
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k)
  };
  const web = new WebStorage({ storage: storageObj, prefix: 'test:' });
  let changed = [];
  web.onChanged((changes, area) => changed.push({ changes, area }));
  await web.set('local', { a: 1, b: { c: 2 } });
  assert.deepEqual(await web.get('local', null), { a: 1, b: { c: 2 } });
  assert.deepEqual(await web.get('local', { a: 5, missing: 'x' }), { a: 1, missing: 'x' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(changed.length, 1);
  assert.equal(changed[0].changes.a.newValue, 1);
  await web.remove('local', ['a']);
  assert.deepEqual(await web.get('local', 'a'), {});
  await web.set('sync', { s: 'yes' });
  assert.deepEqual(await web.get('sync', null), { s: 'yes' });
  await web.clear('local');
  assert.deepEqual(await web.get('local', null), {});
  const backingStore = storageObj;
  backingStore.setItem = () => {
    const error = new Error('quota');
    error.name = 'QuotaExceededError';
    throw error;
  };
  await assert.rejects(
    () => web.set('local', { big: 'x' }),
    (error) => error.code === 'storage.quota'
  );
});
