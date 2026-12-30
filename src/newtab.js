// @ts-check
/**
 * New Tab focus handler.
 *
 * Browsers intentionally focus the address bar on a new tab page. The
 * supported workaround creates the target page in a new active tab in the same
 * window and removes only the original blank tab after verifying that it is
 * still the same unpinned tab and that the user has not navigated it away.
 *
 * Safety rules:
 * - Any uncertainty falls back to rendering in place inside an iframe.
 * - Never remove a tab after user navigation, tab switch, window switch, pin,
 *   move, or failed verification.
 * - Never remove a tab that is not the exact original tab id.
 * - Preserve tab ordering by creating next to the original tab.
 * - Preserve Firefox Multi-Account Containers by using the iframe fallback.
 * - Background tabs, restored inactive tabs and pinned tabs never trigger
 *   active tab creation.
 * - No history API manipulation is used.
 */
import { browserAdapter } from './platform/browser.js';
import { StorageService } from './platform/storage.js';

const browser = browserAdapter;
let fallbackLoaded = false;
let navigationStarted = false;
let handoffStarted = false;
let hiddenBeforeHandoff = false;

window.addEventListener('beforeunload', () => {
  navigationStarted = true;
});
window.addEventListener('pagehide', () => {
  navigationStarted = true;
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && !handoffStarted) hiddenBeforeHandoff = true;
});

/**
 * @param {{ focus?: boolean }} [options]
 */
function loadInIframe(options = {}) {
  if (fallbackLoaded) return;
  if (navigationStarted) return;
  fallbackLoaded = true;
  handoffStarted = false;
  const target = browser.runtime.getURL('index.html');
  const iframe = document.createElement('iframe');
  iframe.src = target;
  iframe.title = 'Better Start';
  iframe.setAttribute('allowfullscreen', 'true');
  document.body.replaceChildren(iframe);
  iframe.addEventListener('load', () => {
    if (options.focus === false) return;
    try {
      iframe.contentWindow?.focus();
    } catch {
      // Focus may be restricted across origins; ignore.
    }
  });
}

async function readFocusPreference() {
  const service = new StorageService({ raw: browser });
  try {
    const state = await service.init();
    return state.config.general.focusPage !== false;
  } catch {
    return true;
  } finally {
    service.destroy();
  }
}

/**
 * @param {any} tab
 */
function isContainerTab(tab) {
  return Boolean(tab?.cookieStoreId && tab.cookieStoreId !== 'firefox-default');
}

/**
 * @param {any} tab
 * @param {any} created
 */
