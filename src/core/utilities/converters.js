// @ts-check
import { formatNumber } from './calculator.js';
import { parseColor } from '../url.js';

/**
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/**
 * @param {number} h
 * @param {number} s
 * @param {number} l
 */
function hslToRgb(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255)
  };
}

/**
 * @param {string} input
 * @returns {{ r: number, g: number, b: number, a: number } | null}
 */
export function parseCssColor(input) {
  const text = String(input ?? '').trim();
  const parsed = parseColor(text);
  if (parsed) return parsed;
  const hsl = /^hsla?\(\s*(-?[\d.]+)\s*(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(text);
  if (hsl) {
    const h = Number(hsl[1]);
    const s = Number(hsl[2]);
    const l = Number(hsl[3]);
    let a = hsl[4] === undefined ? 1 : Number(hsl[4]);
    if (hsl[5] === '%') a /= 100;
    if (![h, s, l, a].every(Number.isFinite) || s < 0 || s > 100 || l < 0 || l > 100 || a < 0 || a > 1) return null;
    const { r, g, b } = hslToRgb(h, s, l);
    return { r, g, b, a };
  }
  return null;
}

/**
 * @param {{ r: number, g: number, b: number, a: number }} color
 */
function toHex(color) {
  const hex = (/** @type {number} */ n) => Math.round(n).toString(16).padStart(2, '0');
  const base = `${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
  return color.a < 1 ? `#${base}${hex(color.a * 255)}` : `#${base}`;
}

/**
 * @param {{ r: number, g: number, b: number, a: number }} color
 * @param {'rgb'|'rgba'} format
 */
function toRgb(color, format) {
  if (format === 'rgba' || color.a < 1) {
    return `rgba(${color.r}, ${color.g}, ${color.b}, ${formatNumber(Number(color.a.toFixed(3)))})`;
  }
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

/**
 * @param {{ r: number, g: number, b: number, a: number }} color
 * @param {'hsl'|'hsla'} format
 */
function toHsl(color, format) {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  if (format === 'hsla' || color.a < 1) {
    return `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${formatNumber(Number(color.a.toFixed(3)))})`;
  }
  return `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
}

/**
 * Convert color format: "#ff0000 to rgb", "rgb(255,0,0) to hex".
 * @param {string} input
 */
export function parseColorConversion(input) {
  const match = /^\s*(.+?)\s+to\s+(hex|rgb|rgba|hsl|hsla)\s*$/i.exec(String(input ?? ''));
  if (!match) return null;
  const rawColor = match[1].trim();
  if (!/#[0-9a-f]{3,8}|rgba?\(|hsla?\(/i.test(rawColor)) return null;
  const color = parseCssColor(rawColor);
  if (!color) return { ok: false, code: 'color.invalid' };
  const format = match[2].toLowerCase();
  let result;
  if (format === 'hex') result = toHex(color);
  else if (format === 'rgb' || format === 'rgba') result = toRgb(color, /** @type {any} */ (format));
  else result = toHsl(color, /** @type {any} */ (format));
  return { ok: true, kind: 'color', value: result, result, detail: rawColor };
}

/**
 * Convert number bases: "255 to hex", "0xff to decimal", "1010 to binary".
 * @param {string} input
 */
export function parseBaseConversion(input) {
  const match = /^\s*([0-9a-fA-Fxob_]+)\s+to\s+(hex|hexadecimal|bin|binary|oct|octal|dec|decimal)\s*$/i.exec(String(input ?? ''));
  if (!match) return null;
  const raw = match[1].replace(/_/g, '');
  const targetRaw = match[2].toLowerCase();
  const target = targetRaw.startsWith('hex') ? 16 : targetRaw.startsWith('bin') ? 2 : targetRaw.startsWith('oct') ? 8 : 10;
  let value;
  let sourceBase;
  if (/^0x[0-9a-f]+$/i.test(raw)) {
    value = parseInt(raw.slice(2), 16);
    sourceBase = 16;
  } else if (/^0b[01]+$/i.test(raw)) {
    value = parseInt(raw.slice(2), 2);
    sourceBase = 2;
  } else if (/^0o[0-7]+$/i.test(raw)) {
    value = parseInt(raw.slice(2), 8);
    sourceBase = 8;
  } else if (/^[0-9]+$/.test(raw)) {
    value = parseInt(raw, 10);
    sourceBase = 10;
  } else if (/^[0-9a-f]+$/i.test(raw)) {
    value = parseInt(raw, 16);
    sourceBase = 16;
  } else {
    return { ok: false, code: 'base.invalid' };
  }
  if (!Number.isSafeInteger(value) || value < 0) return { ok: false, code: 'base.range' };
  let result;
  if (target === 16) result = `0x${value.toString(16).toUpperCase()}`;
  else if (target === 2) result = `0b${value.toString(2)}`;
  else if (target === 8) result = `0o${value.toString(8)}`;
  else result = String(value);
  const baseNames = { 2: 'binary', 8: 'octal', 10: 'decimal', 16: 'hexadecimal' };
  return {
    ok: true,
    kind: 'base',
    value: result,
    result,
    detail: `${raw} (${baseNames[/** @type {keyof typeof baseNames} */ (sourceBase)]}) → ${baseNames[/** @type {keyof typeof baseNames} */ (target)]}`
  };
}

/**
 * @param {string} text
 */
export function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * @param {string} text
 */
export function decodeBase64(text) {
  const cleaned = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) {
    return { ok: false, code: 'encoding.invalid_base64' };
  }
  try {
    const binary = atob(cleaned.padEnd(Math.ceil(cleaned.length / 4) * 4, '='));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { ok: true, value: decoded };
  } catch {
    return { ok: false, code: 'encoding.invalid_base64' };
  }
}

/**
 * @param {string} input
 */
export function parseTextUtility(input) {
  const text = String(input ?? '').trim();

  const base64 = /^base64\s+(encode|decode)\s+([\s\S]+)$/i.exec(text);
  if (base64) {
    if (base64[1].toLowerCase() === 'encode') {
      const result = encodeBase64(base64[2]);
      return { ok: true, kind: 'base64', value: result, result, detail: `base64 encode (${base64[2].length} chars)` };
    }
    const decoded = decodeBase64(base64[2]);
    if (!decoded.ok) return decoded;
    return { ok: true, kind: 'base64', value: decoded.value, result: decoded.value, detail: 'base64 decode' };
  }

  const urlOp = /^url\s+(encode|decode)\s+([\s\S]+)$/i.exec(text);
  if (urlOp) {
    try {
      const value = urlOp[1].toLowerCase() === 'encode' ? encodeURIComponent(urlOp[2]) : decodeURIComponent(urlOp[2]);
      return { ok: true, kind: 'url', value, result: value, detail: `URL ${urlOp[1].toLowerCase()}` };
    } catch {
      return { ok: false, code: 'encoding.invalid_url_encoding' };
    }
  }

  const jsonOp = /^json\s+(format|minify)\s+([\s\S]+)$/i.exec(text);
  if (jsonOp) {
    const body = jsonOp[2];
    if (body.length > 20000) return { ok: false, code: 'json.too_large' };
    try {
      const parsed = JSON.parse(body);
      const minify = jsonOp[1].toLowerCase() === 'minify';
      const result = minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2);
      return { ok: true, kind: 'json', value: result, result, detail: minify ? 'JSON minified' : 'JSON formatted' };
    } catch {
      return { ok: false, code: 'json.invalid' };
    }
  }

  if (/^(?:uuid|guid)(?:\s+(?:generate|v4|new))?$/i.test(text)) {
    const value =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });
    return { ok: true, kind: 'uuid', value, result: value, detail: 'UUID v4' };
  }

  const aspect =
    /^aspect\s+(?:ratio\s+)?(\d+)\s*[x×:]\s*(\d+)$/i.exec(text) ||
    /^(\d+)\s*[x×]\s*(\d+)\s+(?:to\s+)?(?:aspect\s+)?ratio$/i.exec(text) ||
    /^(\d+)\s*[x×]\s*(\d+)$/i.exec(text);
  if (aspect) {
    const w = Number(aspect[1]);
    const h = Number(aspect[2]);
    if (!w || !h || w > 100000 || h > 100000) return { ok: false, code: 'aspect.invalid' };
    const gcd = (/** @type {number} */ a, /** @type {number} */ b) => (b ? gcd(b, a % b) : a);
    const g = gcd(w, h);
    const ratio = `${w / g}:${h / g}`;
    return {
      ok: true,
      kind: 'aspect',
      value: ratio,
      result: ratio,
      detail: `${w}×${h} (${formatNumber(Number((w / h).toFixed(4)))})`
    };
  }

  return null;
}

/**
 * @param {string} input
 */
export function parsePercentage(input) {
  const match = /^\s*(?:what\s+is\s+)?(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)\s*$/i.exec(String(input ?? ''));
  if (!match) return null;
  const percent = Number(match[1]);
  const base = Number(match[2]);
  const value = (percent / 100) * base;
  return {
    ok: true,
    kind: 'percentage',
    value,
    result: formatNumber(value),
    detail: `${formatNumber(percent)}% of ${formatNumber(base)}`
  };
}
