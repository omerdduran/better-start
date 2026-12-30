// @ts-check
import { browserAdapter } from './platform/browser.js';
import { StorageService } from './platform/storage.js';
import { createStore } from './app/store.js';
import { DEFAULT_CONFIG, DEFAULT_LOCAL_DATA } from './core/defaults.js';
import { setLanguage, getLanguage, t, translateError } from './locales/index.js';
import { applyThemeToDocument } from './themes/apply.js';
import { matchesShortcut } from './core/shortcuts.js';
import { exportConfiguration, parseImportText, prepareImport } from './core/config-io.js';
import { deepClone } from './core/utils.js';
import { addWorkspace, restoreDefaultWorkspace } from './core/workspaces.js';
import { WeatherService } from './services/weather.js';
import { cleanupUnusedAssets } from './platform/assets.js';
import { downloadText, pickTextFile } from './platform/download.js';
import { emit, h, icon } from './components/dom.js';
import { CommandPalette } from './components/palette.js';
import { CommandGrid } from './components/command-grid.js';
import { AppBackground } from './components/background.js';
import { WidgetArea } from './components/widget-area.js';
import { collectUsedAssetIds } from './components/settings/sections/layout.js';

void CommandPalette;
void CommandGrid;
void AppBackground;
void WidgetArea;

class BetterStartApp {
  constructor() {
    this.browser = browserAdapter;
    this.service = new StorageService({ raw: this.browser });
    /** @type {any} */
    this.store = null;
    /** @type {any} */
    this.palette = null;
    /** @type {any} */
    this.settingsPanel = null;
    /** @type {Promise<any> | null} */
    this.settingsPanelPromise = null;
    this.appRoot = null;
    /** @type {any} */
    this.background = null;
    /** @type {any} */
    this.widgetArea = null;
    /** @type {any} */
    this.commandGrid = null;
    /** @type {any} */
    this.searchTrigger = null;
    /** @type {any} */
    this.settingsButton = null;
    /** @type {any} */
    this.toastRegion = null;
    this.weatherService = null;
    this.lastLanguage = '';
    this.lastConfigSignature = '';
    this.ready = false;
    this.previewing = false;
  }

  async init() {
    // Initialize storage service first; failures fall back to read-only defaults with a notice.
    try {
      this.store = createStore({ service: this.service });
      await this.store.init();
    } catch (error) {
      if (typeof console !== 'undefined' && console.error) console.error('[Better Start] storage init failed', error);
      this.store = createStore({
        initialConfig: deepClone(DEFAULT_CONFIG),
        initialLocalData: deepClone(DEFAULT_LOCAL_DATA),
        readonly: true,
        initialStatus: {
          backend: 'local',
          syncAvailable: false,
          fallback: false,
          migrated: false,
          recovery: { code: typeof error?.code === 'string' && error.code.startsWith('storage.') ? error.code : 'storage.unavailable' },
          warnings: []
        }
      });
      this.store.init = async () => this.store.getState();
    }

    let managedError = null;
    if (!this.browser.isExtension) {
      const managed = await this.loadManagedConfig();
      if (managed?.error) managedError = managed.error;
      else if (managed?.config) {
        if (managed.readonly) {
          this.store.setManaged(managed.config, {
            localData: managed.localData ?? this.store.getLocalData(),
            readonly: true
          });
        } else {
          try {
            await this.store.replaceConfig(managed.config, managed.localData ?? this.store.getLocalData());
          } catch (error) {
            managedError = translateError(error);
          }
        }
      }
    }

    const initialEffective = this.store.getEffectiveConfig();
    setLanguage(initialEffective.general.language);
    this.lastLanguage = getLanguage();
    this.applyEffectiveAppearance(initialEffective, true);
    this.buildDom();
    this.applyPageChrome(initialEffective);
    this.lastConfigSignature = JSON.stringify(this.store.getConfig());

    this.store.subscribe((state) => this.onStoreChange(state));
    this.bindGlobalEvents();

    if (managedError) this.showToast(managedError, 'error', 6000);
    const status = this.store.getStatus();
    if (status.recovery) {
      this.showToast(translateError({ code: status.recovery.code }), 'error', 6000);
    } else if (status.warnings?.some((w) => w.code === 'storage.migration_sync_failed')) {
      this.showToast(t('settings.privacy.syncUnavailable'), 'error', 6000);
    }

    this.ready = true;
    document.documentElement.dataset.ready = 'true';
    try {
      performance.mark('better-start-ready');
    } catch {
      // ignore
    }
    emit(document, 'bs-ready', {});
  }

