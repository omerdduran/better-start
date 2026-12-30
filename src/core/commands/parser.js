// @ts-check
import { DEFAULT_BANGS, SEARCH_ENGINES } from '../defaults.js';
import { inspectTemplate, looksLikeUrl, resolveTemplateUrl, toNavigableUrl, validateUrl } from '../url.js';
import { searchItems } from '../fuzzy.js';

export const MODE_PREFIXES = {
  '>': 'action',
  '@': 'tab',
  '#': 'bookmark',
  '!': 'bang',
  '=': 'calculator',
  ':': 'workspace',
  '?': 'help',
  '~': 'theme'
};

/**
 * Quote-aware argument tokenizer. Supports single/double quotes and backslash
 * escapes. Unicode and spaces are preserved inside quotes.
 * @param {string} input
 * @returns {string[]}
 */
export function tokenizeArguments(input) {
  const text = String(input ?? '').trim();
  if (!text) return [];
  /** @type {string[]} */
  const tokens = [];
  let current = '';
  let quote = '';
  let hasContent = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\' && i + 1 < text.length) {
        current += text[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = '';
      } else {
        current += ch;
      }
      hasContent = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasContent = true;
    } else if (/\s/.test(ch)) {
      if (hasContent || current) {
        tokens.push(current);
        current = '';
        hasContent = false;
      }
    } else if (ch === '\\' && i + 1 < text.length) {
      current += text[i + 1];
      i += 1;
      hasContent = true;
    } else {
      current += ch;
      hasContent = true;
    }
  }
  if (quote) {
    // Treat unterminated quote as a literal remainder (still predictable).
    tokens.push(current);
  } else if (hasContent || current) {
    tokens.push(current);
  }
  return tokens;
}

/**
 * Format a search template with a single query value.
 * @param {string} template
 * @param {string} query
 */
export function formatSearchUrl(template, query) {
  return String(template ?? '').replaceAll('{}', encodeURIComponent(String(query ?? '')));
}

/**
 * @param {any} config
 * @param {string} [engineId]
 * @returns {{ id: string, name: string, template: string }}
 */
export function getSearchEngine(config, engineId) {
  const id = engineId ?? config?.search?.engine ?? 'duckduckgo';
  const custom = config?.search?.customEngines?.[id];
  if (custom && typeof custom.template === 'string') {
    return { id, name: custom.name || id, template: custom.template };
  }
  const builtin = SEARCH_ENGINES[/** @type {keyof typeof SEARCH_ENGINES} */ (id)];
  if (builtin) return { id, name: builtin.name, template: builtin.template };
  return { id: 'duckduckgo', name: 'DuckDuckGo', template: SEARCH_ENGINES.duckduckgo.template };
}

/**
 * @param {any} config
 * @param {string} query
 * @param {string} [engineId]
 */
export function buildSearchUrl(config, query, engineId) {
  const engine = getSearchEngine(config, engineId);
  const url = formatSearchUrl(engine.template, query);
  const check = validateUrl(url);
  return check.ok ? { url: check.value, engine } : { url: formatSearchUrl(SEARCH_ENGINES.duckduckgo.template, query), engine };
}

/**
 * Build direct path URL from a command base and raw path. Preserves query and
 * hash delimiters while encoding path segments.
 * @param {string} baseUrl
 * @param {string} rawPath
 */
export function buildPathUrl(baseUrl, rawPath) {
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return null;
  }
  let pathPart = String(rawPath ?? '');
  let suffix = '';
  const qIndex = pathPart.indexOf('?');
  const hIndex = pathPart.indexOf('#');
  const cutCandidates = [qIndex, hIndex].filter((n) => n >= 0);
  if (cutCandidates.length) {
    const cut = Math.min(...cutCandidates);
    suffix = pathPart.slice(cut);
    pathPart = pathPart.slice(0, cut);
  }
  const encoded = pathPart
    .split('/')
    .map((segment) => {
      if (!segment) return '';
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        // keep raw
      }
      return encodeURIComponent(decoded);
    })
    .join('/');
  return `${base.origin}/${encoded}${suffix}`;
}

/**
 * @param {any} command
 * @param {string} key
 */
function commandBase(command, key) {
  return {
    key,
    name: command.name || key,
    command,
    isBuiltin: command.isBuiltin === true,
    source: command.source
  };
}

/**
 * @param {any} command
 * @param {string} key
 * @param {string} argString
 * @param {string} rawQuery
 */
