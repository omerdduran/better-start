// @ts-check

export const CITY_ZONES = {
  utc: 'UTC',
  gmt: 'UTC',
  london: 'Europe/London',
  dublin: 'Europe/Dublin',
  lisbon: 'Europe/Lisbon',
  madrid: 'Europe/Madrid',
  barcelona: 'Europe/Madrid',
  paris: 'Europe/Paris',
  brussels: 'Europe/Brussels',
  amsterdam: 'Europe/Amsterdam',
  berlin: 'Europe/Berlin',
  munich: 'Europe/Berlin',
  hamburg: 'Europe/Berlin',
  frankfurt: 'Europe/Berlin',
  zurich: 'Europe/Zurich',
  vienna: 'Europe/Vienna',
  prague: 'Europe/Prague',
  warsaw: 'Europe/Warsaw',
  stockholm: 'Europe/Stockholm',
  oslo: 'Europe/Oslo',
  copenhagen: 'Europe/Copenhagen',
  helsinki: 'Europe/Helsinki',
  athens: 'Europe/Athens',
  bucharest: 'Europe/Bucharest',
  budapest: 'Europe/Budapest',
  kyiv: 'Europe/Kyiv',
  moscow: 'Europe/Moscow',
  istanbul: 'Europe/Istanbul',
  ankara: 'Europe/Istanbul',
  izmir: 'Europe/Istanbul',
  'new york': 'America/New_York',
  boston: 'America/New_York',
  washington: 'America/New_York',
  miami: 'America/New_York',
  chicago: 'America/Chicago',
  dallas: 'America/Chicago',
  denver: 'America/Denver',
  phoenix: 'America/Phoenix',
  'los angeles': 'America/Los_Angeles',
  'san francisco': 'America/Los_Angeles',
  seattle: 'America/Los_Angeles',
  vancouver: 'America/Vancouver',
  toronto: 'America/Toronto',
  montreal: 'America/Toronto',
  'mexico city': 'America/Mexico_City',
  'sao paulo': 'America/Sao_Paulo',
  'buenos aires': 'America/Argentina/Buenos_Aires',
  bogota: 'America/Bogota',
  lima: 'America/Lima',
  honolulu: 'Pacific/Honolulu',
  anchorage: 'America/Anchorage',
  tokyo: 'Asia/Tokyo',
  osaka: 'Asia/Tokyo',
  seoul: 'Asia/Seoul',
  beijing: 'Asia/Shanghai',
  shanghai: 'Asia/Shanghai',
  'hong kong': 'Asia/Hong_Kong',
  taipei: 'Asia/Taipei',
  singapore: 'Asia/Singapore',
  bangkok: 'Asia/Bangkok',
  jakarta: 'Asia/Jakarta',
  manila: 'Asia/Manila',
  kuala: 'Asia/Kuala_Lumpur',
  mumbai: 'Asia/Kolkata',
  delhi: 'Asia/Kolkata',
  kolkata: 'Asia/Kolkata',
  karachi: 'Asia/Karachi',
  dhaka: 'Asia/Dhaka',
  dubai: 'Asia/Dubai',
  'tel aviv': 'Asia/Jerusalem',
  jerusalem: 'Asia/Jerusalem',
  riyadh: 'Asia/Riyadh',
  tehran: 'Asia/Tehran',
  cairo: 'Africa/Cairo',
  lagos: 'Africa/Lagos',
  nairobi: 'Africa/Nairobi',
  johannesburg: 'Africa/Johannesburg',
  casablanca: 'Africa/Casablanca',
  sydney: 'Australia/Sydney',
  melbourne: 'Australia/Melbourne',
  brisbane: 'Australia/Brisbane',
  perth: 'Australia/Perth',
  adelaide: 'Australia/Adelaide',
  auckland: 'Pacific/Auckland',
  fiji: 'Pacific/Fiji'
};

