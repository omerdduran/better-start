// @ts-check
import { h } from '../dom.js';

export const BASE_WIDGET_CSS = `
* { box-sizing: border-box; }
:host { display: block; color: var(--color-text); font-family: var(--font-family); font-size: 0.86rem; }
button {
  font: inherit; font-size: 0.78rem; color: var(--color-text); background: transparent;
  border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.45);
  padding: 4px 9px; cursor: pointer; min-height: 26px;
}
button:hover { border-color: var(--color-accent); }
button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, a:focus-visible {
  outline: 2px solid var(--color-focus); outline-offset: 2px;
}
button.primary { background: var(--color-accent); color: var(--color-accent-text); border-color: var(--color-accent); }
button.danger { color: var(--color-error); }
button:disabled { opacity: 0.55; cursor: default; }
input[type="text"], input[type="url"], input[type="number"], input[type="datetime-local"], textarea, select {
  font: inherit; font-size: 0.82rem; color: var(--color-text); background: color-mix(in srgb, var(--color-background) 70%, transparent);
  border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.4); padding: 5px 7px; min-width: 0;
}
input::placeholder, textarea::placeholder { color: var(--color-muted); }
.card {
  background: color-mix(in srgb, var(--color-surface) 90%, transparent);
  border: var(--border-width, 1px) solid color-mix(in srgb, var(--color-border) 86%, transparent);
  border-radius: calc(var(--border-radius) * 0.75);
  padding: 12px;
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.05);
  width: 100%;
}
.card-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.card-title { margin: 0; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.07em; color: var(--color-text-subtle); font-weight: 650; }
.muted { color: var(--color-text-subtle); }
.row { display: flex; align-items: center; gap: 6px; }
.stack { display: flex; flex-direction: column; gap: 6px; }
.empty { color: var(--color-text-subtle); font-size: 0.8rem; margin: 4px 0; }
.icon-btn { padding: 3px 6px; min-height: 24px; min-width: 24px; line-height: 1; display: inline-flex; align-items: center; justify-content: center; }

/* Visual style treatment shared by all widgets */
:host-context(html[data-style='industrial']) .card { border-radius: 2px; border-color: color-mix(in srgb, var(--color-text) 24%, transparent); background: var(--color-surface); box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='industrial']) .card-title { font-family: ui-monospace, monospace; letter-spacing: 0.1em; color: var(--color-text); }
:host-context(html[data-style='industrial']) button,
:host-context(html[data-style='industrial']) input[type="text"],
:host-context(html[data-style='industrial']) input[type="url"],
:host-context(html[data-style='industrial']) input[type="number"],
:host-context(html[data-style='industrial']) input[type="datetime-local"],
:host-context(html[data-style='industrial']) textarea,
:host-context(html[data-style='industrial']) select { border-radius: 1px; }
:host-context(html[data-style='swiss']) .card { border-radius: 0; border-color: var(--color-text); border-top: 3px solid var(--color-accent); background: var(--color-surface); box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='swiss']) .card-title { color: var(--color-text); letter-spacing: 0.09em; }
:host-context(html[data-style='swiss']) button,
:host-context(html[data-style='swiss']) input[type="text"],
:host-context(html[data-style='swiss']) input[type="url"],
:host-context(html[data-style='swiss']) input[type="number"],
:host-context(html[data-style='swiss']) input[type="datetime-local"],
:host-context(html[data-style='swiss']) textarea,
:host-context(html[data-style='swiss']) select { border-radius: 0; }
:host-context(html[data-style='editorial']) .card { border-radius: 0; border-width: 0 0 1px; border-color: color-mix(in srgb, var(--color-text) 28%, transparent); background: transparent; box-shadow: none; backdrop-filter: none; padding: 8px 2px; }
:host-context(html[data-style='editorial']) .card-title { font-family: var(--font-family); font-style: italic; text-transform: none; font-size: 0.82rem; letter-spacing: 0; color: var(--color-text); }
:host-context(html[data-style='editorial']) button { border-radius: 0; border-width: 0 0 1px; background: transparent; }
:host-context(html[data-style='brutalist']) .card { border-radius: 0; border-width: 2px; border-color: var(--color-text); background: var(--color-surface); box-shadow: 3px 3px 0 var(--color-text); backdrop-filter: none; }
:host-context(html[data-style='brutalist']) .card-title { color: var(--color-text); font-weight: 800; }
:host-context(html[data-style='brutalist']) button,
:host-context(html[data-style='brutalist']) input[type="text"],
:host-context(html[data-style='brutalist']) input[type="url"],
:host-context(html[data-style='brutalist']) input[type="number"],
:host-context(html[data-style='brutalist']) input[type="datetime-local"],
:host-context(html[data-style='brutalist']) textarea,
:host-context(html[data-style='brutalist']) select { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='brutalist']) button { font-weight: 700; }
:host-context(html[data-style='terminal']) .card { border-radius: 0; border-style: solid; border-color: color-mix(in srgb, var(--color-text) 36%, transparent); background: color-mix(in srgb, var(--color-surface) 35%, transparent); box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='terminal']) .card-title { font-family: ui-monospace, monospace; color: var(--color-accent); }
:host-context(html[data-style='terminal']) .card-title::before { content: '> '; }
:host-context(html[data-style='terminal']) button,
:host-context(html[data-style='terminal']) input[type="text"],
:host-context(html[data-style='terminal']) input[type="url"],
:host-context(html[data-style='terminal']) input[type="number"],
:host-context(html[data-style='terminal']) input[type="datetime-local"],
:host-context(html[data-style='terminal']) textarea,
:host-context(html[data-style='terminal']) select { border-radius: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
:host-context(html[data-style='paper']) .card { border-radius: 4px; border-color: color-mix(in srgb, #7f6848 34%, transparent); background: color-mix(in srgb, #fff8e9 76%, transparent); box-shadow: 0 3px 12px rgba(70, 50, 22, 0.08); }
:host-context(html[data-style='paper']) .card-title { font-family: var(--font-family); font-style: italic; text-transform: none; letter-spacing: 0; font-size: 0.8rem; color: color-mix(in srgb, var(--color-text) 82%, #4d3a21); }
:host-context(html[data-style='paper']) button,
:host-context(html[data-style='paper']) input[type="text"],
:host-context(html[data-style='paper']) input[type="url"],
:host-context(html[data-style='paper']) input[type="number"],
:host-context(html[data-style='paper']) input[type="datetime-local"],
:host-context(html[data-style='paper']) textarea,
:host-context(html[data-style='paper']) select { border-radius: 3px; border-color: color-mix(in srgb, #7f6848 32%, transparent); }
:host-context(html[data-style='e-ink']) .card { border-radius: 0; border-color: var(--color-text); background: transparent; box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='e-ink']) .card-title { color: var(--color-text); }
:host-context(html[data-style='e-ink']) button,
:host-context(html[data-style='e-ink']) input[type="text"],
:host-context(html[data-style='e-ink']) input[type="url"],
:host-context(html[data-style='e-ink']) input[type="number"],
:host-context(html[data-style='e-ink']) input[type="datetime-local"],
:host-context(html[data-style='e-ink']) textarea,
:host-context(html[data-style='e-ink']) select { border-radius: 0; border-color: var(--color-text); background: transparent; box-shadow: none; }
:host-context(html[data-style='e-ink']) button:hover { border-color: var(--color-text); text-decoration: underline; }
:host-context(html[data-style='glass']) .card { border-radius: calc(var(--border-radius) * 1.15); border-color: color-mix(in srgb, #ffffff 34%, var(--color-border)); background: color-mix(in srgb, var(--color-surface) 46%, transparent); backdrop-filter: blur(24px) saturate(145%); box-shadow: 0 10px 34px rgba(0, 0, 0, 0.14), inset 0 1px 0 color-mix(in srgb, #ffffff 38%, transparent); }
:host-context(html[data-style='glass']) button,
:host-context(html[data-style='glass']) input[type="text"],
:host-context(html[data-style='glass']) input[type="url"],
:host-context(html[data-style='glass']) input[type="number"],
:host-context(html[data-style='glass']) input[type="datetime-local"],
:host-context(html[data-style='glass']) textarea,
:host-context(html[data-style='glass']) select { border-radius: 999px; background: color-mix(in srgb, var(--color-surface) 50%, transparent); }
@media (prefers-reduced-transparency: reduce) {
  :host-context(html[data-style='glass']) .card { background: var(--color-surface); backdrop-filter: none; }
}
:host-context(html[data-style='bento']) .card { border-radius: 15px; border-color: color-mix(in srgb, var(--color-border) 86%, transparent); background: var(--color-surface); box-shadow: 0 5px 18px rgba(0, 0, 0, 0.07); }
:host-context(html[data-style='bento']) button,
:host-context(html[data-style='bento']) input[type="text"],
:host-context(html[data-style='bento']) input[type="url"],
:host-context(html[data-style='bento']) input[type="number"],
:host-context(html[data-style='bento']) input[type="datetime-local"],
:host-context(html[data-style='bento']) textarea,
:host-context(html[data-style='bento']) select { border-radius: 9px; }
:host-context(html[data-style='bauhaus']) .card { border-radius: 0; border: 2px solid var(--color-text); border-top: 5px solid var(--color-accent); background: var(--color-surface); box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='bauhaus']) .card-title { font-weight: 800; color: var(--color-text); letter-spacing: 0.08em; }
:host-context(html[data-style='bauhaus']) button,
:host-context(html[data-style='bauhaus']) input[type="text"],
:host-context(html[data-style='bauhaus']) input[type="url"],
:host-context(html[data-style='bauhaus']) input[type="number"],
:host-context(html[data-style='bauhaus']) input[type="datetime-local"],
:host-context(html[data-style='bauhaus']) textarea,
:host-context(html[data-style='bauhaus']) select { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='monochrome']) .card { border-radius: 0; border-color: var(--color-text); background: transparent; box-shadow: none; backdrop-filter: none; }
:host-context(html[data-style='monochrome']) .card-title { color: var(--color-text); }
:host-context(html[data-style='monochrome']) button,
:host-context(html[data-style='monochrome']) input[type="text"],
:host-context(html[data-style='monochrome']) input[type="url"],
:host-context(html[data-style='monochrome']) input[type="number"],
:host-context(html[data-style='monochrome']) input[type="datetime-local"],
:host-context(html[data-style='monochrome']) textarea,
:host-context(html[data-style='monochrome']) select { border-radius: 0; border-color: var(--color-text); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

export class WidgetBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.ctx = null;
    /** @type {any} */
    this.settings = null;
    /** @type {any} */
    this.effective = null;
    /** @type {any} */
    this.store = null;
    /** @type {any} */
    this.services = null;
    this.mounted = false;
    this.unsubscribe = null;
    /** @type {Array<() => void>} */
    this.cleanups = [];
    /** @type {Set<ReturnType<typeof setTimeout>>} */
    this.timers = new Set();
    this.lastSettingsSignature = '';
  }

  /**
   * @param {{ store: any, id: string, settings: any, effective: any, services?: any }} ctx
   */
  configure(ctx) {
    const signature = JSON.stringify(ctx.settings);
    const changed = signature !== this.lastSettingsSignature;
    this.lastSettingsSignature = signature;
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.effective = ctx.effective;
    this.store = ctx.store;
    this.services = ctx.services ?? {};
    if (this.effective?.appearance?.layout) this.dataset.layout = this.effective.appearance.layout;
    if (this.mounted && changed) {
      this.onConfigure?.();
    } else if (this.mounted) {
      this.onEffectiveChange?.();
    }
  }

  connectedCallback() {
    if (this.mounted) return;
    this.mounted = true;
    this.setupShadow();
    this.onMount();
    if (this.store) {
      this.unsubscribe = this.store.subscribe((/** @type {any} */ state) => {
        if (this.mounted) this.onState(state);
      });
    }
  }

  disconnectedCallback() {
    this.mounted = false;
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    this.onUnmount?.();
  }

  setupShadow() {
    if (this.shadowRoot.querySelector('style[data-base]')) return;
    const style = document.createElement('style');
    style.dataset.base = 'true';
    style.textContent = BASE_WIDGET_CSS + (this.extraCss?.() ?? '');
    this.shadowRoot.prepend(style);
  }

  /**
   * @param {() => void} fn
   */
  addCleanup(fn) {
    this.cleanups.push(fn);
  }

  /**
   * @param {number} ms
   * @param {() => void} fn
   */
  setManagedTimeout(ms, fn) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (this.mounted) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  /**
   * @param {ReturnType<typeof setTimeout> | null} id
   */
  clearManagedTimeout(id) {
    if (id) {
      clearTimeout(id);
      this.timers.delete(id);
    }
  }

  /**
   * @param {...any} nodes
   */
  setContent(...nodes) {
    while (this.shadowRoot.lastChild && this.shadowRoot.lastChild.nodeName !== 'STYLE') {
      this.shadowRoot.removeChild(this.shadowRoot.lastChild);
    }
    // Remove only content after style elements.
    for (const child of [...this.shadowRoot.children]) {
      if (child.tagName !== 'STYLE') child.remove();
    }
    for (const node of nodes) {
      if (node) this.shadowRoot.append(node);
    }
  }

  // Lifecycle hooks implemented by subclasses.
  extraCss() {
    return '';
  }
  onMount() {}
  onConfigure() {}
  onEffectiveChange() {}
  onState(/** @type {any} */ _state) {}
  onUnmount() {}
}

export { h };
