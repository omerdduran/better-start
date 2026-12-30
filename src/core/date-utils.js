// @ts-check
/**
 * Local date/time helpers (no external dependencies).
 */

/**
 * ISO 8601 week number and year.
 * @param {Date} date
 */
export function getIsoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: d.getUTCFullYear() };
}

/**
 * @param {Date} date
 */
export function getDayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 1);
  const diff =
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  return Math.floor(diff / 86400000) + 1;
}

/**
 * @param {number} year
 * @param {number} month 1-12
 */
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Format milliseconds as HH:MM:SS or MM:SS.
 * @param {number} ms
 * @param {{ hours?: boolean }} [options]
 */
export function formatDuration(ms, options = {}) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  if (options.hours === false && hours === 0) return `${pad(minutes)}:${pad(seconds)}`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Milliseconds until next occurrence of a wall-clock boundary.
 * @param {Date} now
 * @param {'second' | 'minute' | 'day'} unit
 */
export function msUntilNext(now, unit) {
  if (unit === 'second') return 1000 - now.getMilliseconds() || 1000;
  if (unit === 'minute') {
    const elapsed = now.getSeconds() * 1000 + now.getMilliseconds();
    return 60000 - elapsed;
  }
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

/**
 * Local ISO date string YYYY-MM-DD.
 * @param {Date} date
 */
export function localIsoDate(date) {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calculate sunrise/sunset locally using the standard NOAA sunrise equation.
 * Returns local times formatted with Intl, or null for polar day/night.
 * @param {{ year: number, month: number, day: number, latitude: number, longitude: number, locale?: string }} input
 */
export function calculateSunTimes(input) {
  const { year, month, day, latitude, longitude } = input;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return null;
  }
  const date = new Date(year, month - 1, day);
  const n = Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
  const lngHour = longitude / 15;
  /** @param {boolean} sunrise */
  const calc = (sunrise) => {
    const t = n + ((sunrise ? 6 : 18) - lngHour) / 24;
    const M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin((M * Math.PI) / 180) + 0.02 * Math.sin((2 * M * Math.PI) / 180) + 282.634;
    L = ((L % 360) + 360) % 360;
    let RA = (Math.atan(0.91764 * Math.tan((L * Math.PI) / 180)) * 180) / Math.PI;
    RA = ((RA % 360) + 360) % 360;
    const Lquad = Math.floor(L / 90) * 90;
    const RAquad = Math.floor(RA / 90) * 90;
    RA = (RA + (Lquad - RAquad)) / 15;
    const sinDec = 0.39782 * Math.sin((L * Math.PI) / 180);
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosH =
      (Math.cos((90.833 * Math.PI) / 180) - sinDec * Math.sin((latitude * Math.PI) / 180)) /
      (cosDec * Math.cos((latitude * Math.PI) / 180));
    if (cosH > 1 || cosH < -1) return null;
    let H = sunrise ? 360 - (Math.acos(cosH) * 180) / Math.PI : (Math.acos(cosH) * 180) / Math.PI;
    H /= 15;
    const T = H + RA - 0.06571 * t - 6.622;
    const UT = (((T - lngHour) % 24) + 24) % 24;
    const utcMs = Date.UTC(year, month - 1, day) + UT * 3600000;
    return new Date(utcMs);
  };
  const sunriseUtc = calc(true);
  const sunsetUtc = calc(false);
  if (!sunriseUtc || !sunsetUtc || !Number.isFinite(sunriseUtc.getTime()) || !Number.isFinite(sunsetUtc.getTime())) {
    return null;
  }
  const locale = input.locale === 'tr' ? 'tr-TR' : input.locale === 'de' ? 'de-DE' : 'en-GB';
  const fmt = (/** @type {Date} */ d) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const daylightMinutes = Math.max(0, Math.round((sunsetUtc.getTime() - sunriseUtc.getTime()) / 60000));
  // Use local calendar date only for year checks; DST display is handled by Intl local zone.
  void date;
  return {
    sunrise: fmt(sunriseUtc),
    sunset: fmt(sunsetUtc),
    daylightMinutes
  };
}

/**
 * Parse "Label=IANA/Zone" newline separated list into validated entries.
 * @param {string} raw
 */
export function parseSecondaryTimezones(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const result = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    let label;
    let zone;
    if (eq === -1) {
      label = trimmed;
      zone = trimmed;
    } else {
      label = trimmed.slice(0, eq).trim();
      zone = trimmed.slice(eq + 1).trim();
    }
    if (!zone) continue;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date());
      result.push({ label: label || zone, timeZone: zone });
    } catch {
      // Ignore invalid IANA zone identifiers.
    }
  }
  return result;
}
