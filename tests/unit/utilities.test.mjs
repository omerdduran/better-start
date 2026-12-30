import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression, formatNumber, tokenize } from '../../src/core/utilities/calculator.js';
import { convertUnit, parseUnitConversion } from '../../src/core/utilities/units.js';
import {
  getIsoWeek,
  getDayOfYear,
  daysInMonth,
  formatDuration,
  calculateSunTimes,
  parseSecondaryTimezones
} from '../../src/core/date-utils.js';
import {
  parseTimezoneConversion,
  parseDateArithmetic,
  parseUnix,
  zonedTimeToUtc,
  resolveZone,
  formatTimeInZone
} from '../../src/core/utilities/datetime.js';
import {
  parseColorConversion,
  parseBaseConversion,
  parseTextUtility,
  parsePercentage,
  encodeBase64,
  decodeBase64,
  parseCssColor
} from '../../src/core/utilities/converters.js';
import { resolveUtility } from '../../src/core/utilities/index.js';

const evalExpr = (/** @type {string} */ input) => /** @type {any} */ (evaluateExpression(input));
const util = (/** @type {string} */ input, /** @type {any} */ options) => /** @type {any} */ (resolveUtility(input, options));

test('safe arithmetic calculator supports operators, precedence, parentheses, percent and modulo', () => {
  assert.equal(evalExpr('125 * 1.19').formatted, '148.75');
  assert.equal(evalExpr('2 + 3 * 4').value, 14);
  assert.equal(evalExpr('(2 + 3) * 4').value, 20);
  assert.equal(evalExpr('2 ^ 3 ^ 2').value, 512);
  assert.equal(evalExpr('-2 * (3 + 4)').value, -14);
  assert.equal(evalExpr('50%').value, 0.5);
  assert.equal(evalExpr('200 * 15%').value, 30);
  assert.equal(evalExpr('10 % 3').value, 1);
  assert.equal(evalExpr('1e3 + 2').value, 1002);
  assert.equal(evalExpr('0.1 + 0.2').formatted, '0.3');
  assert.equal(evalExpr('').ok, false);
  assert.equal(evalExpr('1/0').code, 'calc.division_by_zero');
  assert.equal(evalExpr('(1 + 2').code, 'calc.unbalanced');
  assert.equal(evalExpr('2 +').ok, false);
  assert.equal(evalExpr('alert(1)').ok, false);
  assert.equal(evalExpr('eval("1+1")').ok, false);
  assert.equal(evalExpr('1'.repeat(201)).code, 'calc.too_long');
  assert.equal(tokenize('1..2').ok, false);
  assert.equal(formatNumber(-0), '0');
  assert.equal(formatNumber(1 / 3), '0.3333333333');
});

test('unit conversions cover length, mass, data, temperature and errors', () => {
  const km = parseUnitConversion('10 km to miles');
  assert.equal(km.ok, true);
  assert.ok(Math.abs(km.value - 6.21371192237) < 1e-6);
  assert.ok(km.result.endsWith(' miles'));
  assert.ok(Number.parseFloat(km.result) === Number(km.value.toPrecision(12)) || Math.abs(Number.parseFloat(km.result) - km.value) < 1e-9);
  assert.equal(parseUnitConversion('30 c to f').value, 86);
  assert.ok(Math.abs(parseUnitConversion('100 f to c').value - 37.7777777778) < 1e-8);
  assert.equal(parseUnitConversion('5 kg to lb').ok, true);
  assert.equal(parseUnitConversion('1 gib to mb').value, 1073.741824);
  assert.equal(parseUnitConversion('1 m to kg').ok, false);
  assert.equal(parseUnitConversion('10 parsecs to m').ok, false);
  assert.equal(parseUnitConversion('plain search text'), null);
  assert.equal(convertUnit(1, 'm', 'cm').value, 100);
});