function resolveWithArgument(command, key, argString, rawQuery) {
  const base = commandBase(command, key);
  if (command.localhost || key === '0') {
    const portText = argString.trim();
    if (!portText) {
      return { ...base, type: 'localhost', url: command.url, query: rawQuery, port: '' };
    }
    if (!/^\d{1,5}$/.test(portText)) {
      return { ...base, type: 'error', code: 'command.invalid_port', params: { value: portText }, query: rawQuery };
    }
    const port = Number(portText);
    if (port < 1 || port > 65535) {
      return { ...base, type: 'error', code: 'command.invalid_port', params: { value: portText }, query: rawQuery };
    }
    let baseUrl;
    try {
      baseUrl = new URL(command.url);
    } catch {
      return { ...base, type: 'error', code: 'url.invalid', query: rawQuery };
    }
    const scheme = baseUrl.protocol === 'http:' ? 'http' : 'https';
    return { ...base, type: 'localhost', url: `${scheme}://${baseUrl.hostname}:${port}`, query: rawQuery, port: String(port) };
  }

  const searchTemplate = typeof command.searchTemplate === 'string' ? command.searchTemplate.trim() : '';
  const urlTemplate = typeof command.url === 'string' ? command.url : '';
  const searchHasPositional = /\{\d+\??\}/.test(searchTemplate);
  const urlHasPositional = /\{\d+\??\}/.test(urlTemplate);

  if (searchTemplate && searchHasPositional) {
    return resolvePositional(command, key, searchTemplate, argString, rawQuery, 'search-template');
  }
  if (urlHasPositional) {
    return resolvePositional(command, key, urlTemplate, argString, rawQuery, 'url-template');
  }
  if (searchTemplate) {
    if (!argString.trim()) {
      return {
        ...base,
        type: 'error',
        code: 'command.missing_argument',
        params: { key },
        query: rawQuery
      };
    }
    const searchValue = tokenizeArguments(argString).join(' ');
    const url = resolveTemplateUrl(command.url, searchTemplate, [searchValue]);
    const checked = validateUrl(url);
    if (!checked.ok) {
      return { ...base, type: 'error', code: 'command.invalid_template', query: rawQuery };
    }
    return {
      ...base,
      type: 'command-search',
      url: checked.value,
      query: rawQuery,
      searchTerm: searchValue
    };
  }
  if (urlHasPositional) {
    return resolvePositional(command, key, urlTemplate, argString, rawQuery, 'url-template');
  }
  // Command without a template: do not silently drop the user's text.
  return null;
}

/**
 * @param {any} command
 * @param {string} key
 * @param {string} template
 * @param {string} argString
 * @param {string} rawQuery
 * @param {'search-template'|'url-template'} mode
 */
function resolvePositional(command, key, template, argString, rawQuery, mode) {
  const base = commandBase(command, key);
  const info = inspectTemplate(template);
  const tokens = tokenizeArguments(argString);
  /** @type {number[]} */
  const missing = [];
  for (let n = 1; n <= info.max; n += 1) {
    if (tokens[n - 1] === undefined && !info.optional.includes(n)) missing.push(n);
  }
  if (missing.length) {
    return {
      ...base,
      type: 'error',
      code: 'command.missing_params',
      params: { key, missing, count: info.max },
      query: rawQuery,
      template
    };
  }
  let url;
  if (mode === 'search-template') {
    url = resolveTemplateUrl(command.url, template, tokens);
  } else {
    url = resolveTemplateUrl(template, template, tokens);
    // resolveTemplateUrl with absolute template resolves placeholders; for
    // relative values fall back to base.
    if (!validateUrl(url).ok) url = resolveTemplateUrl(command.url, template, tokens);
  }
  const checked = validateUrl(url);
  if (!checked.ok) {
    return { ...base, type: 'error', code: 'command.invalid_template', query: rawQuery };
  }
  return {
    ...base,
    type: mode === 'url-template' ? 'parameters' : 'command-search',
    url: checked.value,
    query: rawQuery,
    args: tokens
  };
}

/**
 * Resolve a query into a structured action/URL resolution.
 * Precedence:
 *  1. Palette mode prefixes (> @ # ! = : ? ~)
 *  2. URL input (http/https, localhost, domains, IPs)
 *  3. Exact command key or alias
 *  4. Launch-group pseudo-command (`start <group>`)
 *  5. Direct path navigation (`key/path`) for existing key/alias
 *  6. Command with space argument (`key search`, positional params, localhost port)
 *  7. Fallback web search
 *
 * @param {string} raw
 * @param {{ config: any, registry: any }} options
 */
