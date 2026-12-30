// @ts-check
import { evaluateExpression } from './calculator.js';
import { parseUnitConversion } from './units.js';
import { parseDateArithmetic, parseTimezoneConversion, parseUnix } from './datetime.js';
import { parseBaseConversion, parseColorConversion, parsePercentage, parseTextUtility } from './converters.js';

export * from './calculator.js';
export * from './units.js';
export * from './datetime.js';
export * from './converters.js';

/**
 * Resolve an offline utility input.
 * In `auto` mode only strongly recognized conversion/utility patterns match;
 * in `calc` mode (palette `=` prefix) arithmetic is also evaluated.
 *
 * @param {string} input
 * @param {{ mode?: 'auto' | 'calc', now?: Date, locale?: string }} [options]
 * @returns {{ ok: true, kind: string, value?: any, result: string, detail?: string } | { ok: false, code: string, params?: Record<string, any> } | null}
 */
export function resolveUtility(input, options = {}) {
  let text = String(input ?? '').trim();
  if (!text) return null;
  let mode = options.mode ?? 'auto';
  if (text.startsWith('=')) {
    mode = 'calc';
    text = text.slice(1).trim();
    if (!text) return null;
  }
  if (text.length > 2000) return { ok: false, code: 'utility.too_long' };

  /** @type {Array<() => any>} */
  const parsers = [
    () => parsePercentage(text),
    () => parseUnitConversion(text),
    () => parseTimezoneConversion(text, options),
    () => parseDateArithmetic(text, options),
    () => parseUnix(text, options),
    () => parseColorConversion(text),
    () => parseBaseConversion(text),
    () => parseTextUtility(text)
  ];
  for (const parser of parsers) {
    const result = parser();
    if (result) return result;
  }
  if (mode === 'calc') {
    const arithmetic = evaluateExpression(text);
    if (!arithmetic.ok) return { ok: false, code: /** @type {any} */ (arithmetic).code };
    return {
      ok: true,
      kind: 'arithmetic',
      value: arithmetic.value,
      result: arithmetic.formatted,
      detail: text
    };
  }
  return null;
}
