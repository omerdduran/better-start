// @ts-check
import { deepFreeze } from './utils.js';

export const APP_VERSION = '2.0.0';
export const SCHEMA_VERSION = 2;

export const SEARCH_ENGINES = deepFreeze({
  duckduckgo: { name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q={}' },
  google: { name: 'Google', template: 'https://www.google.com/search?q={}' },
  bing: { name: 'Bing', template: 'https://www.bing.com/search?q={}' },
  yahoo: { name: 'Yahoo', template: 'https://search.yahoo.com/search?p={}' },
  brave: { name: 'Brave', template: 'https://search.brave.com/search?q={}' },
  ecosia: { name: 'Ecosia', template: 'https://www.ecosia.org/search?q={}' },
  startpage: { name: 'Startpage', template: 'https://www.startpage.com/do/search?q={}' },
  yandex: { name: 'Yandex', template: 'https://yandex.com/search/?text={}' }
});

export const DEFAULT_BANGS = deepFreeze({
  w: { name: 'Wikipedia', template: 'https://en.wikipedia.org/w/index.php?search={}' },
  mdn: { name: 'MDN', template: 'https://developer.mozilla.org/en-US/search?q={}' },
  npm: { name: 'npm', template: 'https://www.npmjs.com/search?q={}' },
  gh: { name: 'GitHub', template: 'https://github.com/search?q={}' }
});

/**
 * Built-in command definitions. Never mutate these objects; use the registry.
 * Legacy visible commands keep their single-key names and URLs.
 */
export const BUILTIN_COMMANDS = deepFreeze([
  { key: 'a', name: 'Chat', url: 'https://chatgpt.com', searchTemplate: '?q={}', category: 'AI' },
  { key: 'c', name: 'Cloud', url: 'https://dash.cloudflare.com', category: 'Tools' },
  { key: 'd', name: 'Drive', url: 'https://drive.google.com/drive/u/0/my-drive', category: 'Work' },
  { key: 'g', name: 'GitHub', url: 'https://github.com', aliases: ['gh'], category: 'Development' },
  { key: 'f', name: 'Figma', url: 'https://figma.com', category: 'Design' },
  { key: 'u', name: 'Udemy', url: 'https://www.udemy.com/home/my-courses/learning/', category: 'Learning' },
  {
    key: 't',
    name: 'Translate',
    url: 'https://www.deepl.com/translator',
    searchTemplate: '#en/tr/{}',
    suggestions: ['t-de', 't-fr', 't-es'],
    category: 'Tools'
  },
  { key: 'r', name: 'Reddit', url: 'https://reddit.com', searchTemplate: '/search/?q={}', category: 'Social' },
  { key: 'google', url: 'https://www.google.com', searchTemplate: '/search?q={}', hidden: true },
  { key: '0', url: 'https://localhost', hidden: true, localhost: true },
  { key: 't-de', url: 'https://www.deepl.com/translator', searchTemplate: '#en/de/{}', hidden: true },
  { key: 't-fr', url: 'https://www.deepl.com/translator', searchTemplate: '#en/fr/{}', hidden: true },
  { key: 't-es', url: 'https://www.deepl.com/translator', searchTemplate: '#en/es/{}', hidden: true },
  { key: 'g.i', name: 'GitHub Issues', url: 'https://github.com/issues', hidden: true, parent: 'g', category: 'Development' },
  { key: 'g.p', name: 'GitHub Pull Requests', url: 'https://github.com/pulls', hidden: true, parent: 'g', category: 'Development' },
  { key: 'g.n', name: 'GitHub Notifications', url: 'https://github.com/notifications', hidden: true, parent: 'g', category: 'Development' },
  { key: 'g.s', name: 'GitHub Stars', url: 'https://github.com/stars', hidden: true, parent: 'g', category: 'Development' }
]);

export const DEFAULT_CONFIG = deepFreeze({
  schemaVersion: SCHEMA_VERSION,
  general: {
    pageTitle: 'Better Start',
    language: 'auto',
    focusPage: true,
    settingsIconHoverOnly: false
  },
  search: {
    engine: 'duckduckgo',
    customEngines: {},
    openInNewTab: true,
    suggestions: true,
    suggestionDelay: 0,
    showPreview: true,
    fuzzySearch: true,
    bangs: { ...DEFAULT_BANGS }
  },
  appearance: {
    themeMode: 'system',
    palette: 'better-start-light',
    visualStyle: 'native',
    layout: 'classic',
    density: 'comfortable',
    motion: 'system',
    fontFamily: 'system',
    fontSize: 16,
    fontWeight: 400,
    letterSpacing: 0,
    borderRadius: 12,
    borderWidth: 1,
    commandSize: 'medium',
    iconSize: 16,
    spacing: 1,
    custom: {
      background: '',
      surface: '',
      text: '',
      textSubtle: '',
      accent: '',
      border: '',
      focus: ''
    },
    layoutConfig: {
      align: 'center',
      columns: 4,
      maxWidth: 960,
      spacing: 16,
      positionX: 50,
      positionY: 50,
      showCommands: true,
      showIcons: true,
      widgetsPlacement: 'auto',
      searchPlacement: 'center'
    },
    background: {
      type: 'solid',
      color: '',
      gradient: '',
      pattern: 'none',
      patternOpacity: 0.08,
      assetId: '',
      lightAssetId: '',
      darkAssetId: '',
      size: 'cover',
      position: 'center',
      blur: 0,
      grain: 0,
      overlay: 0,
      overlayColor: '#000000',
      brightness: 1,
      contrast: 1,
      vignette: false,
      videoMuted: true
    }
  },
  privacy: {
    weather: false,
    geocoding: false,
    remoteSuggestions: false,
    sync: false,
    remoteFavicons: false,
    tabSearch: false,
    bookmarkSearch: false
  },
  commands: {
    custom: {},
    deleted: [],
    order: []
  },
  workspaces: {
    activeId: 'default',
    items: [
      {
        id: 'default',
        name: 'Default',
        icon: '',
        palette: '',
        themeMode: '',
        layout: '',
        background: null,
        layoutConfig: {},
        widgets: {},
        commands: {
          extra: {},
          hidden: [],
          order: [],
          overrides: {}
        }
      }
    ]
  },
  launchGroups: [],
  widgets: {
    clock: {
      enabled: true,
      format24h: false,
      showDate: true,
      showSeconds: false,
      dateFormat: 'long',
      secondaryTimezones: '',
      analog: false
    },
    weather: {
      enabled: false,
      location: '',
      units: 'celsius',
      humidity: true,
      wind: true,
      uv: true,
      forecast: true
    },
    calendar: { enabled: false, firstDay: 'locale', weekNumbers: false },
    countdown: { enabled: false },
    notes: { enabled: false },
    pomodoro: {
      enabled: false,
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakEvery: 4
    },
    todo: { enabled: false },
    stopwatch: { enabled: false },
    timer: { enabled: false },
    yearProgress: { enabled: false },
    weekNumber: { enabled: false },
    readingList: { enabled: false },
    sunrise: { enabled: false, latitude: null, longitude: null }
  },
  shortcuts: {
    openPalette: 'Mod+Shift+K',
    openSettings: 'Mod+Shift+,'
  }
});

export const DEFAULT_LOCAL_DATA = deepFreeze({
  schemaVersion: SCHEMA_VERSION,
  notes: { text: '', updatedAt: 0 },
  todos: [],
  countdowns: [],
  readingList: [],
  pomodoro: { mode: 'focus', running: false, endsAt: 0, remainingMs: 25 * 60 * 1000, completedFocus: 0 },
  stopwatch: { running: false, startedAt: 0, elapsedMs: 0, laps: [] },
  timer: { running: false, endsAt: 0, remainingMs: 5 * 60 * 1000, durationMs: 5 * 60 * 1000 },
  weatherCache: {}
});
