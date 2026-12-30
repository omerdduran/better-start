// @ts-check
/**
 * Safe arithmetic expression parser (recursive descent). No eval, no Function.
 * Supports + - * / % ^, parentheses, unary signs, postfix percent and numbers.
 */

const MAX_LENGTH = 200;
const MAX_TOKENS = 120;
const MAX_DEPTH = 32;

/**
 * @typedef {{ type: 'number', value: number } | { type: 'op', value: string } | { type: 'paren', value: '(' | ')' }} Token
 */

/**
 * @param {string} input
 * @returns {{ ok: true, tokens: Token[] } | { ok: false, code: string, char?: string }}
 */
export function tokenize(input) {
  const text = String(input ?? '').trim();
  if (!text) return { ok: false, code: 'calc.empty' };
  if (text.length > MAX_LENGTH) return { ok: false, code: 'calc.too_long' };
  /** @type {Token[]} */
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dots = 0;
      while (j < text.length && /[0-9.]/.test(text[j])) {
        if (text[j] === '.') dots += 1;
        j += 1;
      }
      if (dots > 1) return { ok: false, code: 'calc.invalid_number' };
      // Optional exponent
      if (j < text.length && /[eE]/.test(text[j])) {
        let k = j + 1;
        if (k < text.length && /[+-]/.test(text[k])) k += 1;
        if (k < text.length && /[0-9]/.test(text[k])) {
          while (k < text.length && /[0-9]/.test(text[k])) k += 1;
          j = k;
        }
      }
      const raw = text.slice(i, j);
      const value = Number(raw);
      if (!Number.isFinite(value)) return { ok: false, code: 'calc.invalid_number' };
      tokens.push({ type: 'number', value });
      i = j;
    } else if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
    } else if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
    } else {
      return { ok: false, code: 'calc.invalid_character', char: ch };
    }
    if (tokens.length > MAX_TOKENS) return { ok: false, code: 'calc.too_complex' };
    if (tokens.length > 0) {
      const prev = tokens[tokens.length - 1];
      if (prev && prev.type === 'paren' && prev.value === '(' && ch === ')') {
        // handled by parser
      }
    }
    void i;
  }
  return { ok: true, tokens };
}

/**
 * @param {number} value
 * @returns {string}
 */
export function formatNumber(value) {
  if (!Number.isFinite(value)) return 'Error';
  if (Object.is(value, -0)) value = 0;
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const rounded = Number(value.toPrecision(12));
  if (Math.abs(rounded) >= 1e15 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-9)) {
    return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  }
  let text = rounded.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  if (text === '-0') text = '0';
  return text;
}

/**
 * Evaluate arithmetic expression.
 * @param {string} input
 * @returns {{ ok: true, value: number, formatted: string } | { ok: false, code: string }}
 */
export function evaluateExpression(input) {
  const tokenized = /** @type {any} */ (tokenize(input));
  if (!tokenized.ok) return { ok: false, code: tokenized.code };
  const tokens = tokenized.tokens;
  let pos = 0;
  let depth = 0;

  const peek = () => tokens[pos];
  /** @returns {number | null} */
  const parseExpression = () => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      const token = peek();
      if (token && token.type === 'op' && (token.value === '+' || token.value === '-')) {
        pos += 1;
        const right = parseTerm();
        if (right === null) return null;
        left = token.value === '+' ? left + right : left - right;
      } else break;
    }
    return left;
  };
  /** @returns {number | null} */
  const parseTerm = () => {
    let left = parseUnary();
    if (left === null) return null;
    while (true) {
      const token = peek();
      if (!token || token.type !== 'op') break;
      if (token.value === '*' || token.value === '/' || token.value === '%') {
        // Postfix percent is parsed at unary level; a `%` here with an operand
        // following means modulo.
        const next = tokens[pos + 1];
        const hasOperand =
          next &&
          (next.type === 'number' ||
            (next.type === 'paren' && next.value === '(') ||
            (next.type === 'op' && (next.value === '+' || next.value === '-')));
        if (token.value === '%' && !hasOperand) break;
        pos += 1;
        const right = parseUnary();
        if (right === null) return null;
        if (token.value === '*') left *= right;
        else if (token.value === '/') {
          if (right === 0) throw { code: 'calc.division_by_zero' };
          left /= right;
        } else {
          if (right === 0) throw { code: 'calc.division_by_zero' };
          left %= right;
        }
      } else break;
    }
    return left;
  };
  /** @returns {number | null} */
  const parseUnary = () => {
    const token = peek();
    if (token && token.type === 'op' && (token.value === '+' || token.value === '-')) {
      pos += 1;
      const value = parseUnary();
      if (value === null) return null;
      return token.value === '-' ? -value : value;
    }
    return parsePower();
  };
  /** @returns {number | null} */
  const parsePower = () => {
    const base = parsePostfix();
    if (base === null) return null;
    const token = peek();
    if (token && token.type === 'op' && token.value === '^') {
      pos += 1;
      const exponent = parseUnary();
      if (exponent === null) return null;
      return Math.pow(base, exponent);
    }
    return base;
  };
  /** @returns {number | null} */
  const parsePostfix = () => {
    let value = parsePrimary();
    if (value === null) return null;
    while (peek()?.type === 'op' && peek()?.value === '%') {
      const next = tokens[pos + 1];
      const nextIsOperand = next && (next.type === 'number' || (next.type === 'paren' && next.value === '('));
      if (nextIsOperand) break;
      pos += 1;
      value /= 100;
    }
    return value;
  };
  /** @returns {number | null} */
  const parsePrimary = () => {
    const token = peek();
    if (!token) return null;
    if (token.type === 'number') {
      pos += 1;
      return token.value;
    }
    if (token.type === 'paren' && token.value === '(') {
      depth += 1;
      if (depth > MAX_DEPTH) throw { code: 'calc.too_complex' };
      pos += 1;
      const value = parseExpression();
      if (value === null) return null;
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw { code: 'calc.unbalanced' };
      }
      pos += 1;
      depth -= 1;
      return value;
    }
    throw { code: 'calc.unexpected_token' };
  };

  try {
    const value = parseExpression();
    if (value === null || pos !== tokens.length) return { ok: false, code: 'calc.invalid_expression' };
    if (!Number.isFinite(value)) return { ok: false, code: 'calc.non_finite' };
    return { ok: true, value, formatted: formatNumber(value) };
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      return { ok: false, code: /** @type {any} */ (error).code };
    }
    return { ok: false, code: 'calc.invalid_expression' };
  }
}