test('timezone conversion handles DST correctly and rejects invalid input', () => {
  const winter = parseTimezoneConversion('14:00 Berlin to Tokyo', { now: new Date('2026-01-15T12:00:00Z') });
  assert.equal(winter.ok, true);
  assert.equal(winter.result, '22:00');
  const winterNY = parseTimezoneConversion('14:00 New York to London', { now: new Date('2026-01-15T12:00:00Z') });
  assert.equal(winterNY.ok, true);
  assert.equal(winterNY.result, '19:00');
  const summerNY = parseTimezoneConversion('14:00 New York to London', { now: new Date('2026-07-15T12:00:00Z') });
  assert.equal(summerNY.result, '19:00');
  const zoneForm = parseTimezoneConversion('09:30 Europe/Berlin to America/New_York', { now: new Date('2026-01-15T12:00:00Z') });
  assert.equal(zoneForm.result, '03:30');
  assert.equal(parseTimezoneConversion('25:00 Berlin to Tokyo').ok, false);
  assert.equal(parseTimezoneConversion('14:00 Atlantis to Tokyo').ok, false);
  assert.equal(parseTimezoneConversion('normal search text'), null);
  assert.equal(resolveZone('berlin'), 'Europe/Berlin');
  assert.equal(resolveZone('Istanbul'), 'Europe/Istanbul');
  assert.equal(resolveZone('Mars/Olympus'), null);
  const d = zonedTimeToUtc(2026, 1, 15, 14, 0, 'Europe/Berlin');
  assert.equal(d.toISOString(), '2026-01-15T13:00:00.000Z');
  assert.equal(formatTimeInZone(d, 'Asia/Tokyo'), '22:00');
});

test('date arithmetic, unix timestamps, unix week numbers and daylight calcs', () => {
  assert.equal(parseDateArithmetic('today + 90 days', { now: new Date(2026, 0, 1, 12) }).result, '2026-04-01');
  assert.equal(parseDateArithmetic('2026-01-31 + 1 month').result, '2026-02-28');
  assert.equal(parseDateArithmetic('2024-01-31 + 1 month').result, '2024-02-29');
  assert.equal(parseDateArithmetic('2026-12-30 - 2 weeks').result, '2026-12-16');
  assert.equal(parseDateArithmetic('2026-02-30 + 1 day').ok, false);
  assert.equal(parseDateArithmetic('not a date'), null);

  assert.equal(parseUnix('unix 1700000000').result, '2023-11-14T22:13:20.000Z');
  assert.equal(parseUnix('2026-01-01 to unix').result, '1767225600');
  assert.equal(parseUnix('unix now', { now: new Date(1700000000000) }).result, '1700000000');
  assert.equal(parseUnix('hello'), null);

  assert.deepEqual(getIsoWeek(new Date(2026, 0, 1)), { week: 1, year: 2026 });
  assert.deepEqual(getIsoWeek(new Date(2024, 11, 31)), { week: 1, year: 2025 });
  assert.equal(getDayOfYear(new Date(2024, 11, 31)), 366);
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(formatDuration(3661000), '01:01:01');
  assert.equal(formatDuration(61000, { hours: false }), '01:01');

  const sun = calculateSunTimes({ year: 2026, month: 6, day: 21, latitude: 52.52, longitude: 13.405, locale: 'en' });
  assert.ok(sun && /^\d{2}:\d{2}$/.test(sun.sunrise) && /^\d{2}:\d{2}$/.test(sun.sunset));
  assert.ok(sun.daylightMinutes > 900 && sun.daylightMinutes < 1100);
  assert.equal(calculateSunTimes({ year: 2026, month: 6, day: 21, latitude: 90, longitude: 0 }), null);
  assert.equal(calculateSunTimes({ year: 2026, month: 6, day: 21, latitude: 999, longitude: 0 }), null);
  const zones = parseSecondaryTimezones('London=Europe/London\nInvalid=Not/AZone\nAsia/Tokyo\n\n');
  assert.equal(zones.length, 2);
  assert.equal(zones[0].label, 'London');
  assert.equal(zones[1].timeZone, 'Asia/Tokyo');
});

