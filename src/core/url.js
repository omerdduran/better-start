// @ts-check
/**
 * URL helpers: scheme allow-listing, encoding and safe resolution.
 */

export const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * @param {string} value
 * @returns {boolean}
 */
export function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return ALLOWED_PROTOCOLS.has(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Validate an arbitrary URL for navigation. Only http/https are allowed.
 * @param {unknown} value
 * @param {{ maxLength?: number, allowRelative?: boolean }} [options]
 * @returns {{ ok: true, value: string } | { ok: false, code: string, max?: number }}
 */
export function validateUrl(value, options = {}) {
  const maxLength = options.maxLength ?? 2048;
  if (typeof value !== 'string') return { ok: false, code: 'url.type' };
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, code: 'url.empty' };
  if (trimmed.length > maxLength) return { ok: false, code: 'url.too_long', max: maxLength };
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return { ok: false, code: 'url.control_chars' };
  if (/^\s*(javascript|data|file|vbscript|ftp|blob|about|view-source):/i.test(trimmed)) {
    return { ok: false, code: 'url.scheme' };
  }
  if (options.allowRelative && (trimmed.startsWith('/') || trimmed.startsWith('?') || trimmed.startsWith('#'))) {
    if (/^\s*(javascript|vbscript|data):/i.test(trimmed)) return { ok: false, code: 'url.scheme' };
    return { ok: true, value: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return { ok: false, code: 'url.scheme' };
    if (!parsed.hostname) return { ok: false, code: 'url.host' };
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, code: 'url.invalid' };
  }
}

/**
 * Check if raw input looks like a URL (domain.tld, localhost:port, IPv4 or
 * explicit http/https URL). Unsupported schemes are intentionally not URLs.
 * @param {string} raw
 * @returns {boolean}
 */
export function looksLikeUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text || /\s/.test(text)) return false;
  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      return Boolean(u.hostname);
    } catch {
      return false;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    // Scheme-like prefix that is not http(s): localhost:3000 is handled below.
    if (!/^localhost:\d+(\/.*)?$/i.test(text)) return false;
  }
  if (/^localhost(:\d{1,5})?(\/.*)?$/i.test(text)) return true;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?(\/.*)?$/.test(text)) return true;
  if (/^\[[0-9a-f:]+\](:\d{1,5})?(\/.*)?$/i.test(text)) return true;
  return /^([\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[a-zA-Z]{2,}(:\d{1,5})?(\/[^\s]*)?$/u.test(text);
}

/**
 * Convert a URL-like user input into an http(s) URL string.
 * @param {string} raw
 * @returns {string | null}
 */
export function toNavigableUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  if (/^localhost(:\d{1,5})?(\/.*)?$/i.test(text)) {
    const url = new URL(`https://${text}`);
    return stripOriginSlash(url);
  }
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  const result = validateUrl(candidate);
  if (!result.ok) return null;
  try {
    return stripOriginSlash(new URL(result.value));
  } catch {
    return result.value;
  }
}

/**
 * Remove the cosmetic trailing slash from bare origin URLs.
 * @param {URL} url
 */
function stripOriginSlash(url) {
  const href = url.href;
  if (url.pathname === '/' && !url.search && !url.hash && href.endsWith('/')) return href.slice(0, -1);
  return href;
}

/**
 * Encode a path segment while preserving valid existing percent escapes.
 * @param {string} segment
 * @returns {string}
 */
export function encodePathSegment(segment) {
  if (!segment) return '';
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Keep raw segment when it is not valid percent-encoding.
  }
  return encodeURIComponent(decoded).replaceAll('%2F', '/');
}

/**
 * Encode a slash-separated path without double-encoding existing escapes.
 * @param {string} path
 * @returns {string}
 */
export function encodePath(path) {
  return String(path).split('/').map(encodePathSegment).join('/');
}

/**
 * Replace template placeholders with encoded values before URL resolution.
 * @param {string} template
 * @param {string[]} values
 * @returns {string}
 */
export function fillPlaceholders(template, values) {
  let out = template;
  // Replace single `{}` with first value.
  out = out.replaceAll('{}', encodeURIComponent(values[0] ?? ''));
  // Positional placeholders `{1}`, `{1?}`.
  out = out.replace(/\{(\d+)(\?)?\}/g, (_match, indexStr, optional) => {
    const index = Number(indexStr) - 1;
    if (index < 0 || index >= values.length || values[index] === undefined) {
      return optional ? '' : '';
    }
    return encodeURIComponent(values[index]);
  });
  return out;
}

/**
 * Count positional parameters in a template. `{}` counts as parameter 1.
 * @param {string} template
 * @returns {{ max: number, optional: number[], malformed: boolean }}
 */
