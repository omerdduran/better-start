// @ts-check
/**
 * Keyboard shortcut parsing and matching. Shortcuts are strings like
 * "Mod+K", "Alt+Shift+P", "Escape" or single characters. "Mod" maps to
 * Cmd/Meta on macOS and Ctrl elsewhere.
 */

const NAMED_KEYS = new Set([
  'Escape',
  'Enter',
  'Tab',
  'Backspace',
  'Delete',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Space',
  'Comma',
  'Period',
  'Slash',
  'Semicolon',
  'Quote',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'Minus',
  'Equal',
  'Backquote',
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`)
]);

const CODE_TO_CHAR = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Space: ' '
};

/**
 * Normalize a keyboard event key, using event.code for punctuation affected by
 * Shift/Alt modifiers (for example Shift+Comma reports "<" as event.key).
 * @param {{ key: string, code?: string }} event
 */
function eventKeyChar(event) {
  if (event.code && CODE_TO_CHAR[event.code]) return CODE_TO_CHAR[event.code];
  return event.key;
}

/**
 * @typedef {{ mod: boolean, ctrl: boolean, alt: boolean, shift: boolean, key: string }} ParsedShortcut
 */

/**
 * @param {string} shortcut
 * @returns {{ ok: true, value: ParsedShortcut } | { ok: false, code: string }}
 */
export function parseShortcut(shortcut) {
  if (typeof shortcut !== 'string' || !shortcut.trim()) return { ok: false, code: 'shortcut.empty' };
  const parts = shortcut
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return { ok: false, code: 'shortcut.empty' };
  const result = { mod: false, ctrl: false, alt: false, shift: false, key: '' };
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const lower = part.toLowerCase();
    const isLast = i === parts.length - 1;
    if (lower === 'mod' || lower === 'meta' || lower === 'cmd' || lower === 'command') {
      if (isLast) return { ok: false, code: 'shortcut.missing_key' };
      result.mod = true;
    } else if (lower === 'ctrl' || lower === 'control') {
      if (isLast) return { ok: false, code: 'shortcut.missing_key' };
      result.ctrl = true;
    } else if (lower === 'alt' || lower === 'option') {
      if (isLast) return { ok: false, code: 'shortcut.missing_key' };
      result.alt = true;
    } else if (lower === 'shift') {
      if (isLast) return { ok: false, code: 'shortcut.missing_key' };
      result.shift = true;
    } else {
      if (!isLast) return { ok: false, code: 'shortcut.invalid' };
      if (part.length === 1) result.key = part;
      else if (NAMED_KEYS.has(part)) result.key = part;
      else if (/^Key[A-Z]$/.test(part)) result.key = part.slice(3);
      else if (/^Digit[0-9]$/.test(part)) result.key = part.slice(5);
      else return { ok: false, code: 'shortcut.invalid_key' };
    }
  }
  if (!result.key) return { ok: false, code: 'shortcut.missing_key' };
  if (!result.mod && !result.ctrl && !result.alt && result.shift && result.key.length > 1) {
    return { ok: false, code: 'shortcut.invalid' };
  }
  return { ok: true, value: result };
}

/**
 * @param {KeyboardEvent | { key: string, code?: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean }} event
 * @param {string} shortcut
 * @param {{ isMac?: boolean }} [options]
 * @returns {boolean}
 */
export function matchesShortcut(event, shortcut, options = {}) {
  const parsed = parseShortcut(shortcut);
  if (!parsed.ok) return false;
  const isMac = options.isMac ?? (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  const wantCtrl = parsed.value.ctrl || (parsed.value.mod && !isMac);
  const wantMeta = parsed.value.mod && isMac;
  if (Boolean(event.ctrlKey) !== wantCtrl) return false;
  if (Boolean(event.metaKey) !== wantMeta) return false;
  if (Boolean(event.altKey) !== parsed.value.alt) return false;
  if (Boolean(event.shiftKey) !== parsed.value.shift) return false;
  const key = parsed.value.key;
  if (key.length === 1) {
    const eventChar = eventKeyChar({ key: event.key, code: event.code });
    if (key === ' ') return eventChar === ' ' || event.key === ' ';
    return eventChar.toLowerCase() === key.toLowerCase() || event.key.toLowerCase() === key.toLowerCase();
  }
  return event.key === key;
}

/**
 * Convert a keyboard event to a normalized shortcut string.
 * @param {KeyboardEvent} event
 * @param {{ isMac?: boolean }} [options]
 * @returns {string | null}
 */
export function eventToShortcut(event, options = {}) {
  const key = event.key;
  if (!key || key === 'Control' || key === 'Meta' || key === 'Alt' || key === 'Shift') return null;
  const isMac = options.isMac ?? (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  const parts = [];
  if (event.ctrlKey) parts.push(isMac ? 'Ctrl' : 'Mod');
  if (event.metaKey) parts.push(isMac ? 'Mod' : 'Meta');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.shiftKey && key.length === 1 && /[A-Za-z]/.test(key) === false && event.code && CODE_TO_CHAR[event.code]) {
    parts.push(CODE_TO_CHAR[event.code]);
  } else if (key.length === 1) {
    parts.push(key.toUpperCase());
  } else if (key === ' ') {
    parts.push('Space');
  } else if (key === ',') {
    parts.push('Comma');
  } else if (key === '.') {
    parts.push('Period');
  } else {
    parts.push(key);
  }
  const result = parts.join('+');
  return parseShortcut(result).ok ? result : null;
}

/**
 * @param {string} shortcut
 * @returns {boolean}
 */
export function isValidShortcut(shortcut) {
  return parseShortcut(shortcut).ok;
}
