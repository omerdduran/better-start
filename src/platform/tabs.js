// @ts-check
import { searchItems } from '../core/fuzzy.js';
import { validateUrl } from '../core/url.js';

export const PERMISSIONS = {
  tabSearch: 'tabs',
  bookmarkSearch: 'bookmarks'
};

/**
 * Open a URL in the requested mode.
 * @param {string} url
 * @param {{ mode?: 'current' | 'newTab' | 'background', browser?: any, win?: Window }} [options]
 * @returns {Promise<{ ok: boolean, code?: string, degraded?: boolean, tab?: any }>}
 */
export async function openUrl(url, options = {}) {
  const mode = options.mode ?? 'current';
  const check = /** @type {any} */ (validateUrl(url));
  if (!check.ok) return { ok: false, code: check.code };
  const safeUrl = check.value;
  const browser = options.browser;
  const win = options.win ?? (typeof window !== 'undefined' ? window : undefined);
  const isExtension = Boolean(browser?.isExtension);
  if (isExtension) {
    try {
      if (mode === 'newTab') {
        const tab = await browser.tabs.create({ url: safeUrl, active: true });
        return { ok: true, tab };
      }
      if (mode === 'background') {
        const tab = await browser.tabs.create({ url: safeUrl, active: false });
        return { ok: true, tab };
      }
      // Current tab navigation
      if (win && win.top && win.top !== win) {
        try {
          /** @type {any} */ (win.top).location.href = safeUrl;
          return { ok: true };
        } catch {
          // fall through
        }
      }
      if (win) {
        win.location.href = safeUrl;
        return { ok: true };
      }
      const tab = await browser.tabs.create({ url: safeUrl, active: true });
      return { ok: true, tab };
    } catch (error) {
      return { ok: false, code: 'open.failed', ...{ error } };
    }
  }
  // Standalone browser
  if (!win) return { ok: false, code: 'open.unavailable' };
  try {
    if (mode === 'current') {
      win.location.href = safeUrl;
      return { ok: true };
    }
    if (!openStandalonePopup(win, safeUrl)) return { ok: false, code: 'open.popup_blocked' };
    // Background tabs cannot be created from a regular web page.
    return { ok: true, degraded: mode === 'background' };
  } catch {
    return { ok: false, code: 'open.failed' };
  }
}

/**
 * Open a standalone popup without leaking `window.opener`. Opening a blank
 * window first allows popup-blocker detection while still severing opener.
 * @param {Window} win
 * @param {string} url
 * @param {string} [features]
 */