export function inspectTemplate(template) {
  const text = String(template ?? '');
  const result = { max: 0, optional: /** @type {number[]} */ ([]), malformed: false };
  if (!text) return result;
  const open = (text.match(/\{/g) ?? []).length;
  const close = (text.match(/\}/g) ?? []).length;
  if (open !== close) result.malformed = true;
  if (text.includes('{}')) result.max = Math.max(result.max, 1);
  const regex = /\{([^}]*)\}/g;
  /** @type {RegExpExecArray | null} */
  let match;
  while ((match = regex.exec(text))) {
    const token = match[1];
    if (token === '') continue;
    const param = /^(\d+)(\?)?$/.exec(token);
    if (!param) {
      result.malformed = true;
      continue;
    }
    const index = Number(param[1]);
    if (!Number.isInteger(index) || index < 1 || index > 20) {
      result.malformed = true;
      continue;
    }
    result.max = Math.max(result.max, index);
    if (param[2]) result.optional.push(index);
  }
  if (/\{[^}]*$/.test(text) || /\}[^{]*\{/.test(text)) result.malformed = true;
  return result;
}

/**
 * Validate a command search/path template. Relative templates are allowed.
 * @param {string} template
 * @returns {{ ok: boolean, code?: string }}
 */
export function validateTemplate(template) {
  if (typeof template !== 'string') return { ok: false, code: 'template.type' };
  const trimmed = template.trim();
  if (!trimmed) return { ok: true };
  if (trimmed.length > 512) return { ok: false, code: 'template.too_long' };
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return { ok: false, code: 'template.control_chars' };
  if (/^\s*(javascript|data|vbscript):/i.test(trimmed)) return { ok: false, code: 'template.scheme' };
  const info = inspectTemplate(trimmed);
  if (info.malformed) return { ok: false, code: 'template.malformed' };
  // Validate resolved sample URL when relative or absolute.
  const sample = trimmed.replace(/\{(\d+)?\??\}/g, 'sample').replaceAll('{}', 'sample');
  try {
    if (/^[a-z][a-z0-9+.-]*:/i.test(sample)) {
      const u = new URL(sample);
      if (!ALLOWED_PROTOCOLS.has(u.protocol)) return { ok: false, code: 'template.scheme' };
    } else if (!/^[?#/:]/.test(sample)) {
      // Relative words like "search?q={}" resolve against base anyway, allowed.
      new URL(sample, 'https://example.invalid/');
    }
  } catch {
    return { ok: false, code: 'template.invalid_url' };
  }
  return { ok: true };
}

/**
 * Resolve a search/path template against a base URL, encoding placeholders
 * without altering existing URL delimiters.
 * @param {string} baseUrl
 * @param {string} template
 * @param {string[]} values
 * @returns {string}
 */
export function resolveTemplateUrl(baseUrl, template, values) {
  const filled = fillPlaceholders(String(template ?? ''), values);
  try {
    const base = new URL(baseUrl);
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(filled)) {
      return new URL(filled).href;
    }
    // Preserve fragments/query delimiters exactly while resolving relative.
    if (filled.startsWith('?')) return `${base.origin}${base.pathname}${filled}`;
    if (filled.startsWith('#')) return `${base.origin}${base.pathname}${base.search}${filled}`;
    return new URL(filled, base).href;
  } catch {
    return baseUrl;
  }
}

/**
 * Ensure same-tab navigation works from inside the newtab iframe.
 * @param {string} url
 * @param {Window} [win]
 */
export function navigateTop(url, win = window) {
  const target = /** @type {any} */ (win);
  try {
    if (target.top && target.top !== win) {
      target.top.location.href = url;
      return;
    }
  } catch {
    // Cross-origin parent: fall back to local navigation.
  }
  target.location.href = url;
}

/**
 * Convert hex color (#rgb/#rgba/#rrggbb/#rrggbbaa) or rgb()/rgba() to rgba tuple.
 * @param {string} color
 * @returns {{ r: number, g: number, b: number, a: number } | null}
 */
export function parseColor(color) {
  const text = String(color ?? '').trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text);
  if (hex) {
    const h = hex[1];
    if (h.length <= 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(text);
  if (rgb) {
    const r = Number(rgb[1]);
    const g = Number(rgb[2]);
    const b = Number(rgb[3]);
    let a = rgb[4] === undefined ? 1 : Number(rgb[4]);
    if (rgb[5] === '%') a /= 100;
    if ([r, g, b, a].some((n) => !Number.isFinite(n)) || r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255 || a < 0 || a > 1) {
      return null;
    }
    return { r, g, b, a };
  }
  return null;
}

/**
 * @param {string} color
 * @returns {boolean}
 */
export function isValidColor(color) {
  return parseColor(color) !== null;
}

/**
 * Validate a CSS gradient string without allowing url()/var()/expression().
 * @param {string} value
 * @returns {boolean}
 */
export function isSafeGradient(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 256) return false;
  if (!/^(linear|radial|conic)-gradient\(/i.test(text)) return false;
  if (/url\s*\(|var\s*\(|expression\s*\(|image-set|\\|;|[<>]/i.test(text)) return false;
  if (!/^[\w#%.,()\s+-]+$/.test(text)) return false;
  // Parentheses must balance.
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}
