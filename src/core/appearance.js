// @ts-check
/**
 * Palettes, visual styles, layouts and font presets.
 * Palettes define CSS custom properties only (no CSS injection).
 */

export const PALETTES = [
  {
    id: 'better-start-light',
    label: 'Better Start Light',
    scheme: 'light',
    tokens: {
      background: '#f4f4f1',
      surface: '#ffffff',
      elevated: '#ffffff',
      text: '#17181a',
      textSubtle: '#555a62',
      muted: '#666b73',
      accent: '#2457d6',
      accentText: '#ffffff',
      border: '#d9dbdf',
      focus: '#2457d6',
      error: '#b42318',
      success: '#18794e',
      warning: '#9a5b00',
      overlay: 'rgba(255,255,255,0.72)'
    }
  },
  {
    id: 'better-start-dark',
    label: 'Better Start Dark',
    scheme: 'dark',
    tokens: {
      background: '#111214',
      surface: '#191b1f',
      elevated: '#202329',
      text: '#e8e9ec',
      textSubtle: '#a8adb7',
      muted: '#8d939e',
      accent: '#6ea8ff',
      accentText: '#0c1220',
      border: '#2c3038',
      focus: '#8bbcff',
      error: '#ff6b6b',
      success: '#4ade80',
      warning: '#fbbf24',
      overlay: 'rgba(17,18,20,0.72)'
    }
  },
  {
    id: 'high-contrast',
    label: 'High Contrast',
    scheme: 'dark',
    tokens: {
      background: '#000000',
      surface: '#000000',
      elevated: '#0a0a0a',
      text: '#ffffff',
      textSubtle: '#e6e6e6',
      muted: '#cccccc',
      accent: '#ffff00',
      accentText: '#000000',
      border: '#ffffff',
      focus: '#ffff00',
      error: '#ff8080',
      success: '#80ff80',
      warning: '#ffff80',
      overlay: 'rgba(0,0,0,0.9)'
    }
  },
  {
    id: 'catppuccin',
    label: 'Catppuccin',
    scheme: 'dark',
    tokens: {
      background: '#1e1e2e',
      surface: '#181825',
      elevated: '#313244',
      text: '#cdd6f4',
      textSubtle: '#bac2de',
      muted: '#9399b2',
      accent: '#89b4fa',
      accentText: '#11111b',
      border: '#45475a',
      focus: '#89b4fa',
      error: '#f38ba8',
      success: '#a6e3a1',
      warning: '#f9e2af',
      overlay: 'rgba(24,24,37,0.85)'
    }
  },
  {
    id: 'nord',
    label: 'Nord',
    scheme: 'dark',
    tokens: {
      background: '#2e3440',
      surface: '#3b4252',
      elevated: '#434c5e',
      text: '#eceff4',
      textSubtle: '#d8dee9',
      muted: '#a3abbc',
      accent: '#88c0d0',
      accentText: '#2e3440',
      border: '#4c566a',
      focus: '#8fbcbb',
      error: '#bf616a',
      success: '#a3be8c',
      warning: '#ebcb8b',
      overlay: 'rgba(46,52,64,0.82)'
    }
  },
  {
    id: 'gruvbox',
    label: 'Gruvbox',
    scheme: 'dark',
    tokens: {
      background: '#282828',
      surface: '#32302f',
      elevated: '#3c3836',
      text: '#ebdbb2',
      textSubtle: '#d5c4a1',
      muted: '#a89984',
      accent: '#fabd2f',
      accentText: '#282828',
      border: '#504945',
      focus: '#fe8019',
      error: '#fb4934',
      success: '#b8bb26',
      warning: '#fabd2f',
      overlay: 'rgba(40,40,40,0.84)'
    }
  },
  {
    id: 'tokyo-night',
    label: 'Tokyo Night',
    scheme: 'dark',
    tokens: {
      background: '#1a1b26',
      surface: '#16161e',
      elevated: '#24283b',
      text: '#c0caf5',
      textSubtle: '#a9b1d6',
      muted: '#6c7393',
      accent: '#7aa2f7',
      accentText: '#1a1b26',
      border: '#3b4261',
      focus: '#7dcfff',
      error: '#f7768e',
      success: '#9ece6a',
      warning: '#e0af68',
      overlay: 'rgba(22,22,30,0.86)'
    }
  },
  {
    id: 'rose-pine',
    label: 'Rosé Pine',
    scheme: 'dark',
    tokens: {
      background: '#191724',
      surface: '#1f1d2e',
      elevated: '#26233a',
      text: '#e0def4',
      textSubtle: '#908caa',
      muted: '#6e6a86',
      accent: '#ebbcba',
      accentText: '#191724',
      border: '#403d52',
      focus: '#9ccfd8',
      error: '#eb6f92',
      success: '#31748f',
      warning: '#f6c177',
      overlay: 'rgba(25,23,36,0.86)'
    }
  },
  {
    id: 'dracula',
    label: 'Dracula',
    scheme: 'dark',
    tokens: {
      background: '#282a36',
      surface: '#21222c',
      elevated: '#343746',
      text: '#f8f8f2',
      textSubtle: '#cfd0dc',
      muted: '#8b8fa3',
      accent: '#bd93f9',
      accentText: '#1c1d26',
      border: '#44475a',
      focus: '#8be9fd',
      error: '#ff5555',
      success: '#50fa7b',
      warning: '#f1fa8c',
      overlay: 'rgba(33,34,44,0.86)'
    }
  },
  {
    id: 'solarized',
    label: 'Solarized',
    scheme: 'dark',
    tokens: {
      background: '#002b36',
      surface: '#073642',
      elevated: '#0a4a5a',
      text: '#eee8d5',
      textSubtle: '#93a1a1',
      muted: '#657b83',
      accent: '#268bd2',
      accentText: '#fdf6e3',
      border: '#586e75',
      focus: '#2aa198',
      error: '#dc322f',
      success: '#859900',
      warning: '#b58900',
      overlay: 'rgba(0,43,54,0.86)'
    }
  },
  {
    id: 'everforest',
    label: 'Everforest',
    scheme: 'dark',
    tokens: {
      background: '#2d353b',
      surface: '#343f44',
      elevated: '#3d484d',
      text: '#d3c6aa',
      textSubtle: '#b8ad93',
      muted: '#859289',
      accent: '#a7c080',
      accentText: '#232a2e',
      border: '#4f585e',
      focus: '#83c092',
      error: '#e67e80',
      success: '#a7c080',
      warning: '#dbbc7f',
      overlay: 'rgba(45,53,59,0.86)'
    }
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    scheme: 'light',
    tokens: {
      background: '#fafafa',
      surface: '#ffffff',
      elevated: '#f0f0f0',
      text: '#111111',
      textSubtle: '#555555',
      muted: '#888888',
      accent: '#111111',
      accentText: '#ffffff',
      border: '#c8c8c8',
      focus: '#111111',
      error: '#b00020',
      success: '#1b5e20',
      warning: '#7a4f00',
      overlay: 'rgba(255,255,255,0.75)'
    }
  }
];