function openStandalonePopup(win, url, features = '') {
  let popup;
  try {
    popup = win.open('', '_blank', features);
  } catch {
    return false;
  }
  if (!popup) return false;
  try {
    popup.opener = null;
  } catch {
    // opener may be read-only in some contexts
  }
  try {
    popup.location.href = url;
  } catch {
    try {
      popup.location = url;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * @param {any} browser
 * @param {'tabs' | 'bookmarks'} permission
 */
export async function hasOptionalPermission(browser, permission) {
  if (!browser?.isExtension) return false;
  return browser.permissions.contains({ permissions: [permission] });
}

/**
 * Request an optional permission. Must be called from a user gesture.
 * @param {any} browser
 * @param {'tabs' | 'bookmarks'} permission
 */
export async function requestOptionalPermission(browser, permission) {
  if (!browser?.isExtension) {
    return { granted: false, unavailable: true, error: 'permissions.unavailable' };
  }
  try {
    const granted = Boolean(await browser.permissions.request({ permissions: [permission] }));
    return { granted, unavailable: false };
  } catch (error) {
    return { granted: false, unavailable: false, error: String(error?.message ?? error) };
  }
}

/**
 * @param {any} browser
 * @param {'tabs' | 'bookmarks'} permission
 */
export async function removeOptionalPermission(browser, permission) {
  if (!browser?.isExtension) return true;
  try {
    await browser.permissions.remove({ permissions: [permission] });
    return true;
  } catch {
    return false;
  }
}

/**
 * Search currently open tabs on demand. No metadata is persisted.
 * @param {string} query
 * @param {{ browser: any, limit?: number }} options
 */
export async function searchOpenTabs(query, options) {
  const { browser, limit = 20 } = options;
  if (!browser?.isExtension) return { ok: false, code: 'tabs.unavailable', items: [] };
  const allowed = await hasOptionalPermission(browser, 'tabs');
  if (!allowed) return { ok: false, code: 'permission.denied', items: [] };
  try {
    const tabs = await browser.tabs.query({});
    const list = (Array.isArray(tabs) ? tabs : [])
      .filter((tab) => tab && typeof tab.id === 'number' && typeof tab.url === 'string' && /^https?:\/\//i.test(tab.url))
      .map((tab) => ({
        id: String(tab.id),
        tabId: tab.id,
        windowId: tab.windowId,
        title: String(tab.title || tab.url),
        url: tab.url
      }));
    const ranked = searchItems(
      query,
      list.map((tab) => ({ id: tab.id, terms: [tab.title, tab.url] })),
      limit
    );
    const byId = new Map(list.map((tab) => [tab.id, tab]));
    return { ok: true, items: ranked.map((entry) => byId.get(entry.item.id)).filter(Boolean) };
  } catch {
    return { ok: false, code: 'tabs.error', items: [] };
  }
}

/**
 * Activate an open tab by id.
 * @param {any} browser
 * @param {{ tabId: number, windowId?: number }} tab
 */
export async function activateTab(browser, tab) {
  if (!browser?.isExtension) return { ok: false, code: 'tabs.unavailable' };
  try {
    await browser.tabs.update(tab.tabId, { active: true });
    if (typeof tab.windowId === 'number') {
      await browser.windows?.update?.(tab.windowId, { focused: true });
    }
    return { ok: true };
  } catch {
    return { ok: false, code: 'tabs.error' };
  }
}

/**
 * Read-only bookmark search. No bookmark modification or persistence.
 * @param {string} query
 * @param {{ browser: any, limit?: number }} options
 */
export async function searchBookmarks(query, options) {
  const { browser, limit = 20 } = options;
  if (!browser?.isExtension) return { ok: false, code: 'bookmarks.unavailable', items: [] };
  const allowed = await hasOptionalPermission(browser, 'bookmarks');
  if (!allowed) return { ok: false, code: 'permission.denied', items: [] };
  try {
    const results = await browser.bookmarks.search(String(query ?? ''));
    const list = (Array.isArray(results) ? results : [])
      .filter((node) => node && typeof node.url === 'string' && /^https?:\/\//i.test(node.url) && validateUrl(node.url).ok)
      .map((node) => ({
        id: String(node.id ?? node.url),
        title: String(node.title || node.url),
        url: node.url
      }));
    const ranked = searchItems(
      query,
      list.map((b) => ({ id: b.id, terms: [b.title, b.url] })),
      limit
    );
    const byId = new Map(list.map((b) => [b.id, b]));
    return { ok: true, items: ranked.map((entry) => byId.get(entry.item.id)).filter(Boolean) };
  } catch {
    return { ok: false, code: 'bookmarks.error', items: [] };
  }
}

/**
 * Open a launch group with explicit tab-count guard (enforced by caller UI)
 * and partial-failure reporting.
 * @param {any} group
 * @param {{ browser: any, win?: Window, backgroundOverride?: boolean, pinnedOverride?: boolean }} options
 */
export async function openLaunchGroup(group, options) {
  const { browser, win } = options;
  const items = Array.isArray(group?.items) ? group.items.filter((/** @type {any} */ item) => validateUrl(item.url).ok) : [];
  const total = items.length;
  let opened = 0;
  /** @type {string[]} */
  const errors = [];
  if (!total) return { ok: false, opened: 0, total: 0, errors: ['empty'] };

  if (!browser?.isExtension) {
    if (!win) return { ok: false, opened: 0, total, errors: ['unavailable'] };
    const background = options.backgroundOverride ?? group.background === true;
    void background;
    for (const item of items) {
      try {
        const openedOk = openStandalonePopup(win, item.url);
        if (openedOk) opened += 1;
        else errors.push('popup_blocked');
      } catch {
        errors.push('open_failed');
      }
    }
    return { ok: opened === total, opened, total, errors, degraded: true };
  }

  const background = options.backgroundOverride ?? group.background === true;
  const pinned = options.pinnedOverride ?? group.pinned === true;
  if (group.openIn === 'window') {
    try {
      const first = items[0];
      let created = await browser.windows.create({ url: first.url, focused: true });
      opened += 1;
      const windowId = created?.id;
      if (windowId !== undefined && pinned) {
        try {
          const firstTab = Array.isArray(created.tabs) ? created.tabs[0] : null;
          if (firstTab?.id !== undefined) {
            await browser.tabs.update(firstTab.id, { pinned: true });
          }
        } catch {
          // Pin failure is non-fatal for opening the group.
        }
      }
      for (const item of items.slice(1)) {
        try {
          await browser.tabs.create({
            url: item.url,
            windowId,
            active: !background,
            pinned
          });
          opened += 1;
        } catch {
          errors.push('open_failed');
        }
      }
      return { ok: opened === total, opened, total, errors };
    } catch {
      // Fall through to current-window tab creation as a graceful fallback.
    }
  }
  for (const item of items) {
    try {
      await browser.tabs.create({ url: item.url, active: !background, pinned });
      opened += 1;
    } catch {
      errors.push('open_failed');
    }
  }
  return { ok: opened === total, opened, total, errors };
}
