// @ts-check
import { SETTINGS_CSS } from '../../styles/settings-css.js';
import { emit, h, icon, replaceChildren } from '../dom.js';
import { t } from '../../locales/index.js';
import { renderGeneral } from './sections/general.js';
import { renderAppearance } from './sections/appearance.js';
import { renderLayout } from './sections/layout.js';
import { renderCommands } from './sections/commands.js';
import { renderSearch } from './sections/search.js';
import { renderWorkspaces } from './sections/workspaces.js';
import { renderWidgets } from './sections/widgets.js';
import { renderKeyboard } from './sections/keyboard.js';
import { renderPrivacy } from './sections/privacy.js';
import { renderData } from './sections/data.js';
import { renderAbout } from './sections/about.js';

const SECTIONS = [
  { id: 'general', titleKey: 'settings.nav.general', render: renderGeneral },
  { id: 'appearance', titleKey: 'settings.nav.appearance', render: renderAppearance },
  { id: 'layout', titleKey: 'settings.nav.layout', render: renderLayout },
  { id: 'commands', titleKey: 'settings.nav.commands', render: renderCommands },
  { id: 'search', titleKey: 'settings.nav.search', render: renderSearch },
  { id: 'workspaces', titleKey: 'settings.nav.workspaces', render: renderWorkspaces },
  { id: 'widgets', titleKey: 'settings.nav.widgets', render: renderWidgets },
  { id: 'keyboard', titleKey: 'settings.nav.keyboard', render: renderKeyboard },
  { id: 'privacy', titleKey: 'settings.nav.privacy', render: renderPrivacy },
  { id: 'data', titleKey: 'settings.nav.data', render: renderData },
  { id: 'about', titleKey: 'settings.nav.about', render: renderAbout }
];