  async loadManagedConfig() {
    const meta = document.querySelector('meta[name="better-start-config"]');
    const params = new URLSearchParams(location.search);
    const urlValue = params.get('config') || meta?.getAttribute('content') || '';
    if (!urlValue) return null;
    let url;
    try {
      url = new URL(urlValue, location.href);
    } catch {
      return { error: t('settings.data.importInvalidJson') };
    }
    if (url.origin !== location.origin) {
      return { error: t('validation.url.scheme') };
    }
    try {
      const response = await fetch(url.href, { credentials: 'omit', cache: 'no-store' });
      if (!response.ok) return { error: t('common.error') };
      const text = await response.text();
      const parsed = parseImportText(text);
      const prepared = /** @type {any} */ (prepareImport(parsed));
      if (!prepared.ok) {
        return { error: prepared.errors?.[0] ? translateError(prepared.errors[0]) : t('settings.data.importValidationFailed') };
      }
      const readonlyMeta = document.querySelector('meta[name="better-start-readonly"]');
      const readonlyParam = params.get('readonly');
      const readonly =
        readonlyParam !== null
          ? readonlyParam !== '0' && readonlyParam !== 'false'
          : readonlyMeta
            ? readonlyMeta.getAttribute('content') !== 'false'
            : true;
      return { config: prepared.config, localData: prepared.localData, readonly };
    } catch (error) {
      if (error?.code === 'import.file_too_large') return { error: t('settings.data.importFileTooLarge') };
      return { error: t('settings.data.importInvalidJson') };
    }
  }

