// @ts-check
import { resolveWorkspaceConfig } from '../core/workspaces.js';
import { h, replaceChildren } from './dom.js';
import './widgets/clock.js';

const STYLES = `
:host { position: fixed; inset: 0; z-index: 5; pointer-events: none; }
:host([data-placement="hidden"]) { display: none; }
.corner { position: absolute; top: 14px; display: flex; flex-direction: column; gap: 10px; pointer-events: auto; max-width: min(320px, 42vw); }
.corner.left { left: 16px; }
.corner.right { right: 16px; align-items: flex-end; }
:host([data-layout="minimal"]) .corner.left { display: none; }
:host([data-layout="minimal"]) .corner.right { left: 50%; right: auto; transform: translateX(-50%); top: 14vh; align-items: center; max-width: none; }
:host([data-layout="command"]) .corner.left { display: none; }
:host([data-layout="command"]) .corner.right { right: 20px; top: 16px; }
:host([data-layout="blank"]) .corner, :host([data-layout="blank"]) .dock { display: none; }
.dock { position: absolute; right: 16px; top: 82px; bottom: 62px; width: 280px; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px; pointer-events: auto; padding: 2px 2px 8px; scrollbar-width: thin; }
.dock:empty { display: none; }
:host([data-placement="bottom"]) .dock { top: auto; left: 16px; right: 16px; bottom: 62px; width: auto; max-height: 40vh; flex-direction: row; overflow-x: auto; overflow-y: hidden; align-items: stretch; }
:host([data-placement="bottom"]) .dock > * { flex: 0 0 280px; }
:host([data-placement="side"]) .dock { right: 16px; left: auto; top: 82px; bottom: 62px; width: 300px; flex-direction: column; overflow-x: hidden; overflow-y: auto; }
:host([data-placement="top"]) .dock { top: 16px; bottom: auto; left: 16px; right: 16px; width: auto; max-height: 45vh; flex-direction: row; flex-wrap: wrap; overflow-y: auto; }
:host([data-placement="top"]) .dock > * { flex: 0 1 280px; }
:host([data-layout="minimal"]) .dock, :host([data-layout="command"]) .dock, :host([data-layout="blank"]) .dock { display: none; }
:host([data-layout="sidebar"]) .dock { right: 16px; top: 82px; }
@media (min-width: 1000px) {
  body.bs-has-dock { --bs-dock-offset: 312px; }
}
@media (max-width: 999px) {
  .corner { top: 10px; max-width: 44vw; }
  .corner.left { left: 10px; }
  .corner.right { right: 10px; }
  .dock { right: 10px; left: 10px; width: auto; top: auto; bottom: 58px; max-height: 38vh; flex-direction: row; overflow-x: auto; overflow-y: hidden; align-items: stretch; }
  .dock > * { flex: 0 0 min(260px, 82vw); }
  :host([data-placement="top"]) .dock { top: 10px; bottom: auto; }
}
`;

const WIDGET_DEFS = [
  { id: 'clock', tag: 'clock-widget', slot: 'right' },
  { id: 'weather', tag: 'weather-widget', slot: 'left' },
  { id: 'sunrise', tag: 'sunrise-widget', slot: 'left' },
  { id: 'calendar', tag: 'calendar-widget', slot: 'dock' },
  { id: 'countdown', tag: 'countdown-widget', slot: 'dock' },
  { id: 'notes', tag: 'notes-widget', slot: 'dock' },
  { id: 'pomodoro', tag: 'pomodoro-widget', slot: 'dock' },
  { id: 'todo', tag: 'todo-widget', slot: 'dock' },
  { id: 'stopwatch', tag: 'stopwatch-widget', slot: 'dock' },
  { id: 'timer', tag: 'timer-widget', slot: 'dock' },
  { id: 'yearProgress', tag: 'year-progress-widget', slot: 'dock' },
  { id: 'weekNumber', tag: 'week-number-widget', slot: 'dock' },
  { id: 'readingList', tag: 'reading-list-widget', slot: 'dock' },
  { id: 'sunrise', tag: 'sunrise-widget', slot: 'left' }
];

const IMPORTERS = {
  weather: () => import('./widgets/weather.js'),
  calendar: () => import('./widgets/calendar.js'),
  countdown: () => import('./widgets/countdown.js'),
  notes: () => import('./widgets/notes.js'),
  pomodoro: () => import('./widgets/pomodoro.js'),
  todo: () => import('./widgets/todo.js'),
  stopwatch: () => import('./widgets/timers.js'),
  timer: () => import('./widgets/timers.js'),
  yearProgress: () => import('./widgets/misc.js'),
  weekNumber: () => import('./widgets/misc.js'),
  readingList: () => import('./widgets/misc.js'),
  sunrise: () => import('./widgets/misc.js')
};
/** @type {Map<string, Promise<any>>} */
const importerCache = new Map();