async function originalTabIsSafeToRemove(tab, created) {
  if (navigationStarted || hiddenBeforeHandoff) return false;
  if (!tab || typeof tab.id !== 'number') return false;
  let current = null;
  try {
    current = await browser.tabs.get(tab.id);
  } catch {
    return false;
  }
  if (!current || current.id !== tab.id) return false;
  if (current.pinned) return false;
  if (typeof tab.windowId === 'number' && current.windowId !== tab.windowId) return false;
  if (typeof tab.index === 'number' && typeof current.index === 'number' && current.index !== tab.index) return false;
  const initialUrl = typeof tab.url === 'string' ? tab.url : '';
  if (initialUrl && typeof current.url === 'string' && current.url && current.url !== initialUrl) {
    // Some browsers expose chrome://newtab or about:newtab for overridden tabs;
    // accept only pages that still belong to a Better Start new tab.
    const stillOwnNewTab =
      /(^|\/)newtab\.html(?:[?#].*)?$/i.test(current.url) || current.url === 'chrome://newtab/' || current.url === 'about:newtab';
    if (!stillOwnNewTab && current.url !== initialUrl) return false;
  }
  if (created && typeof created.id === 'number') {
    let createdNow = null;
    try {
      createdNow = await browser.tabs.get(created.id);
    } catch {
      return false;
    }
    if (!createdNow || createdNow.id !== created.id) return false;
    if (typeof created.windowId === 'number' && createdNow.windowId !== created.windowId) return false;
    if (createdNow.active === false) return false;
  }
  return !navigationStarted;
}

async function boot() {
  const focusPage = await readFocusPreference();
  if (navigationStarted) return;
  if (!focusPage) {
    loadInIframe();
    return;
  }

  let tab = null;
  try {
    tab = await browser.tabs.getCurrent();
  } catch {
    tab = null;
  }
  if (!tab || typeof tab.id !== 'number') {
    loadInIframe();
    return;
  }

  // Background/preloaded/restored inactive tabs must never create or steal
  // active tabs; render in place instead.
  if (tab.active === false || hiddenBeforeHandoff || document.visibilityState === 'hidden') {
    loadInIframe({ focus: false });
    return;
  }
  if (tab.pinned) {
    loadInIframe();
    return;
  }
  // Firefox Multi-Account Containers: cookieStoreId may be unavailable without
  // the broad cookies permission. Only hand off when Firefox explicitly proves
  // this is the default container; otherwise preserve container context via iframe.
  if (browser.platform === 'firefox') {
    if (tab.cookieStoreId !== 'firefox-default') {
      loadInIframe();
      return;
    }
  } else if (isContainerTab(tab)) {
    loadInIframe();
    return;
  }

  // If the user already switched to another window while async initialization
  // was running, do not create or remove tabs in the original window.
  if (typeof tab.windowId === 'number' && typeof browser.windows?.getLastFocused === 'function') {
    const focused = await browser.windows.getLastFocused().catch(() => null);
    if (focused && typeof focused.id === 'number' && focused.id !== tab.windowId) {
      loadInIframe({ focus: false });
      return;
    }
  }
  if (navigationStarted || hiddenBeforeHandoff) {
    loadInIframe({ focus: false });
    return;
  }

  const targetUrl = browser.runtime.getURL('index.html');
  const createProps = { url: targetUrl, active: true };
  if (typeof tab.windowId === 'number') createProps.windowId = tab.windowId;
  if (typeof tab.index === 'number') createProps.index = tab.index + 1;
  handoffStarted = true;
  let created = null;
  try {
    created = await browser.tabs.create(createProps);
  } catch {
    handoffStarted = false;
    loadInIframe();
    return;
  }
  if (!created || typeof created.id !== 'number' || created.id === tab.id) {
    handoffStarted = false;
    loadInIframe();
    return;
  }

  // Let queued navigation/lifecycle events run before verifying the original.
  await Promise.resolve();

  if (typeof tab.windowId === 'number' && typeof browser.windows?.getLastFocused === 'function') {
    const focused = await browser.windows.getLastFocused().catch(() => null);
    if (focused && typeof focused.id === 'number' && focused.id !== tab.windowId) {
      try {
        await browser.tabs.remove(created.id);
      } catch {
        // Leave the created tab if rollback fails; do not touch other tabs.
      }
      handoffStarted = false;
      loadInIframe({ focus: false });
      return;
    }
  }

  const safe = await originalTabIsSafeToRemove(tab, created);
  if (!safe) {
    // User navigated, switched away, moved/pinned the tab, or the created tab
    // changed state. Roll back only the tab we created and fall back in place.
    try {
      await browser.tabs.remove(created.id);
    } catch {
      // If rollback fails, the new tab remains functional and original stays.
    }
    handoffStarted = false;
    loadInIframe();
    return;
  }

  try {
    await browser.tabs.remove(tab.id);
    handoffStarted = false;
  } catch {
    // Removal failed: roll back the new tab and use the in-place iframe.
    try {
      await browser.tabs.remove(created.id);
    } catch {
      // If rollback fails, the new tab remains active and functional.
      handoffStarted = false;
      return;
    }
    handoffStarted = false;
    loadInIframe();
  }
}

boot().catch(() => {
  handoffStarted = false;
  try {
    loadInIframe();
  } catch {
    // Nothing else we can safely do.
  }
});