export const VISUAL_STYLES = [
  'native',
  'industrial',
  'editorial',
  'swiss',
  'brutalist',
  'terminal',
  'paper',
  'e-ink',
  'glass',
  'bento',
  'bauhaus',
  'monochrome'
];

export const LAYOUTS = ['classic', 'minimal', 'command', 'grid', 'list', 'columns', 'terminal', 'sidebar', 'typography', 'blank'];

export const FONT_PRESETS = {
  system: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  rounded: 'ui-rounded, "SF Pro Rounded", system-ui, "Segoe UI", sans-serif',
  condensed: '"Arial Narrow", "Helvetica Neue", system-ui, sans-serif',
  editorial: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif'
};

export const PATTERNS = ['none', 'dots', 'graph', 'isometric', 'halftone', 'noise', 'geometric', 'topographic'];

/**
 * @param {string} id
 */
export function getPalette(id) {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

/**
 * Resolve effective palette id, honoring system light/dark preference for the
 * Better Start pair and custom mode.
 * @param {any} appearance
 * @param {boolean} prefersDark
 * @returns {string}
 */
export function resolvePaletteId(appearance, prefersDark) {
  const palette = appearance?.palette ?? 'better-start-light';
  const mode = appearance?.themeMode ?? 'system';
  const wantDark = mode === 'dark' || (mode === 'system' && prefersDark);
  const wantLight = mode === 'light' || (mode === 'system' && !prefersDark);
  if (palette === 'better-start-light' || palette === 'better-start-dark') {
    if (mode === 'system') return prefersDark ? 'better-start-dark' : 'better-start-light';
    if (wantDark && palette === 'better-start-light') return 'better-start-dark';
    if (wantLight && palette === 'better-start-dark') return 'better-start-light';
  }
  return getPalette(palette).id;
}

const PATTERN_URLS = {
  dots: (opacity) => `radial-gradient(circle at 1px 1px, rgba(127,127,127,${opacity}) 1px, transparent 1.4px) 0 0 / 22px 22px`,
  graph: (opacity) =>
    `linear-gradient(rgba(127,127,127,${opacity}) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, rgba(127,127,127,${opacity}) 1px, transparent 1px) 0 0 / 24px 24px`,
  isometric: (opacity) =>
    `repeating-linear-gradient(30deg, rgba(127,127,127,${opacity}) 0 1px, transparent 1px 28px), repeating-linear-gradient(150deg, rgba(127,127,127,${opacity}) 0 1px, transparent 1px 28px)`,
  halftone: (opacity) => `radial-gradient(circle, rgba(127,127,127,${opacity}) 0 2px, transparent 2.5px) 0 0 / 14px 14px`,
  noise: (opacity) => `repeating-radial-gradient(circle at 17% 32%, rgba(127,127,127,${opacity}) 0 1px, transparent 2px 9px)`,
  geometric: (opacity) =>
    `conic-gradient(from 45deg at 50% 50%, rgba(127,127,127,${opacity}) 0 25%, transparent 0 50%, rgba(127,127,127,${opacity}) 0 75%, transparent 0) 0 0 / 46px 46px`,
  topographic: (opacity) =>
    `repeating-radial-gradient(ellipse at 30% 40%, transparent 0 12px, rgba(127,127,127,${opacity}) 13px, transparent 14px 26px), repeating-radial-gradient(ellipse at 75% 70%, transparent 0 16px, rgba(127,127,127,${opacity}) 17px, transparent 18px 34px)`
};

/**
 * Get a CSS background-image value for a local pattern. No network.
 * @param {string} pattern
 * @param {number} opacity
 */
export function getPatternImage(pattern, opacity = 0.08) {
  const fn = PATTERN_URLS[/** @type {keyof typeof PATTERN_URLS} */ (pattern)];
  if (!fn) return '';
  const safeOpacity = Math.max(0.01, Math.min(0.6, Number(opacity) || 0.08));
  return fn(safeOpacity);
}

/**
 * Build CSS custom properties for a palette + custom overrides.
 * @param {string} paletteId
 * @param {Record<string, string>} [custom]
 * @returns {Record<string, string>}
 */
export function buildPaletteTokens(paletteId, custom = {}) {
  const palette = getPalette(paletteId);
  const t = palette.tokens;
  /** @type {Record<string, string>} */
  const vars = {
    '--color-background': t.background,
    '--color-surface': t.surface,
    '--color-elevated': t.elevated,
    '--color-text': t.text,
    '--color-text-subtle': t.textSubtle,
    '--color-muted': t.muted,
    '--color-accent': t.accent,
    '--color-accent-text': t.accentText,
    '--color-border': t.border,
    '--color-focus': t.focus,
    '--color-error': t.error,
    '--color-success': t.success,
    '--color-warning': t.warning,
    '--color-overlay': t.overlay
  };
  const map = {
    background: '--color-background',
    surface: '--color-surface',
    text: '--color-text',
    textSubtle: '--color-text-subtle',
    accent: '--color-accent',
    border: '--color-border',
    focus: '--color-focus'
  };
  for (const [key, cssVar] of Object.entries(map)) {
    const value = custom?.[key];
    if (value && /^#[0-9a-f]{3,8}$/i.test(value)) vars[cssVar] = value;
  }
  return vars;
}
