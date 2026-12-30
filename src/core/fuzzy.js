// @ts-check
import { normalizeText } from './utils.js';

/**
 * Lightweight deterministic fuzzy matching.
 * Exact/prefix/word-boundary tiers dominate; subsequence matching fills in.
 */

/**
 * Score a generic fuzzy candidate (0..100), or null when no match.
 * @param {string} query
 * @param {string} candidate
 * @returns {{ score: number, positions: number[] } | null}
 */
export function fuzzyMatch(query, candidate) {
  const q = normalizeText(query);
  const text = normalizeText(candidate);
  if (!q) return { score: 0, positions: [] };
  if (!text) return null;
  if (text === q) return { score: 100, positions: Array.from({ length: text.length }, (_, i) => i) };
  const exactIndex = text.indexOf(q);
  if (exactIndex === 0) {
    return { score: 94 - Math.min(10, text.length - q.length), positions: range(exactIndex, q.length) };
  }
  if (exactIndex > 0) {
    const boundary = /[\s._/-]/.test(text[exactIndex - 1]);
    const score = boundary ? 86 - Math.min(10, text.length - q.length) : 76 - Math.min(10, text.length - q.length);
    return { score, positions: range(exactIndex, q.length) };
  }
  // Subsequence matching.
  let qi = 0;
  let score = 0;
  let streak = 0;
  /** @type {number[]} */
  const positions = [];
  let prevIndex = -2;
  for (let i = 0; i < text.length && qi < q.length; i += 1) {
    if (text[i] === q[qi]) {
      positions.push(i);
      const contiguous = i === prevIndex + 1;
      const boundary = i === 0 || /[\s._/-]/.test(text[i - 1]);
      streak = contiguous ? streak + 1 : 0;
      score += contiguous ? 8 + streak * 2 : boundary ? 7 : 4;
      prevIndex = i;
      qi += 1;
    }
  }
  if (qi < q.length) return null;
  const density = q.length / Math.max(1, text.length);
  const total = Math.min(72, 24 + score + density * 12);
  if (q.length === 1 && !/[\s._/-]/.test(text[positions[0] - 1] ?? '') && positions[0] > 0) {
    // Single-character fuzzy matches inside words are noisy.
    return null;
  }
  return { score: Math.max(1, Math.round(total)), positions };
}

/**
 * @param {number} start
 * @param {number} length
 */
function range(start, length) {
  return Array.from({ length }, (_, i) => start + i);
}

/**
 * Score a command against a query with deterministic tiers:
 * exact key > exact alias > exact name > prefix > word boundary > fuzzy.
 * @param {string} query
 * @param {{ key: string, name?: string, aliases?: string[], suggestions?: string[] }} command
 * @returns {{ score: number, tier: string } | null}
 */
export function scoreCommand(query, command) {
  const q = normalizeText(query);
  if (!q) return null;
  const key = command.key;
  const name = command.name ?? '';
  const aliases = command.aliases ?? [];
  if (key.toLowerCase() === String(query).toLowerCase()) return { score: 1000, tier: 'key-exact' };
  if (normalizeText(key) === q) return { score: 990, tier: 'key-exact' };
  if (aliases.some((a) => a === query || a.toLowerCase() === String(query).toLowerCase())) {
    return { score: 950, tier: 'alias-exact' };
  }
  if (name && normalizeText(name) === q) return { score: 900, tier: 'name-exact' };

  let best = 0;
  let tier = '';

  const considerKey = (/** @type {string} */ candidate, /** @type {string} */ candidateTier, /** @type {number} */ cap) => {
    const match = fuzzyMatch(q, candidate);
    if (!match) return;
    const normalizedCandidate = normalizeText(candidate);
    let score = Math.round((match.score / 100) * cap);
    let matchTier = candidateTier;
    if (normalizedCandidate.startsWith(q)) {
      matchTier = `${candidateTier}-prefix`;
      score = Math.max(score, cap + Math.max(0, 20 - (normalizedCandidate.length - q.length)));
    } else if (match.positions.length && (match.positions[0] === 0 || /[\s._/-]/.test(normalizedCandidate[match.positions[0] - 1] ?? ''))) {
      matchTier = `${candidateTier}-boundary`;
      score = Math.max(score, cap - 10);
    } else {
      matchTier = `${candidateTier}-fuzzy`;
    }
    if (score > best) {
      best = score;
      tier = matchTier;
    }
  };

  considerKey(key, 'key', 820);
  for (const alias of aliases) considerKey(alias, 'alias', 760);
  if (name) considerKey(name, 'name', 720);
  if (!best) return null;
  return { score: best, tier };
}

/**
 * Rank commands deterministically.
 * @param {string} query
 * @param {Array<{ key: string, name?: string, aliases?: string[], suggestions?: string[], [k: string]: any }>} commands
 * @param {number} [limit]
 */
export function searchCommands(query, commands, limit = 8) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return [];
  const ranked = [];
  for (const command of commands) {
    const score = scoreCommand(trimmed, command);
    if (score) ranked.push({ command, ...score });
  }
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.command.key.length !== b.command.key.length) return a.command.key.length - b.command.key.length;
    return a.command.key.localeCompare(b.command.key);
  });
  return ranked.slice(0, limit);
}

/**
 * Rank generic named items (workspaces, themes, actions, tabs...).
 * Exact match > prefix > substring > fuzzy, deterministic.
 * @param {any} query
 * @param {Array<any>} items
 * @param {number} [limit]
 * @returns {Array<{ item: any, score: number }>}
 */
export function searchItems(query, items, limit = 20) {
  const q = normalizeText(query);
  if (!q) return items.slice(0, limit).map((item) => ({ item, score: 0 }));
  const ranked = [];
  for (const item of items) {
    let best = 0;
    for (const term of item.terms) {
      const n = normalizeText(term);
      if (!n) continue;
      if (n === q) best = Math.max(best, 1000);
      else if (n.startsWith(q)) best = Math.max(best, 850 - Math.min(100, n.length - q.length));
      else if (n.includes(q)) best = Math.max(best, 700 - Math.min(100, n.length - q.length));
      else {
        const match = fuzzyMatch(q, term);
        if (match) best = Math.max(best, 300 + match.score);
      }
    }
    if (best > 0) ranked.push({ item, score: best });
  }
  ranked.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  return ranked.slice(0, limit);
}