/**
 * @param {string} zone
 * @returns {boolean}
 */
export function isValidTimeZone(zone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve city or IANA zone name to a valid IANA zone.
 * @param {string} input
 * @returns {string | null}
 */
export function resolveZone(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (raw.includes('/') && isValidTimeZone(raw)) return raw;
  const key = raw.toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (CITY_ZONES[/** @type {keyof typeof CITY_ZONES} */ (key)]) return CITY_ZONES[/** @type {keyof typeof CITY_ZONES} */ (key)];
  // Case-insensitive IANA lookup
  if (raw.includes('/')) {
    const match = Object.values(CITY_ZONES).find((z) => z.toLowerCase() === raw.toLowerCase());
    if (match) return match;
  }
  if (isValidTimeZone(raw)) return raw;
  return null;
}

/**
 * @param {Date} date
 * @param {string} zone
 */
function zonedParts(date, zone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  /** @type {Record<string, string>} */
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second)
  };
}

/**
 * @param {Date} date
 * @param {string} zone
 */
function offsetMs(date, zone) {
  const p = zonedParts(date, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Convert a wall-clock time in `zone` to a UTC Date.
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day
 * @param {number} hour
 * @param {number} minute
 * @param {string} zone
 */
export function zonedTimeToUtc(year, month, day, hour, minute, zone) {
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = target;
  for (let i = 0; i < 4; i += 1) {
    const offset = offsetMs(new Date(guess), zone);
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

/**
 * Format HH:MM in a zone.
 * @param {Date} date
 * @param {string} zone
 * @param {string} [locale]
 */
export function formatTimeInZone(date, zone, locale = 'en-GB') {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
}

/**
 * Convert "14:00 Berlin to Tokyo". Returns null if not a timezone query.
 * @param {string} input
 * @param {{ now?: Date, locale?: string }} [options]
 */
export function parseTimezoneConversion(input, options = {}) {
  const match = /^\s*(\d{1,2}):(\d{2})\s+(.+?)\s+(?:to|in)\s+(.+?)\s*$/i.exec(String(input ?? ''));
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return { ok: false, code: 'time.invalid_time' };
  const sourceZone = resolveZone(match[3]);
  const targetZone = resolveZone(match[4]);
  if (!sourceZone || !targetZone) {
    return { ok: false, code: 'time.unknown_zone', params: { source: match[3], target: match[4] } };
  }
  const now = options.now ?? new Date();
  const today = zonedParts(now, sourceZone);
  const instant = zonedTimeToUtc(today.year, today.month, today.day, hour, minute, sourceZone);
  const targetParts = zonedParts(instant, targetZone);
  const time = formatTimeInZone(instant, targetZone, options.locale === 'tr' ? 'tr-TR' : options.locale === 'de' ? 'de-DE' : 'en-GB');
  const dateText = `${String(targetParts.year).padStart(4, '0')}-${String(targetParts.month).padStart(2, '0')}-${String(targetParts.day).padStart(2, '0')}`;
  // Determine day difference relative to source date.
  const sourceDateUtc = Date.UTC(today.year, today.month - 1, today.day);
  const targetDateUtc = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day);
  const dayDelta = Math.round((targetDateUtc - sourceDateUtc) / 86400000);
  let dayLabel = '';
  if (dayDelta === 1) dayLabel = ' (+1 day)';
  else if (dayDelta === -1) dayLabel = ' (-1 day)';
  else if (dayDelta !== 0) dayLabel = ` (${dayDelta > 0 ? '+' : ''}${dayDelta} days)`;
  return {
    ok: true,
    kind: 'timezone',
    value: time,
    result: time,
    detail: `${dateText}${dayLabel} · ${sourceZone} → ${targetZone}`
  };
}

/**
 * Parse date arithmetic "today + 90 days" / "2026-01-01 - 2 weeks".
 * @param {string} input
 * @param {{ now?: Date }} [options]
 */
export function parseDateArithmetic(input, options = {}) {
  const match = /^\s*(today|\d{4}-\d{2}-\d{2})\s*([+-])\s*(\d{1,5})\s*(day|days|week|weeks|month|months|year|years)\s*$/i.exec(
    String(input ?? '')
  );
  if (!match) return null;
  let base;
  if (match[1].toLowerCase() === 'today') {
    const now = options.now ?? new Date();
    base = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  } else {
    const [y, m, d] = match[1].split('-').map(Number);
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
      return { ok: false, code: 'date.invalid_date' };
    }
    base = { year: y, month: m, day: d };
  }
  const sign = match[2] === '-' ? -1 : 1;
  const amount = Number(match[3]) * sign;
  const unit = match[4].toLowerCase();
  let result;
  if (unit.startsWith('day')) {
    const d = new Date(Date.UTC(base.year, base.month - 1, base.day));
    d.setUTCDate(d.getUTCDate() + amount);
    result = d;
  } else if (unit.startsWith('week')) {
    const d = new Date(Date.UTC(base.year, base.month - 1, base.day));
    d.setUTCDate(d.getUTCDate() + amount * 7);
    result = d;
  } else if (unit.startsWith('month')) {
    const totalMonths = base.year * 12 + (base.month - 1) + amount;
    const year = Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    result = new Date(Date.UTC(year, month, Math.min(base.day, lastDay)));
  } else {
    const year = base.year + amount;
    const lastDay = new Date(Date.UTC(year, base.month, 0)).getUTCDate();
    result = new Date(Date.UTC(year, base.month - 1, Math.min(base.day, lastDay)));
  }
  const iso = `${String(result.getUTCFullYear()).padStart(4, '0')}-${String(result.getUTCMonth() + 1).padStart(2, '0')}-${String(result.getUTCDate()).padStart(2, '0')}`;
  const weekday = result.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return {
    ok: true,
    kind: 'date',
    value: iso,
    result: iso,
    detail: weekday
  };
}

/**
 * Parse unix timestamp conversion.
 * @param {string} input
 * @param {{ now?: Date }} [options]
 */
export function parseUnix(input, options = {}) {
  const text = String(input ?? '').trim();
  const nowMatch = /^(?:unix|timestamp)\s+now$/i.exec(text);
  if (nowMatch) {
    const now = options.now ?? new Date();
    const seconds = Math.floor(now.getTime() / 1000);
    return {
      ok: true,
      kind: 'unix',
      value: String(seconds),
      result: String(seconds),
      detail: now.toISOString()
    };
  }
  const fromUnix = /^(?:unix|timestamp)\s+(-?\d{9,13})$/i.exec(text);
  if (fromUnix) {
    const raw = Number(fromUnix[1]);
    const ms = String(Math.abs(raw)).length === 13 ? raw : raw * 1000;
    const date = new Date(ms);
    if (!Number.isFinite(date.getTime())) return { ok: false, code: 'date.invalid_timestamp' };
    return {
      ok: true,
      kind: 'unix',
      value: date.toISOString(),
      result: date.toISOString(),
      detail: date.toUTCString()
    };
  }
  const toUnix = /^(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?)\s+(?:to\s+)?unix$/i.exec(text);
  if (toUnix) {
    const raw = toUnix[1];
    let ms;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split('-').map(Number);
      ms = Date.UTC(y, m - 1, d);
    } else {
      ms = Date.parse(raw.includes('T') || /Z|[+-]\d{2}/.test(raw) ? raw : raw.replace(' ', 'T'));
    }
    if (!Number.isFinite(ms)) return { ok: false, code: 'date.invalid_date' };
    const seconds = Math.floor(ms / 1000);
    return {
      ok: true,
      kind: 'unix',
      value: String(seconds),
      result: String(seconds),
      detail: new Date(ms).toISOString()
    };
  }
  return null;
}
