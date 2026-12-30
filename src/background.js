// @ts-check
/**
 * Minimal event-driven background logic: omnibox keyword `bs`.
 * Reuses the same local command engine as the start page.
 * No persistent activity, no network requests, no tab metadata collection.
 */
import { browserAdapter } from './platform/browser.js';
import { StorageService } from './platform/storage.js';
import { createRegistry } from './core/commands/registry.js';
import { resolveNavigation } from './core/commands/parser.js';
import { setLanguage, t } from './locales/index.js';
import { executeGeneralSearch } from './platform/search.js';

/** @type {Promise<StorageService> | null} */
let servicePromise = null;
/** @type {StorageService | null} */
let currentService = null;
let invalidationWired = false;

function getService() {
  if (!servicePromise) {
    const service = new StorageService({ raw: browserAdapter });
    currentService = service;
    servicePromise = service
      .init()
      .then(() => service)
      .catch((error) => {
        if (currentService === service) currentService = null;
        servicePromise = null;
        service.destroy();
        throw error;
      });
  }
  return servicePromise;
}

function disposeService() {
  if (currentService) {
    currentService.destroy();
    currentService = null;
  }
  servicePromise = null;
}

/**
 * Invalidate and destroy the cached service when extension storage changes so
 * obsolete instances never retain storage listeners across worker lifecycles.
 */
function wireStorageInvalidation() {
  if (invalidationWired) return;
  const api = /** @type {any} */ (globalThis).browser?.storage ?? /** @type {any} */ (globalThis).chrome?.storage;
  if (!api?.onChanged?.addListener) return;
  invalidationWired = true;
  api.onChanged.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    if (!servicePromise) return;
    if (area === 'local' || area === 'sync') {
      const keys = Object.keys(changes ?? {});
      if (keys.some((key) => key === 'v2.config' || key === 'v2.meta' || key.startsWith('v2.'))) {
        disposeService();
      }
    }
  });
}

/**
 * Escape XML-sensitive characters for omnibox description markup.
 * @param {string} value
 */
function escapeXml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/**
 * @param {string} text
 * @param {(suggestions: Array<{ content: string, description: string }>) => void} suggest
 */
export async function handleInputChanged(text, suggest) {
  const raw = String(text ?? '').trim();
  if (!raw) {
    suggest([]);
    return;
  }
  try {
    const service = await getService();
    const config = service.getConfig();
    setLanguage(config.general.language);
    const registry = createRegistry(config);
    const resolved = resolveNavigation(raw, { config, registry });
    if (!resolved.ok) {
      const message =
        resolved.resolution?.type === 'error' ? `${t('palette.mode.error')}: ${resolved.resolution.code}` : t('palette.placeholder');
      suggest([{ content: raw, description: `Better Start — ${escapeXml(message)}` }]);
      return;
    }
    if (resolved.resolution.type === 'search') {
      suggest([
        {
          content: raw,
          description: `Better Start — ${escapeXml(t('palette.typeSearchBrowser'))}: ${escapeXml(resolved.resolution.query)}`
        }
      ]);
      return;
    }
    const label = resolved.resolution.name || resolved.resolution.key || t('palette.open');
    suggest([
      {
        content: raw,
        description: `Better Start — ${escapeXml(label)}: ${escapeXml(resolved.url)}`
      }
    ]);
  } catch {
    suggest([]);
  }
}

/**
 * @param {string} text
 * @param {string} disposition
 */
export async function handleInputEntered(text, disposition) {
  const raw = String(text ?? '').trim();
  if (!raw) return;
  const service = await getService();
  const config = service.getConfig();
  const registry = createRegistry(config);
  const resolved = resolveNavigation(raw, { config, registry });
  if (!resolved.ok) return;
  if (resolved.resolution.type === 'search') {
    /** @type {'current' | 'newTab' | 'background'} */
    const mode = disposition === 'newForegroundTab' ? 'newTab' : disposition === 'newBackgroundTab' ? 'background' : 'current';
    const result = await executeGeneralSearch({
      browser: browserAdapter,
      config,
      query: resolved.resolution.query,
      resolution: resolved.resolution,
      mode
    });
    if (!result.ok) return;
    return;
  }
  const url = resolved.url;
  try {
    if (disposition === 'newForegroundTab') {
      await browserAdapter.tabs.create({ url, active: true });
    } else if (disposition === 'newBackgroundTab') {
      await browserAdapter.tabs.create({ url, active: false });
    } else {
      const tabs = await browserAdapter.tabs.query({ active: true, currentWindow: true });
      const activeTab = Array.isArray(tabs) ? tabs[0] : null;
      if (activeTab && typeof activeTab.id === 'number') {
        await browserAdapter.tabs.update(activeTab.id, { url });
      } else {
        await browserAdapter.tabs.create({ url, active: true });
      }
    }
  } catch {
    // If updating fails, fall back to a new tab.
    try {
      await browserAdapter.tabs.create({ url, active: true });
    } catch {
      // Nothing else to do.
    }
  }
}

function registerOmnibox() {
  const api = /** @type {any} */ (globalThis).browser ?? /** @type {any} */ (globalThis).chrome;
  if (!api?.omnibox) return;
  if (typeof api.omnibox.onInputChanged?.addListener === 'function') {
    api.omnibox.onInputChanged.addListener((text, suggest) => {
      handleInputChanged(text, suggest).catch(() => suggest([]));
    });
  }
  if (typeof api.omnibox.onInputEntered?.addListener === 'function') {
    api.omnibox.onInputEntered.addListener((text, disposition) => {
      handleInputEntered(text, disposition).catch(() => {});
    });
  }
}

// Wire storage invalidation for both MV3 module workers and MV2 loader pages.
wireStorageInvalidation();

// When loaded directly as an MV3 module service worker, register listeners at
// top level. When loaded by background-loader.js (Firefox MV2 event page), the
// loader registers listeners synchronously and sets the flag.
if (!(/** @type {any} */ (globalThis).__betterStartBackgroundLoader)) {
  registerOmnibox();
}