  applyEffectiveAppearance(effective = this.store.getEffectiveConfig(), persist = true) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    applyThemeToDocument(effective, { prefersDark, prefersReduced, persist });
  }

  buildDom() {
    const appRoot = document.getElementById('app') ?? document.body;
    this.appRoot = appRoot;
    const effective = this.store.getEffectiveConfig();

    this.background = document.createElement('app-background');
    this.widgetArea = document.createElement('widget-area');
    this.palette = /** @type {any} */ (document.createElement('command-palette'));
    this.commandGrid = /** @type {any} */ (document.createElement('command-grid'));
    this.searchTrigger = h(
      'button',
      { class: 'search-trigger', type: 'button' },
      icon('search', 15),
      h('span', { class: 'trigger-label', text: t('app.searchTrigger') }),
      ' ',
      h('kbd', { text: effective.shortcuts.openPalette })
    );
    this.searchTrigger.addEventListener('click', () => this.palette.open(''));

    const centerStack = h('div', { class: 'center-stack' }, this.searchTrigger, this.commandGrid);
    const main = h('main', { class: 'app-main', attrs: { id: 'mainContent' } }, centerStack);
    this.settingsButton = h(
      'button',
      {
        id: 'settingsButton',
        type: 'button',
        attrs: { 'aria-label': t('app.settingsLabel'), title: t('app.settingsLabel') }
      },
      icon('settings', 18)
    );
    const shell = h('div', { class: 'app-shell' }, this.widgetArea, main, h('footer', { class: 'settings-toggle' }, this.settingsButton));
    this.toastRegion = h('div', { class: 'toast-region', attrs: { 'aria-live': 'polite', 'aria-atomic': 'false' } });
    appRoot.append(this.background, shell, this.palette, this.toastRegion);

    this.background.setStore(this.store);
    this.weatherService = new WeatherService({ storage: this.service });
    this.widgetArea.setStore(this.store, { weather: this.weatherService });
    this.commandGrid.setStore(this.store, this.browser);
    this.palette.setStore(this.store, this.browser, this);
    this.settingsButton.addEventListener('click', async (event) => {
      event.stopPropagation();
      await this.ensureSettingsPanel();
      this.settingsPanel.toggle();
    });
  }

  ensureSettingsPanel() {
    if (this.settingsPanel) return Promise.resolve(this.settingsPanel);
    if (!this.settingsPanelPromise) {
      this.settingsPanelPromise = import('./components/settings/panel.js')
        .then(({ SettingsPanel }) => {
          const panel = new SettingsPanel();
          panel.setStore(this.store, this.browser, this);
          panel.setPreviewHandler((appearance, pending) => this.previewAppearance(appearance, pending));
          this.appRoot?.append(panel);
          this.settingsPanel = panel;
          return panel;
        })
        .catch((error) => {
          this.settingsPanelPromise = null;
          throw error;
        });
    }
    return this.settingsPanelPromise;
  }

  previewAppearance(appearance, pending) {
    if (!appearance) {
      this.previewing = false;
      this.applyEffectiveAppearance(this.store.getEffectiveConfig(), true);
      return;
    }
    this.previewing = Boolean(pending);
    const effective = this.store.getEffectiveConfig();
    effective.appearance = deepClone(appearance);
    this.applyEffectiveAppearance(effective, false);
  }

  onStoreChange(state) {
    const signature = JSON.stringify(state.config);
    if (signature === this.lastConfigSignature) return;
    this.lastConfigSignature = signature;
    const effective = this.store.getEffectiveConfig();
    const lang = setLanguage(effective.general.language);
    const languageChanged = lang !== this.lastLanguage;
    this.lastLanguage = lang;
    this.applyPageChrome(effective);
    if (!this.previewing) this.applyEffectiveAppearance(effective, true);
    if (languageChanged) {
      this.palette?.refreshLabels?.();
      if (this.settingsPanel?.isOpen()) this.settingsPanel.refreshLanguage();
    }
    void state;
  }

  applyPageChrome(effective) {
    document.title = (effective.general.pageTitle || DEFAULT_CONFIG.general.pageTitle).trim() || 'Better Start';
    document.body.classList.toggle('settings-hover-only', effective.general.settingsIconHoverOnly === true);
    if (this.searchTrigger) {
      const shortcut = effective.shortcuts.openPalette;
      const label = t('app.searchTrigger');
      const labelEl = this.searchTrigger.querySelector('.trigger-label');
      if (labelEl) labelEl.textContent = label;
      const kbd = this.searchTrigger.querySelector('kbd');
      if (kbd) kbd.textContent = shortcut;
    }
    if (this.settingsButton) {
      this.settingsButton.setAttribute('aria-label', t('app.settingsLabel'));
      this.settingsButton.setAttribute('title', t('app.settingsLabel'));
    }
  }

  bindGlobalEvents() {
    document.addEventListener('bs-toast', (event) => {
      const detail = /** @type {any} */ (event).detail ?? {};
      if (detail.message) this.showToast(detail.message, detail.tone ?? '', detail.duration);
    });

    document.addEventListener('keydown', (event) => this.onGlobalKeyDown(event));

    document.addEventListener('click', (event) => {
      const effective = this.store.getEffectiveConfig();
      if (effective.appearance.layout !== 'blank') return;
      if (this.palette?.isOpen() || this.settingsPanel?.isOpen()) return;
      const target = /** @type {any} */ (event.target);
      if (target && typeof target.closest === 'function') {
        if (target.closest('command-palette, settings-panel, a, button, input, textarea, select, [contenteditable="true"]')) return;
      }
      this.palette?.open('');
    });

    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    darkQuery.addEventListener('change', () => this.applyEffectiveAppearance(this.store.getEffectiveConfig(), true));
    reduceQuery.addEventListener('change', () => this.applyEffectiveAppearance(this.store.getEffectiveConfig(), true));

    this.browser.permissions?.onRemoved?.((perms) => {
      const removed = new Set(perms?.permissions ?? []);
      if (!removed.has('tabs') && !removed.has('bookmarks')) return;
      const config = this.store.getConfig();
      const updates = {};
      if (removed.has('tabs') && config.privacy.tabSearch) updates.tabSearch = false;
      if (removed.has('bookmarks') && config.privacy.bookmarkSearch) updates.bookmarkSearch = false;
      if (!Object.keys(updates).length || this.store.isReadonly()) return;
      this.store
        .updateConfig((draft) => {
          Object.assign(draft.privacy, updates);
        })
        .catch(() => {});
    });
  }

  onGlobalKeyDown(event) {
    if (event.isComposing || event.defaultPrevented) return;
    if (this.palette?.isOpen() || this.settingsPanel?.isOpen()) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = /** @type {any} */ (path[0] ?? event.target);
    const tag = target?.tagName?.toUpperCase?.() ?? '';
    const editable =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target?.isContentEditable === true ||
      target?.getAttribute?.('role') === 'textbox';
    if (editable) return;

    const config = this.store.getConfig();
    if (matchesShortcut(event, config.shortcuts.openSettings)) {
      event.preventDefault();
      this.openSettings('general').catch(() => {});
      return;
    }
    if (matchesShortcut(event, config.shortcuts.openPalette)) {
      event.preventDefault();
      this.palette.open('');
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length === 1 && event.key !== ' ' && !/[\u0000-\u001f]/.test(event.key)) {
      event.preventDefault();
      this.palette.open(event.key);
    }
  }

  showToast(message, tone = '', duration = null) {
    if (!message || !this.toastRegion) return;
    const toast = h('div', { class: 'toast', text: message, attrs: { role: tone === 'error' ? 'alert' : 'status' }, dataset: { tone } });
    this.toastRegion.append(toast);
    while (this.toastRegion.childElementCount > 3) this.toastRegion.firstElementChild?.remove();
    const timeout = duration ?? (tone === 'error' ? 5000 : 2600);
    setTimeout(() => {
      toast.remove();
    }, timeout);
  }

  async openSettings(section = 'general', options = {}) {
    const panel = await this.ensureSettingsPanel();
    panel.open(section, options);
  }

  async openCommandEditor(key) {
    const panel = await this.ensureSettingsPanel();
    panel.openCommandEditor(key);
  }

  async deleteCommandFromPalette(key) {
    const panel = await this.ensureSettingsPanel();
    const config = this.store.getConfig();
    const command = config.commands.custom[key] ?? null;
    const isBuiltin = !command && !config.commands.deleted.includes(key) ? true : false;
    const confirmed = await panel.confirm({
      title: t('settings.commands.delete'),
      body: command ? t('settings.commands.confirmDelete', { key }) : t('settings.commands.deleteBuiltinConfirm', { key }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!confirmed) return;
    try {
      await this.store.updateConfig((draft) => {
        if (draft.commands.custom[key]) delete draft.commands.custom[key];
        if (isBuiltin || config.commands.custom[key]) {
          const isBuiltinKey = Boolean(
            // Builtin keys are known via registry lookup with deleted removed.
            ['a', 'c', 'd', 'g', 'f', 'u', 't', 'r', 'google', '0', 't-de', 't-fr', 't-es', 'g.i', 'g.p', 'g.n', 'g.s'].includes(key)
          );
          if (isBuiltinKey && !draft.commands.deleted.includes(key)) draft.commands.deleted.push(key);
        }
        draft.commands.order = draft.commands.order.filter((k) => k !== key);
      });
      this.showToast(t('settings.commands.deleted'), 'success');
    } catch (error) {
      this.showToast(translateError(error), 'error');
    }
  }

  async runAction(id, palette) {
    try {
      switch (id) {
        case 'settings':
          await this.openSettings('general');
          break;
        case 'new-command':
          await this.ensureSettingsPanel();
          this.settingsPanel.openNewCommand();
          break;
        case 'export':
          this.exportConfig();
          break;
        case 'import':
          await this.importConfig();
          break;
        case 'help':
          palette?.open('?');
          break;
        case 'reset':
          await this.confirmReset();
          break;
        case 'about':
          await this.openSettings('about');
          break;
        case 'cleanup-assets':
          await this.cleanupAssets();
          break;
        case 'toggle-weather': {
          const config = this.store.getConfig();
          const next = !(config.widgets.weather.enabled && config.privacy.weather);
          if (next && typeof this.browser.permissions?.requestDataCollection === 'function') {
            const consent = await this.browser.permissions.requestDataCollection(['locationInfo']);
            if (!consent.granted) {
              this.showToast(t('settings.privacy.dataConsentDenied'), 'error');
              break;
            }
          }
          await this.store.updateConfig((draft) => {
            draft.widgets.weather.enabled = next;
            draft.privacy.weather = next;
          });
          this.showToast(t('settings.widgets.weather') + ': ' + (next ? t('common.on') : t('common.off')), 'success');
          break;
        }
        case 'workspace-default': {
          await this.store.updateConfig((draft) => {
            if (!draft.workspaces.items.some((w) => w.id === 'default')) restoreDefaultWorkspace(draft);
            draft.workspaces.activeId = 'default';
          });
          this.showToast(t('settings.workspaces.saved'), 'success');
          break;
        }
        default:
          break;
      }
    } catch (error) {
      this.showToast(translateError(error), 'error');
    }
  }

  exportConfig() {
    try {
      const json = exportConfiguration(this.store.getConfig(), this.store.getLocalData(), { includeLocal: false });
      downloadText('better-start-config.json', json);
      this.showToast(t('settings.data.exported'), 'success');
    } catch (error) {
      this.showToast(translateError(error), 'error');
    }
  }

  async importConfig() {
    const file = await pickTextFile({ accept: '.json,application/json', maxBytes: 1024 * 1024 });
    if (!file) return;
    if (file.tooLarge) {
      this.showToast(t('settings.data.importFileTooLarge'), 'error');
      return;
    }
    if (file.error) {
      this.showToast(t('common.error'), 'error');
      return;
    }
    let parsed;
    try {
      parsed = parseImportText(file.text);
    } catch (error) {
      this.showToast(
        error?.code === 'import.file_too_large' ? t('settings.data.importFileTooLarge') : t('settings.data.importInvalidJson'),
        'error'
      );
      return;
    }
    const prepared = /** @type {any} */ (prepareImport(parsed));
    if (!prepared.ok) {
      const first = prepared.errors?.[0];
      this.showToast(
        first ? `${t('settings.data.importValidationFailed')} ${translateError(first)}` : t('settings.data.importValidationFailed'),
        'error',
        6000
      );
      return;
    }
    const panel = await this.ensureSettingsPanel();
    const confirmed = await panel.confirm({
      title: t('settings.data.importConfirmTitle'),
      body: `${t('settings.data.importConfirmBody')}\n\n${prepared.migrated ? t('settings.data.importLegacy') : ''}`.trim(),
      confirmLabel: t('settings.data.importConfirmAction')
    });
    if (!confirmed) return;
    try {
      const result = await this.store.replaceConfig(prepared.config, prepared.localData ?? undefined);
      this.showToast(t('settings.data.importSuccess'), 'success');
      if (result.warnings?.length) this.showToast(t('settings.data.importSanitized'), '', 6000);
    } catch (error) {
      this.showToast(translateError(error), 'error');
    }
  }

  async confirmReset() {
    const panel = await this.ensureSettingsPanel();
    const confirmed = await panel.confirm({
      title: t('settings.data.resetConfirmTitle'),
      body: t('settings.data.resetConfirmBody'),
      confirmLabel: t('settings.data.resetConfirmAction'),
      danger: true
    });
    if (!confirmed) return;
    try {
      await this.store.resetConfig({ includeLocal: false });
      this.showToast(t('settings.data.resetDone'), 'success');
    } catch (error) {
      this.showToast(translateError(error), 'error');
    }
  }

  async cleanupAssets() {
    try {
      const used = collectUsedAssetIds(this.store.getConfig());
      const removed = await cleanupUnusedAssets(used);
      this.showToast(t('settings.data.cleanupAssetsDone', { count: removed }), 'success');
    } catch {
      this.showToast(t('common.error'), 'error');
    }
  }
}

const app = new BetterStartApp();
app.init().catch((error) => {
  if (typeof console !== 'undefined' && console.error) console.error('[Better Start] fatal init error', error);
  const root = document.getElementById('app') ?? document.body;
  const fallback = document.createElement('p');
  fallback.textContent = 'Better Start could not start.';
  fallback.style.color = '#fff';
  root.append(fallback);
});

export { addWorkspace };
