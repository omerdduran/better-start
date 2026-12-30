// @ts-check
import { t } from '../../locales/index.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

export class NotesWidget extends WidgetBase {
  constructor() {
    super();
    this.dirty = false;
    this.saveTimer = null;
    this.saving = null;
    this.lastSavedText = '';
  }

  extraCss() {
    return `
      textarea { width: 100%; min-height: 120px; resize: vertical; line-height: 1.45; }
      .status { font-size: 0.65rem; color: var(--color-muted); margin-top: 4px; min-height: 1em; }
      .status.error { color: var(--color-error); }
    `;
  }

  onMount() {
    const initial = this.store.getLocalData()?.notes?.text ?? '';
    this.lastSavedText = initial;
    this.textarea = h('textarea', {
      placeholder: t('widget.notes.placeholder'),
      attrs: { 'aria-label': t('widget.notes.title'), maxlength: '100000', spellcheck: 'true' }
    });
    this.textarea.value = initial;
    this.statusEl = h('div', { class: 'status', attrs: { role: 'status', 'aria-live': 'polite' } });
    this.textarea.addEventListener('input', () => {
      this.dirty = true;
      this.setStatus(t('common.saving'));
      this.scheduleSave();
    });
    this.textarea.addEventListener('blur', () => this.flush());
    const onVisibility = () => {
      if (document.hidden) this.flush();
    };
    const onBeforeUnload = () => this.flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    this.addCleanup(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      this.flush();
    });
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.notes.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.notes.title') })),
      this.textarea,
      this.statusEl
    );
    this.setContent(card);
    this.setStatus(initial ? t('widget.notes.saved') : '');
  }

  setStatus(text, error = false) {
    if (!this.statusEl) return;
    this.statusEl.textContent = text;
    this.statusEl.classList.toggle('error', error);
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, 500);
  }

  async flush() {
    if (!this.dirty || !this.store) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const text = this.textarea.value;
    this.dirty = false;
    this.setStatus(t('common.saving'));
    try {
      await this.store.updateLocal((draft) => {
        draft.notes = { text, updatedAt: Date.now() };
      });
      this.lastSavedText = text;
      if (!this.dirty) this.setStatus(t('widget.notes.saved'));
    } catch (error) {
      this.dirty = true;
      this.setStatus(error?.code === 'storage.quota' ? t('validation.storage.quota') : t('common.error'), true);
    }
  }

  onState(state) {
    const incoming = state.localData?.notes?.text ?? '';
    if (!this.dirty && this.mounted && this.textarea) {
      const editing = this.shadowRoot?.activeElement === this.textarea;
      if (!editing && incoming !== this.textarea.value) {
        this.textarea.value = incoming;
        this.lastSavedText = incoming;
      }
    }
  }

  onUnmount() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }
}

if (!customElements.get('notes-widget')) customElements.define('notes-widget', NotesWidget);
export { replaceChildren };