export function resolveQuery(raw, options) {
  const { config, registry } = options;
  const text = String(raw ?? '');
  const trimmed = text.trim();
  if (!trimmed) return { type: 'empty', query: '' };

  const prefix = trimmed[0];
  const isColorConversionQuery = prefix === '#' && /^#[0-9a-f]{3,8}\s+to\s+(hex|rgb|rgba|hsl|hsla)\s*$/i.test(trimmed);
  if (Object.prototype.hasOwnProperty.call(MODE_PREFIXES, prefix) && !isColorConversionQuery) {
    const mode = MODE_PREFIXES[/** @type {keyof typeof MODE_PREFIXES} */ (prefix)];
    const rest = trimmed.slice(1);
    const payload = mode === 'calculator' ? rest.trim() : rest.trim();
    return { type: 'mode', mode, query: rest, payload, raw: trimmed };
  }

  if (looksLikeUrl(trimmed)) {
    const url = toNavigableUrl(trimmed);
    if (url) return { type: 'url', url, query: trimmed };
  }

  const exact = registry.get(trimmed);
  if (exact) {
    if (exact.localhost) {
      return { ...commandBase(exact, exact.key), type: 'localhost', url: exact.url, query: trimmed, port: '' };
    }
    if (/\{\d+\??\}/.test(exact.url) || /\{\d+\??\}/.test(exact.searchTemplate || '')) {
      // Exact key with required params: validate only on submission via error.
      const info = inspectTemplate(exact.url);
      if (info.max > 0 && !exact.searchTemplate) {
        return {
          ...commandBase(exact, exact.key),
          type: 'error',
          code: 'command.missing_params',
          params: { key: exact.key, missing: [1], count: info.max },
          query: trimmed,
          template: exact.url
        };
      }
    }
    return {
      ...commandBase(exact, exact.key),
      type: 'command',
      url: exact.url,
      query: trimmed
    };
  }

  // Launch groups pseudo-command `start`.
  if (!registry.get('start')) {
    if (trimmed === 'start') {
      return { type: 'launch-groups', query: '', matches: listLaunchGroups(config, ''), raw: trimmed };
    }
    if (/^start\s+/i.test(trimmed)) {
      const groupQuery = trimmed.replace(/^start\s+/i, '').trim();
      const matches = listLaunchGroups(config, groupQuery);
      const exactGroup = matches.find(
        (entry) => entry.group.name.toLowerCase() === groupQuery.toLowerCase() || entry.group.id.toLowerCase() === groupQuery.toLowerCase()
      );
      if (exactGroup) {
        return { type: 'launch-group', group: exactGroup.group, query: trimmed, raw: trimmed };
      }
      if (matches.length === 1 && matches[0].score >= 700) {
        return { type: 'launch-group', group: matches[0].group, query: trimmed, raw: trimmed };
      }
      if (matches.length === 0) {
        return { type: 'error', code: 'group.not_found', params: { name: groupQuery }, query: trimmed, raw: trimmed };
      }
      return { type: 'launch-groups', query: groupQuery, matches, raw: trimmed };
    }
  }

  // Direct path navigation: g/omerdduran/better-start
  const slash = trimmed.indexOf('/');
  if (slash > 0) {
    const keyPart = trimmed.slice(0, slash);
    const command = registry.get(keyPart);
    if (command && command.url) {
      const rawPath = trimmed.slice(slash + 1);
      const url = buildPathUrl(command.url, rawPath);
      if (!url) return { type: 'error', code: 'url.invalid', query: trimmed };
      const checked = validateUrl(url);
      if (!checked.ok) return { ...commandBase(command, keyPart), type: 'error', code: 'command.invalid_url', query: trimmed };
      return {
        ...commandBase(command, keyPart),
        type: 'path',
        url: checked.value,
        query: trimmed,
        path: rawPath
      };
    }
  }

  // Command + space argument
  const spaceIndex = trimmed.search(/\s/);
  if (spaceIndex > 0) {
    const keyPart = trimmed.slice(0, spaceIndex);
    const argString = trimmed.slice(spaceIndex + 1).trim();
    const command = registry.get(keyPart);
    if (command) {
      const resolved = resolveWithArgument(command, keyPart, argString, trimmed);
      if (resolved) return resolved;
    }
  }

  const { url, engine } = buildSearchUrl(config, trimmed);
  return { type: 'search', url, query: trimmed, engine };
}

/**
 * @param {any} config
 * @param {string} query
 */
