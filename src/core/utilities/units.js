// @ts-check
import { formatNumber } from './calculator.js';

/**
 * Unit conversion tables. Linear units map to a base factor; temperature is
 * handled explicitly.
 */
const UNIT_GROUPS = {
  length: {
    base: 'm',
    units: {
      mm: 0.001,
      millimeter: 0.001,
      millimeters: 0.001,
      cm: 0.01,
      centimeter: 0.01,
      centimeters: 0.01,
      m: 1,
      meter: 1,
      meters: 1,
      metre: 1,
      metres: 1,
      km: 1000,
      kilometer: 1000,
      kilometers: 1000,
      kilometre: 1000,
      kilometres: 1000,
      in: 0.0254,
      inch: 0.0254,
      inches: 0.0254,
      ft: 0.3048,
      foot: 0.3048,
      feet: 0.3048,
      yd: 0.9144,
      yard: 0.9144,
      yards: 0.9144,
      mi: 1609.344,
      mile: 1609.344,
      miles: 1609.344,
      nmi: 1852,
      nauticalmile: 1852,
      nauticalmiles: 1852
    }
  },
  mass: {
    base: 'kg',
    units: {
      mg: 0.000001,
      milligram: 0.000001,
      milligrams: 0.000001,
      g: 0.001,
      gram: 0.001,
      grams: 0.001,
      kg: 1,
      kilogram: 1,
      kilograms: 1,
      t: 1000,
      tonne: 1000,
      tonnes: 1000,
      ton: 1000,
      tons: 1000,
      oz: 0.028349523125,
      ounce: 0.028349523125,
      ounces: 0.028349523125,
      lb: 0.45359237,
      lbs: 0.45359237,
      pound: 0.45359237,
      pounds: 0.45359237,
      stone: 6.35029318,
      stones: 6.35029318
    }
  },
  data: {
    base: 'byte',
    units: {
      b: 1,
      byte: 1,
      bytes: 1,
      kb: 1000,
      kilobyte: 1000,
      kilobytes: 1000,
      mb: 1000 ** 2,
      megabyte: 1000 ** 2,
      megabytes: 1000 ** 2,
      gb: 1000 ** 3,
      gigabyte: 1000 ** 3,
      gigabytes: 1000 ** 3,
      tb: 1000 ** 4,
      terabyte: 1000 ** 4,
      terabytes: 1000 ** 4,
      kib: 1024,
      kibibyte: 1024,
      kibibytes: 1024,
      mib: 1024 ** 2,
      mebibyte: 1024 ** 2,
      mebibytes: 1024 ** 2,
      gib: 1024 ** 3,
      gibibyte: 1024 ** 3,
      gibibytes: 1024 ** 3,
      tib: 1024 ** 4,
      tebibyte: 1024 ** 4,
      tebibytes: 1024 ** 4
    }
  },
  time: {
    base: 's',
    units: {
      ms: 0.001,
      millisecond: 0.001,
      milliseconds: 0.001,
      s: 1,
      sec: 1,
      second: 1,
      seconds: 1,
      min: 60,
      minute: 60,
      minutes: 60,
      h: 3600,
      hr: 3600,
      hour: 3600,
      hours: 3600,
      d: 86400,
      day: 86400,
      days: 86400,
      week: 604800,
      weeks: 604800
    }
  }
};

const TEMP_ALIASES = {
  c: 'c',
  celsius: 'c',
  '°c': 'c',
  f: 'f',
  fahrenheit: 'f',
  '°f': 'f',
  k: 'k',
  kelvin: 'k'
};

/**
 * @param {string} unit
 @returns {{ group: string, factor: number } | { group: 'temperature', unit: string } | null}
 */
export function resolveUnit(unit) {
  const key = String(unit ?? '')
    .trim()
    .toLowerCase()
    .replace(/\./g, '');
  if (TEMP_ALIASES[key]) return { group: 'temperature', unit: TEMP_ALIASES[key] };
  for (const [group, data] of Object.entries(UNIT_GROUPS)) {
    if (Object.prototype.hasOwnProperty.call(data.units, key)) {
      return { group, factor: data.units[/** @type {keyof typeof data.units} */ (key)] };
    }
  }
  return null;
}

/**
 * @param {number} value
 * @param {string} from
 * @param {string} to
 */
export function convertTemperature(value, from, to) {
  let celsius;
  if (from === 'c') celsius = value;
  else if (from === 'f') celsius = ((value - 32) * 5) / 9;
  else celsius = value - 273.15;
  if (to === 'c') return celsius;
  if (to === 'f') return (celsius * 9) / 5 + 32;
  return celsius + 273.15;
}

/**
 * Convert linear units.
 * @param {number} value
 * @param {string} from
 * @param {string} to
 */
export function convertUnit(value, from, to) {
  const a = /** @type {any} */ (resolveUnit(from));
  const b = /** @type {any} */ (resolveUnit(to));
  if (!a || !b) return { ok: false, code: 'unit.unknown' };
  if (a.group !== b.group) return { ok: false, code: 'unit.incompatible' };
  if (a.group === 'temperature' && b.group === 'temperature') {
    return { ok: true, value: convertTemperature(value, a.unit, b.unit), from: a.unit, to: b.unit };
  }
  if (a.group === 'temperature' || b.group === 'temperature') return { ok: false, code: 'unit.incompatible' };
  const result = (value * a.factor) / b.factor;
  return { ok: true, value: result, from: from.toLowerCase(), to: to.toLowerCase() };
}

/**
 * Parse a natural unit conversion such as "10 km to miles" or "30 c to f".
 * @param {string} input
 */
export function parseUnitConversion(input) {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*([a-zA-Z°]+)\s+(?:to|in)\s+([a-zA-Z°]+)\s*$/i.exec(String(input ?? ''));
  if (!match) return null;
  const value = Number(match[1]);
  const from = match[2];
  const to = match[3];
  const result = convertUnit(value, from, to);
  if (!result.ok) return { ok: false, ...result };
  return {
    ok: true,
    kind: 'unit',
    value: result.value,
    result: `${formatNumber(result.value)} ${to.toLowerCase()}`,
    detail: `${formatNumber(value)} ${from.toLowerCase()} → ${to.toLowerCase()}`
  };
}