export class SettingsPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.store = null;
    /** @type {any} */
    this.browser = null;
    /** @type {any} */
    this.app = null;
    this.previewHandler = null;
    this.activeSection = 'general';
    this.sectionOptions = {};
    /** @type {Map<string, any>} */
    this.sectionState = new Map();
    /** @type {Array<() => void>} */
    this.activeCleanups = [];
    this.previousFocus = null;
    this.confirmResolver = null;
    this.navButtons = new Map();

    const style = document.createElement('style');
    style.textContent = SETTINGS_CSS;

    this.titleEl = h('h2', { text: t('settings.title') });
    this.searchInput = h('input', {
      type: 'search',
      class: 'text',
      placeholder: t('settings.searchPlaceholder'),
      attrs: { 'aria-label': t('settings.searchPlaceholder') }
    });
    this.closeBtn = h('button', { type: 'button', class: 'close-btn', attrs: { 'aria-label': t('common.close') } }, icon('close', 16));
    this.nav = h('nav', { class: 'nav', attrs: { 'aria-label': t('settings.title') } });
    this.content = h('div', { class: 'content', attrs: { tabindex: '-1' } });
    const header = h('div', { class: 'header' }, this.titleEl, h('div', { class: 'search-wrap' }, this.searchInput), this.closeBtn);
    this.dialog = h(
      'dialog',
      { class: 'settings-dialog', attrs: { 'aria-label': t('settings.title') } },
      header,
      h('div', { class: 'layout' }, this.nav, this.content)
    );

    this.confirmTitle = h('h3');
    this.confirmBody = h('p');
    this.confirmCancel = h('button', { type: 'button', class: 'btn', text: t('common.cancel') });
    this.confirmOk = h('button', { type: 'button', class: 'btn primary', text: t('common.confirm') });
    this.confirmDialog = h(
      'dialog',
      { class: 'confirm-dialog', attrs: { 'aria-modal': 'true' } },
      this.confirmTitle,
      this.confirmBody,
      h('div', { class: 'actions' }, this.confirmCancel, this.confirmOk)
    );
    this.shadowRoot.append(style, this.dialog, this.confirmDialog);

    this.closeBtn.addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.close();
    });
    this.searchInput.addEventListener('input', () => this.applySearchFilter());
    this.confirmCancel.addEventListener('click', () => this.finishConfirm(false));
    this.confirmOk.addEventListener('click', () => this.finishConfirm(true));
    this.confirmDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.finishConfirm(false);
    });
    this.nav.addEventListener('keydown', (event) => this.onNavKeyDown(event));
    this.buildNav();
  }

  setStore(store, browser, app) {
    this.store = store;
    this.browser = browser;
    this.app = app;
  }

  setPreviewHandler(fn) {
    this.previewHandler = fn;
  }

  buildNav() {
    const focusedId = this.navButtons.get(this.activeSection) === this.shadowRoot.activeElement ? this.activeSection : null;
    replaceChildren(this.nav);
    this.navButtons.clear();
    for (const section of SECTIONS) {
      const button = h('button', {
        type: 'button',
        text: t(section.titleKey),
        attrs: { 'data-section': section.id, 'aria-current': section.id === this.activeSection ? 'true' : 'false' }
      });
      button.addEventListener('click', () => this.showSection(section.id));
      this.navButtons.set(section.id, button);
      this.nav.append(button);
    }
    if (focusedId) this.navButtons.get(focusedId)?.focus();
  }

  refreshChrome() {
    this.titleEl.textContent = t('settings.title');
    this.dialog.setAttribute('aria-label', t('settings.title'));
    this.nav.setAttribute('aria-label', t('settings.title'));
    this.searchInput.placeholder = t('settings.searchPlaceholder');
    this.searchInput.setAttribute('aria-label', t('settings.searchPlaceholder'));
    this.closeBtn.setAttribute('aria-label', t('common.close'));
    this.confirmCancel.textContent = t('common.cancel');
    this.buildNav();
  }

  refreshLanguage() {
    this.refreshChrome();
    this.showSection(this.activeSection, {});
  }

  onNavKeyDown(event) {
    const buttons = [...this.navButtons.values()];
    const index = buttons.indexOf(this.shadowRoot.activeElement);
    if (index === -1) return;
    let next = index;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % buttons.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else return;
    event.preventDefault();
    buttons[next].focus();
  }

  isOpen() {
    return this.dialog.open;
  }

  toggle() {
    if (this.dialog.open) this.close();
    else this.open('general');
  }

  open(section = 'general', options = {}) {
    if (!this.store) return;
    if (!this.dialog.open) {
      this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.sectionState.clear();
      this.searchInput.value = '';
      this.dialog.showModal();
      emit(this, 'bs-settings-opened', {});
    }
    this.showSection(section, options);
    if (!options.editKey && !options.newCommand) {
      queueMicrotask(() => {
        const active = this.navButtons.get(this.activeSection);
        if (active && this.dialog.open) active.focus();
      });
    }
  }

  openCommandEditor(key) {
    this.sectionState.set('commands', {
      scope: 'global',
      editing: { key, originalKey: key, isNew: false },
      query: ''
    });
    this.sectionState.delete('appearance');
    if (this.dialog.open) this.showSection('commands', { editKey: key });
    else this.open('commands', { editKey: key });
  }

  openNewCommand(workspaceId) {
    const scope = workspaceId ? 'workspace' : 'global';
    this.sectionState.set('commands', {
      scope,
      editing: { key: '', originalKey: '', isNew: true },
      query: ''
    });
    this.sectionState.delete('appearance');
    if (this.dialog.open) this.showSection('commands', { newCommand: true, workspaceId });
    else this.open('commands', { newCommand: true, workspaceId });
  }

  close() {
    if (!this.dialog.open) return;
    this.runCleanups();
    this.dialog.close();
    this.sectionState.clear();
    this.sectionOptions = {};
    replaceChildren(this.content);
    this.searchInput.value = '';
    if (this.previousFocus && document.contains(this.previousFocus)) this.previousFocus.focus();
    this.previousFocus = null;
    emit(this, 'bs-settings-closed', {});
  }

  runCleanups() {
    for (const fn of this.activeCleanups.splice(0).reverse()) {
      try {
        fn();
      } catch {
        // ignore cleanup failures
      }
    }
  }

  addCleanup(fn) {
    this.activeCleanups.push(fn);
  }

  scrollContentTop() {
    this.content.scrollTop = 0;
  }

  toast(message, tone = '') {
    emit(this, 'bs-toast', { message, tone });
  }

  showSection(id, options = {}) {
    const section = SECTIONS.find((s) => s.id === id) ?? SECTIONS[0];
    const previousScroll = this.activeSection === section.id ? this.content.scrollTop : 0;
    this.runCleanups();
    this.activeSection = section.id;
    this.sectionOptions = options;
    for (const [key, button] of this.navButtons) {
      button.setAttribute('aria-current', key === section.id ? 'true' : 'false');
    }
    replaceChildren(this.content);
    const ctx = {
      store: this.store,
      browser: this.browser,
      panel: this,
      readonly: this.store.isReadonly(),
      sectionOptions: options,
      sectionState: this.sectionState,
      confirm: (opts) => this.confirm(opts),
      toast: (message, tone) => this.toast(message, tone),
      addCleanup: (fn) => this.addCleanup(fn),
      previewAppearance: this.previewHandler ? (appearance, pending) => this.previewHandler(appearance, pending) : undefined
    };
    try {
      const rendered = section.render(ctx);
      if (rendered && rendered.element) {
        this.content.append(rendered.element);
        if (typeof rendered.cleanup === 'function') this.addCleanup(rendered.cleanup);
      } else if (rendered) {
        this.content.append(rendered);
      }
    } catch (error) {
      this.content.append(h('p', { class: 'banner error', text: t('common.error') }));
      if (typeof console !== 'undefined' && console.error) console.error('[Better Start] settings section error', error);
    }
    this.content.scrollTop = previousScroll;
    this.applySearchFilter();
  }

  applySearchFilter() {
    const query = this.searchInput.value.trim().toLowerCase();
    const rows = [...this.content.querySelectorAll('.setting-row')];
    const groups = [...this.content.querySelectorAll('.setting-group')];
    let visibleCount = 0;
    for (const row of rows) {
      const text = (row.textContent ?? '').toLowerCase();
      const match = !query || text.includes(query);
      row.hidden = !match;
      if (match) visibleCount += 1;
    }
    for (const group of groups) {
      if (!query) {
        group.hidden = false;
        continue;
      }
      const groupRows = [...group.querySelectorAll('.setting-row')];
      group.hidden = groupRows.length > 0 && groupRows.every((r) => r.hidden);
    }
    let noMatches = this.content.querySelector('.no-matches');
    if (!noMatches) {
      noMatches = h('p', { class: 'no-matches', hidden: true, text: t('settings.noMatches') });
      this.content.append(noMatches);
    }
    noMatches.hidden = !(query && rows.length > 0 && visibleCount === 0);
  }

  confirm(options) {
    if (this.confirmResolver) this.finishConfirm(false);
    this.confirmTitle.textContent = options.title ?? t('common.confirm');
    this.confirmBody.textContent = options.body ?? '';
    this.confirmOk.textContent = options.confirmLabel ?? t('common.confirm');
    this.confirmCancel.textContent = t('common.cancel');
    this.confirmOk.className = `btn ${options.danger ? 'danger' : 'primary'}`;
    this.confirmDialog.showModal();
    queueMicrotask(() => this.confirmCancel.focus());
    return new Promise((resolve) => {
      this.confirmResolver = resolve;
    });
  }

  finishConfirm(value) {
    if (this.confirmDialog.open) this.confirmDialog.close();
    const resolver = this.confirmResolver;
    this.confirmResolver = null;
    if (resolver) resolver(value);
  }
}

if (!customElements.get('settings-panel')) customElements.define('settings-panel', SettingsPanel);