function listLaunchGroups(config, query) {
  const groups = Array.isArray(config?.launchGroups) ? config.launchGroups : [];
  const items = groups.map((group) => ({ id: group.id, group, terms: [group.id, group.name] }));
  if (!String(query ?? '').trim()) {
    return items.map((entry) => ({ group: entry.group, score: 0 }));
  }
  return searchItems(query, items, 12).map((entry) => ({ group: entry.item.group, score: entry.score }));
}

/**
 * Resolve a user-defined bang (`!w berlin`). Accepts the part after `!`.
 * @param {any} config
 * @param {string} raw
 */
export function resolveBang(config, raw) {
  const text = String(raw ?? '').trim();
  if (!text) {
    const bangs = config?.search?.bangs ?? DEFAULT_BANGS;
    return {
      type: 'bang-list',
      bangs: Object.entries(bangs).map(([key, value]) => ({ key, ...value }))
    };
  }
  const space = text.search(/\s/);
  const key = space === -1 ? text : text.slice(0, space);
  const term = space === -1 ? '' : text.slice(space + 1).trim();
  const bangs = config?.search?.bangs ?? DEFAULT_BANGS;
  if (!Object.prototype.hasOwnProperty.call(bangs, key)) {
    return { type: 'error', code: 'bang.unknown', params: { key }, key, term };
  }
  const bang = bangs[key];
  if (!term) {
    return { type: 'bang-preview', key, bang };
  }
  const url = formatSearchUrl(bang.template, term);
  const checked = validateUrl(url);
  if (!checked.ok) return { type: 'error', code: 'bang.invalid_template', params: { key }, key, term };
  return { type: 'bang-result', key, bang, term, url: checked.value };
}

/**
 * Resolve an omnibox query to a navigable URL. Only URL-producing modes are
 * supported; palette-only modes return null.
 * @param {string} raw
 * @param {{ config: any, registry: any }} options
 * @returns {{ ok: true, url: string, resolution: any } | { ok: false, resolution: any }}
 */
export function resolveNavigation(raw, options) {
  const resolution = resolveQuery(raw, options);
  const res = /** @type {any} */ (resolution);
  switch (res.type) {
    case 'url':
    case 'command':
    case 'command-search':
    case 'path':
    case 'parameters':
    case 'localhost':
      return { ok: true, url: res.url, resolution: res };
    case 'mode':
      if (res.mode === 'bang') {
        const bang = resolveBang(options.config, res.query);
        if (bang.type === 'bang-result') return { ok: true, url: bang.url, resolution: bang };
      }
      return { ok: false, resolution: res };
    case 'error':
      return { ok: false, resolution: res };
    case 'search':
      return { ok: true, url: res.url, resolution: res };
    default:
      return { ok: false, resolution: res };
  }
}

/**
 * Contextual suggestions for a query. Returns ordered command suggestions
 * including nested children, legacy suggestions, aliases, and fuzzy matches.
 * @param {string} raw
 * @param {{ config: any, registry: any, limit?: number }} options
 */
export function getSuggestions(raw, options) {
  const { config, registry, limit = 8 } = options;
  const query = String(raw ?? '').trim();
  if (!query) return [];
  /** @type {Array<{ key: string, name: string, command: any, reason: string }>} */
  const results = [];
  const seen = new Set();
  const push = (/** @type {any} */ command, /** @type {string} */ reason) => {
    if (!command || seen.has(command.key)) return;
    const cmd = typeof command === 'string' ? registry.getExact(command) : command;
    if (!cmd) return;
    seen.add(cmd.key);
    results.push({ key: cmd.key, name: cmd.name || cmd.key, command: cmd, reason });
  };

  const exact = registry.get(query);
  if (exact) {
    for (const child of registry.childrenOf(exact.key)) push(child, 'child');
    for (const suggestion of exact.suggestions ?? []) push(suggestion, 'related');
    for (const alias of exact.aliases ?? []) {
      if (alias !== query) {
        const cmd = registry.getExact(exact.key);
        if (cmd) results.push({ key: alias, name: `${cmd.name || cmd.key} (${alias})`, command: cmd, reason: 'alias' });
      }
    }
  }

  const fuzzyLimit = config?.search?.suggestions === false ? 0 : limit;
  if (fuzzyLimit > 0 && results.length < limit) {
    for (const entry of registry.search(query, fuzzyLimit + results.length)) {
      if (results.length >= limit) break;
      if (seen.has(entry.command.key)) continue;
      push(entry.command, entry.tier || 'match');
    }
  }
  return results.slice(0, limit);
}