function loadWidgetModule(id) {
  const importer = IMPORTERS[id];
  if (!importer) return Promise.resolve();
  if (!importerCache.has(id)) importerCache.set(id, importer());
  return importerCache.get(id);
}

// Deduplicate sunrise definition (clock/weather corners, others dock).
const DEFS = WIDGET_DEFS.filter((def, index, list) => list.findIndex((d) => d.id === def.id) === index);

export class WidgetArea extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.store = null;
    /** @type {Map<string, HTMLElement>} */
    this.widgets = new Map();
    this.unsubscribe = null;
    this.lastSignature = '';
    this.services = {};
    this.configureToken = 0;

    const style = document.createElement('style');
    style.textContent = STYLES;
    this.leftSlot = h('div', { class: 'corner left' });
    this.rightSlot = h('div', { class: 'corner right' });
    this.dockSlot = h('div', { class: 'dock' });
    this.shadowRoot.append(style, this.leftSlot, this.rightSlot, this.dockSlot);
  }

  disconnectedCallback() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    document.body.classList.remove('bs-has-dock');
  }

  setStore(store, services = {}) {
    this.store = store;
    this.services = services;
    this.configure(true);
    this.unsubscribe = store.subscribe((state) => {
      const signature = this.signatureFor(state.config);
      if (signature !== this.lastSignature) this.configure(false);
    });
  }

  signatureFor(config) {
    const effective = resolveWorkspaceConfig(config);
    return JSON.stringify({
      widgets: effective.widgets,
      weatherPrivacy: effective.privacy.weather,
      layout: effective.appearance.layout,
      placement: effective.appearance.layoutConfig.widgetsPlacement,
      language: effective.general.language,
      activeWorkspace: config.workspaces.activeId
    });
  }

  async configure(force) {
    if (!this.store) return;
    const token = ++this.configureToken;
    const state = this.store.getState();
    const effective = resolveWorkspaceConfig(state.config);
    const layout = effective.appearance.layout;
    const placement = effective.appearance.layoutConfig.widgetsPlacement || 'auto';
    this.lastSignature = this.signatureFor(state.config);
    this.dataset.layout = layout;
    this.dataset.placement = placement;

    const allowed = this.allowedWidgets(layout);
    const activeIds = new Set();
    for (const def of DEFS) {
      const enabled = allowed.has(def.id) && effective.widgets[def.id]?.enabled === true;
      if (enabled) activeIds.add(def.id);
    }
    for (const [id, el] of this.widgets) {
      if (!activeIds.has(id)) {
        // Widget classes may define a domain method named remove(id); do not
        // invoke el.remove() here. Detach via the DOM parent explicitly.
        if (el.parentNode) el.parentNode.removeChild(el);
        else HTMLElement.prototype.remove.call(el);
        this.widgets.delete(id);
      }
    }
    // Create or update in stable order. Optional widget modules load lazily.
    for (const def of DEFS) {
      if (!activeIds.has(def.id)) continue;
      let el = this.widgets.get(def.id);
      if (!el) {
        if (!customElements.get(def.tag)) {
          await loadWidgetModule(def.id);
          if (token !== this.configureToken) return;
        }
        if (!customElements.get(def.tag)) continue;
        el = document.createElement(def.tag);
        el.setAttribute('data-widget', def.id);
        this.widgets.set(def.id, el);
      }
      const ctx = {
        store: this.store,
        id: def.id,
        settings: effective.widgets[def.id],
        effective,
        services: this.services
      };
      if (typeof (/** @type {any} */ (el).configure) === 'function') {
        /** @type {any} */ (el).configure(ctx);
      }
      const slot = def.slot === 'left' ? this.leftSlot : def.slot === 'right' ? this.rightSlot : this.dockSlot;
      if (el.parentElement !== slot) slot.append(el);
    }
    document.body.classList.toggle('bs-has-dock', this.dockSlot.childElementCount > 0);
    this.leftSlot.hidden = this.leftSlot.childElementCount === 0;
    this.rightSlot.hidden = this.rightSlot.childElementCount === 0;
    this.dockSlot.hidden = this.dockSlot.childElementCount === 0;
    void force;
  }

  allowedWidgets(layout) {
    const all = DEFS.map((d) => d.id);
    if (layout === 'blank') return new Set();
    if (layout === 'minimal') return new Set(['clock']);
    if (layout === 'command') return new Set(['clock']);
    return new Set(all);
  }
}

if (!customElements.get('widget-area')) customElements.define('widget-area', WidgetArea);
export { replaceChildren };
