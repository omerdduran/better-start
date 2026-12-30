// @ts-check
import { buildSearchUrl } from '../core/commands/parser.js';
import { openUrl } from './tabs.js';

/**
 * Browser extension builds must use the browser's configured default search
 * provider for general web search. Standalone builds keep configurable engines.
 * @param {any} browser
 */
export function usesBrowserDefaultSearch(browser) {
  return Boolean(browser?.isExtension);
}

/**
 * @param {'current' | 'newTab' | 'background'} mode
 * @returns {'CURRENT_TAB' | 'NEW_TAB'}
 */
export function searchDispositionForMode(mode) {
  return mode === 'current' ? 'CURRENT_TAB' : 'NEW_TAB';
}

/**
 * Central platform-specific general web search execution.
 * - Chrome/Firefox extension: `chrome.search.query` / `browser.search.query`
 *   using the browser's configured default provider (requires `search` permission).
 * - Standalone: validated configured engine URL opened by the page.
 * Site-specific commands, bangs, nested commands, paths, URLs and launch groups
 * are resolved by the command parser and do not pass through this function.
 *
 * @param {{
 *   browser: any,
 *   config: any,
 *   query: string,
 *   resolution?: any,
 *   mode?: 'current' | 'newTab' | 'background',
 *   win?: Window
 * }} options
 */
export async function executeGeneralSearch(options) {
  const { browser, config, resolution } = options;
  const query = String(options.query ?? resolution?.query ?? '').trim();
  if (!query) return { ok: false, code: 'search.empty' };
  const mode = options.mode ?? 'current';
  if (usesBrowserDefaultSearch(browser)) {
    const disposition = searchDispositionForMode(mode);
    try {
      await browser.search.query({ text: query, disposition });
      return { ok: true, via: 'browser-search', disposition, degraded: mode === 'background' };
    } catch (error) {
      return { ok: false, code: 'search.failed', error };
    }
  }
  let url = resolution?.type === 'search' ? resolution.url : null;
  if (!url) {
    const built = buildSearchUrl(config, query, resolution?.engine?.id);
    url = built.url;
  }
  const result = await openUrl(url, { mode, browser, win: options.win });
  return result.ok ? { ...result, via: 'configured-engine' } : result;
}
