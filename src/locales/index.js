// @ts-check
import en from './en.js';
import tr from './tr.js';
import de from './de.js';

export const LOCALES = { en, tr, de };
export const SUPPORTED_LANGUAGES = ['en', 'tr', 'de'];
const TAGS = { en: 'en-US', tr: 'tr-TR', de: 'de-DE' };

/** @type {'en' | 'tr' | 'de'} */
let currentLanguage = 'en';

/**
 * @param {unknown} requested
 * @param {string[]} [preferred]
 * @returns {'en' | 'tr' | 'de'}
 */
export function resolveLanguage(requested, preferred) {
  if (requested === 'en' || requested === 'tr' || requested === 'de') return requested;
  let languages = preferred;
  if (!languages) {
    if (typeof navigator !== 'undefined' && Array.isArray(navigator.languages) && navigator.languages.length) {
      languages = [...navigator.languages];
    } else if (typeof navigator !== 'undefined' && navigator.language) {
      languages = [navigator.language];
    } else {
      languages = ['en'];
    }
  }
  for (const lang of languages) {
    const base = String(lang).toLowerCase().split(/[-_]/)[0];
    if (base === 'tr' || base === 'de' || base === 'en') return base;
  }
  return 'en';
}

/**
 * Set active interface language from a config value ('auto' | 'en' | 'tr' | 'de').
 * @param {string} [language]
 * @param {string[]} [preferred]
 */
export function setLanguage(language = 'auto', preferred) {
  currentLanguage = resolveLanguage(language, preferred);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLanguage;
  }
  return currentLanguage;
}

export function getLanguage() {
  return currentLanguage;
}

/**
 * @param {string} [language]
 */
export function getLocaleTag(language = currentLanguage) {
  return TAGS[/** @type {keyof typeof TAGS} */ (language)] ?? TAGS.en;
}

/**
 * Translate a key with {placeholder} interpolation. Falls back to English then
 * the key itself.
 * @param {string} key
 * @param {Record<string, any>} [params]
 * @returns {string}
 */
export function t(key, params) {
  const dict = LOCALES[currentLanguage] ?? LOCALES.en;
  let template;
  if (params && typeof params.count === 'number') {
    const pluralKey = `${key}.${params.count === 1 ? 'one' : 'other'}`;
    template = dict[pluralKey] ?? LOCALES.en[pluralKey];
  }
  if (template === undefined) template = dict[key];
  if (template === undefined) template = LOCALES.en[key];
  if (template === undefined) return key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      const value = params[name];
      return value === undefined || value === null ? '' : String(value);
    }
    return match;
  });
}

/**
 * @param {string} key
 * @param {Record<string, any>} [params]
 */
export function hasKey(key, params) {
  const dict = LOCALES[currentLanguage] ?? LOCALES.en;
  if (params && typeof params.count === 'number') {
    const pluralKey = `${key}.${params.count === 1 ? 'one' : 'other'}`;
    if (dict[pluralKey] !== undefined || LOCALES.en[pluralKey] !== undefined) return true;
  }
  return dict[key] !== undefined || LOCALES.en[key] !== undefined;
}

/**
 * @param {Date | number | string} date
 * @param {Intl.DateTimeFormatOptions} options
 * @param {string} [language]
 */
export function formatDate(date, options, language = currentLanguage) {
  const value = date instanceof Date ? date : new Date(date);
  try {
    return new Intl.DateTimeFormat(getLocaleTag(language), options).format(value);
  } catch {
    return value.toLocaleString();
  }
}

/**
 * @param {number} value
 * @param {Intl.NumberFormatOptions} [options]
 * @param {string} [language]
 */
export function formatNumber(value, options, language = currentLanguage) {
  try {
    return new Intl.NumberFormat(getLocaleTag(language), options).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Translate a structured validation error.
 * @param {any} error
 */
export function translateError(error) {
  if (!error) return t('common.error');
  const code = error.code ?? '';
  if (code) {
    const key = `validation.${code}`;
    if (hasKey(key)) {
      const params = { ...(error.params ?? {}) };
      if (Array.isArray(params.missing)) params.params = params.missing.join(', ');
      return t(key, params);
    }
  }
  return error.message ?? t('common.error');
}
