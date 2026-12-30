// @ts-check
import { FONT_PRESETS, buildPaletteTokens, getPatternImage, resolvePaletteId } from '../core/appearance.js';

export const APPEARANCE_SNAPSHOT_KEY = 'betterStart:appearance';

const STYLE_FONTS = {
  industrial: FONT_PRESETS.condensed,
  editorial: FONT_PRESETS.editorial,
  paper: FONT_PRESETS.serif,
  'e-ink': FONT_PRESETS.serif,
  terminal: FONT_PRESETS.mono,
  brutalist: FONT_PRESETS.mono,
  swiss: FONT_PRESETS.system,
  glass: FONT_PRESETS.system,
  bento: FONT_PRESETS.system,
  bauhaus: FONT_PRESETS.system,
  monochrome: FONT_PRESETS.system
};

/**
 * Compute theme tokens and attributes for an effective config.
 * @param {any} config
 * @param {boolean} prefersDark
 * @param {boolean} [prefersReduced]
 */
export function computeThemeState(config, prefersDark, prefersReduced = false) {
  const appearance = config.appearance;
  const paletteId = resolvePaletteId(appearance, prefersDark);
  const custom = appearance.themeMode === 'custom' ? (appearance.custom ?? {}) : {};
  const tokens = buildPaletteTokens(paletteId, custom);
  const style = appearance.visualStyle || 'native';
  const motionReduced = appearance.motion === 'reduce' || (appearance.motion === 'system' && prefersReduced);
  const chosenFont = appearance.fontFamily === 'system' ? STYLE_FONTS[/** @type {keyof typeof STYLE_FONTS} */ (style)] : null;
  const fontFamily = chosenFont ?? FONT_PRESETS[/** @type {keyof typeof FONT_PRESETS} */ (appearance.fontFamily)] ?? FONT_PRESETS.system;
  const lc = appearance.layoutConfig ?? {};
  const compact = appearance.density === 'compact';
  const cssVars = {
    ...tokens,
    '--font-family': fontFamily,
    '--font-size': `${appearance.fontSize}px`,
    '--font-weight-normal': String(appearance.fontWeight),
    '--font-weight-bold': '700',
    '--letter-spacing': `${appearance.letterSpacing}px`,
    '--border-radius': `${appearance.borderRadius}px`,
    '--border-width': `${appearance.borderWidth}px`,
    '--ui-space': `${appearance.spacing}rem`,
    '--icon-size': `${appearance.iconSize}px`,
    '--command-size': appearance.commandSize,
    '--content-max-width': `${lc.maxWidth}px`,
    '--grid-columns': String(lc.columns),
    '--content-spacing': `${lc.spacing}px`,
    '--position-x': String(lc.positionX),
    '--position-y': String(lc.positionY),
    '--offset-x': `${((Number(lc.positionX) || 50) - 50) * 0.4}vw`,
    '--offset-y': `${((Number(lc.positionY) || 50) - 50) * 0.4}vh`,
    '--control-height': compact ? '34px' : '42px',
    '--density-pad': compact ? '0.4rem' : '0.65rem',
    '--radius-factor':
      {
        native: '1',
        industrial: '0.25',
        editorial: '0.35',
        swiss: '0.2',
        brutalist: '0',
        terminal: '0',
        paper: '1.05',
        'e-ink': '0.15',
        glass: '1.2',
        bento: '1.15',
        bauhaus: '0',
        monochrome: '0.5'
      }[style] ?? '1',
    '--transition-speed': motionReduced ? '0ms' : '160ms',
    '--animation-duration': motionReduced ? '0ms' : '200ms'
  };
  if (style === 'e-ink') {
    cssVars['--color-accent'] = tokens['--color-text'];
    cssVars['--color-accent-text'] = tokens['--color-background'];
    cssVars['--color-focus'] = tokens['--color-text'];
    cssVars['--transition-speed'] = '0ms';
    cssVars['--animation-duration'] = '0ms';
  } else if (style === 'monochrome') {
    cssVars['--color-accent'] = tokens['--color-text'];
    cssVars['--color-accent-text'] = tokens['--color-background'];
    cssVars['--color-focus'] = tokens['--color-text'];
  } else if (style === 'bauhaus') {
    cssVars['--color-focus'] = tokens['--color-accent'];
  }
  return {
    schemaVersion: 2,
    ...cssVars,
    attributes: {
      palette: paletteId,
      'theme-mode': appearance.themeMode || 'system',
      style,
      layout: appearance.layout || 'classic',
      density: appearance.density || 'comfortable',
      motion: motionReduced ? 'reduce' : appearance.motion === 'full' ? 'full' : 'system',
      align: lc.align || 'center',
      'widgets-placement': lc.widgetsPlacement || 'auto',
      'search-placement': lc.searchPlacement || 'center',
      'show-commands': lc.showCommands === false ? 'false' : 'true',
      'show-icons': lc.showIcons === false ? 'false' : 'true'
    },
    cssVars
  };
}