test('color, base, text, encoding and percentage utilities', () => {
  assert.equal(parseColorConversion('#ff0000 to rgb').result, 'rgb(255, 0, 0)');
  assert.equal(parseColorConversion('rgb(255, 0, 0) to hex').result, '#ff0000');
  assert.equal(parseColorConversion('hsl(120, 100%, 50%) to hex').result, '#00ff00');
  assert.equal(parseColorConversion('#f00 to rgb').result, 'rgb(255, 0, 0)');
  assert.equal(parseColorConversion('#ff000080 to rgba').result, 'rgba(255, 0, 0, 0.502)');
  assert.equal(parseColorConversion('rgba(0, 0, 0, 0.5) to hex').result, '#00000080');
  assert.equal(parseColorConversion('not a color to hex'), null);
  assert.equal(parseColorConversion('#12345 to hex').ok, false);
  assert.ok(parseCssColor('hsl(0, 100%, 50%)'));

  assert.equal(parseBaseConversion('255 to hex').result, '0xFF');
  assert.equal(parseBaseConversion('0xff to decimal').result, '255');
  assert.equal(parseBaseConversion('10 to binary').result, '0b1010');
  assert.equal(parseBaseConversion('8 to octal').result, '0o10');
  assert.equal(parseBaseConversion('0b1010 to dec').result, '10');
  assert.equal(parseBaseConversion('hello to hex'), null);
  assert.equal(parseBaseConversion('ff to hex').result, '0xFF');

  assert.equal(parsePercentage('15% of 250').result, '37.5');
  assert.equal(parsePercentage('what is 20% of 50').result, '10');
  assert.equal(parsePercentage('ramen'), null);

  assert.equal(parseTextUtility('base64 encode hello').result, 'aGVsbG8=');
  assert.equal(parseTextUtility('base64 decode aGVsbG8=').result, 'hello');
  assert.equal(decodeBase64('!!!').ok, false);
  const unicodeB64 = encodeBase64('merhaba dünya ✓');
  assert.equal(decodeBase64(unicodeB64).value, 'merhaba dünya ✓');
  assert.equal(parseTextUtility('url encode hello world&x=1').result, 'hello%20world%26x%3D1');
  assert.equal(parseTextUtility('url decode hello%20world').result, 'hello world');
  assert.equal(parseTextUtility('json format {"b":1,"a":[2,3]}').result, '{\n  "b": 1,\n  "a": [\n    2,\n    3\n  ]\n}');
  assert.equal(parseTextUtility('json minify { "a" : 1 }').result, '{"a":1}');
  assert.equal(parseTextUtility('json format {bad').ok, false);
  assert.match(parseTextUtility('uuid').result, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(parseTextUtility('aspect ratio 1920x1080').result, '16:9');
  assert.equal(parseTextUtility('1920x1080 to ratio').result, '16:9');
  assert.equal(parseTextUtility('1440x900').result, '8:5');
  assert.equal(parseTextUtility('plain text'), null);
});

test('resolveUtility respects auto versus calculator modes and error reporting', () => {
  assert.equal(util('125 * 1.19', { mode: 'auto' }), null);
  assert.equal(util('=125 * 1.19', { mode: 'auto' }).result, '148.75');
  assert.equal(util('=10 km to miles', { mode: 'calc' }).kind, 'unit');
  assert.equal(util('15% of 250', { mode: 'auto' }).result, '37.5');
  assert.equal(util('10 km to miles', { mode: 'auto' }).kind, 'unit');
  assert.equal(util('=2+2').result, '4');
  assert.equal(util('=1/0').ok, false);
  assert.equal(util('just some search query', { mode: 'auto' }), null);
  assert.equal(util('x'.repeat(2100), { mode: 'calc' }).code, 'utility.too_long');
});