/**
 * Apply computed theme state to a document root.
 * @param {any} config
 * @param {{ prefersDark: boolean, prefersReduced?: boolean, doc?: Document, persist?: boolean }} options
 */
export function applyThemeToDocument(config, options) {
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  const root = doc.documentElement;
  const state = computeThemeState(config, options.prefersDark, options.prefersReduced ?? false);
  for (const [name, value] of Object.entries(state.cssVars)) {
    if (name.startsWith('--')) root.style.setProperty(name, String(value));
  }
  for (const [name, value] of Object.entries(state.attributes)) {
    root.setAttribute(`data-${name}`, String(value));
  }
  root.setAttribute('data-theme', state.attributes.palette);
  if (options.persist !== false) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(APPEARANCE_SNAPSHOT_KEY, JSON.stringify({ ...state.attributes, cssVars: state.cssVars }));
      }
    } catch {
      // Snapshot is an optimization only (prevents theme flash).
    }
  }
  return state;
}

/**
 * Build CSS for background layer based on effective appearance background.
 * @param {any} background
 * @param {{ prefersDark: boolean }} options
 */
export function computeBackgroundStyle(background, options) {
  const bg = background ?? {};
  const isDark = options.prefersDark;
  /** @type {Record<string, string>} */
  const style = {};
  const baseColor = bg.color ? bg.color : '';
  if (bg.type === 'solid') {
    if (baseColor) style.background = baseColor;
  } else if (bg.type === 'gradient') {
    style.background = bg.gradient || baseColor || '';
  } else if (bg.type === 'pattern') {
    if (baseColor) style.backgroundColor = baseColor;
    const pattern = getPatternImage(bg.pattern, bg.patternOpacity);
    if (pattern) style.backgroundImage = pattern;
    else if (bg.gradient) style.backgroundImage = bg.gradient;
  } else if (bg.type === 'image' || bg.type === 'video') {
    if (baseColor) style.backgroundColor = baseColor;
  }
  const filterParts = [];
  if (Number(bg.blur) > 0) filterParts.push(`blur(${Number(bg.blur)}px)`);
  if (Number(bg.brightness) && Number(bg.brightness) !== 1) filterParts.push(`brightness(${Number(bg.brightness)})`);
  if (Number(bg.contrast) && Number(bg.contrast) !== 1) filterParts.push(`contrast(${Number(bg.contrast)})`);
  style.filter = filterParts.length ? filterParts.join(' ') : 'none';
  if (Number(bg.overlay) > 0) {
    style.setPropertyOverlay = 'true';
  }
  return {
    style,
    assetId: isDark ? bg.darkAssetId || bg.assetId || '' : bg.lightAssetId || bg.assetId || '',
    overlay: Number(bg.overlay) > 0 ? { color: bg.overlayColor || '#000000', opacity: Number(bg.overlay) } : null,
    grain: Number(bg.grain) > 0 ? Number(bg.grain) : 0,
    vignette: bg.vignette === true,
    size: bg.size || 'cover',
    position: bg.position || 'center',
    type: bg.type || 'solid',
    videoMuted: true
  };
}
