// @ts-check
import { t, getLocaleTag } from '../../locales/index.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

function makeId() {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export class CountdownWidget extends WidgetBase {
  constructor() {
    super();
    this.timer = null;
    this.items = [];
    this.lastSignature = '';
  }

  extraCss() {
    return `
      .add-form { display: grid; grid-template-columns: 1fr; gap: 4px; margin-top: 8px; }
      .add-form .row { gap: 4px; }
      ul.items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
      li.item { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; padding: 6px 0; border-bottom: 1px solid color-mix(in srgb, var(--color-border) 60%, transparent); }
      li.item:last-child { border-bottom: 0; }
      .name { font-weight: 550; overflow-wrap: anywhere; }
      .target { font-size: 0.68rem; color: var(--color-text-subtle); }
      .remaining { font-variant-numeric: tabular-nums; font-size: 0.78rem; color: var(--color-accent); white-space: nowrap; }
      .remaining.finished { color: var(--color-text-subtle); }
      .item-actions { display: flex; align-items: center; gap: 6px; }
    `;
  }

  onMount() {
    this.listHost = h('ul', { class: 'items' });
    this.emptyEl = h('p', { class: 'empty', text: t('widget.countdown.empty') });
    this.nameInput = h('input', {
      type: 'text',
      placeholder: t('widget.countdown.name'),
      attrs: { 'aria-label': t('widget.countdown.name'), maxlength: '80' }
    });
    this.targetInput = h('input', { type: 'datetime-local', attrs: { 'aria-label': t('widget.countdown.target') } });
    const addBtn = h('button', { type: 'submit', class: 'primary', text: t('widget.countdown.add') });
    this.form = h('form', { class: 'add-form' }, this.nameInput, this.targetInput, h('div', { class: 'row' }, addBtn));
    this.form.addEventListener('submit', (event) => this.onAdd(event));
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.countdown.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.countdown.title') })),
      this.emptyEl,
      this.listHost,
      this.form
    );
    this.setContent(card);
    this.renderList();
    this.scheduleTick();
    const onVisibility = () => {
      if (document.hidden) this.clearTick();
      else {
        this.updateRemaining();
        this.scheduleTick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  onState(state) {
    const countdowns = state.localData?.countdowns ?? [];
    const signature = JSON.stringify(countdowns);
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      this.items = countdowns;
      this.renderList();
      this.scheduleTick();
    }
  }

  async onAdd(event) {
    event.preventDefault();
    const name = this.nameInput.value.trim();
    const raw = this.targetInput.value;
    if (!name || !raw) return;
    const date = new Date(raw);
    if (!Number.isFinite(date.getTime())) return;
    const item = { id: makeId(), name: name.slice(0, 80), target: date.toISOString() };
    this.nameInput.value = '';
    this.targetInput.value = '';
    try {
      await this.store.updateLocal((draft) => {
        draft.countdowns = [...(draft.countdowns ?? []), item];
      });
    } catch {
      // Validation/storage errors are displayed by the app toast listener.
    }
  }

  async remove(id) {
    try {
      await this.store.updateLocal((draft) => {
        draft.countdowns = (draft.countdowns ?? []).filter((item) => item.id !== id);
      });
    } catch {
      // ignore
    }
  }

  renderList() {
    if (!this.mounted || !this.listHost) return;
    const countdowns = this.store?.getLocalData()?.countdowns ?? [];
    this.items = countdowns;
    this.lastSignature = JSON.stringify(countdowns);
    replaceChildren(this.listHost);
    this.emptyEl.hidden = countdowns.length > 0;
    this.listHost.hidden = countdowns.length === 0;
    const locale = getLocaleTag();
    for (const item of countdowns) {
      const removeBtn = h('button', {
        type: 'button',
        class: 'icon-btn',
        text: '×',
        attrs: { 'aria-label': `${t('common.delete')} ${item.name}` }
      });
      removeBtn.addEventListener('click', () => this.remove(item.id));
      const timeEl = h('span', { class: 'remaining', dataset: { target: item.target } });
      const li = h(
        'li',
        { class: 'item', dataset: { id: item.id } },
        h(
          'div',
          {},
          h('div', { class: 'name', text: item.name }),
          h('div', {
            class: 'target',
            text: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.target))
          })
        ),
        h('div', { class: 'item-actions' }, timeEl, removeBtn)
      );
      this.listHost.append(li);
    }
    this.updateRemaining();
  }

  updateRemaining() {
    if (!this.listHost) return;
    const now = Date.now();
    for (const li of this.listHost.querySelectorAll('li.item')) {
      const target = li.querySelector('.remaining')?.dataset.target ?? '';
      const time = new Date(target).getTime();
      const span = li.querySelector('.remaining');
      if (!span) continue;
      const diff = time - now;
      if (diff <= 0) {
        span.textContent = t('widget.countdown.finished');
        span.classList.add('finished');
      } else {
        span.classList.remove('finished');
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const minutes = Math.floor((diff % 3600000) / 60000);
        const seconds = Math.floor((diff % 60000) / 1000);
        const parts = [];
        if (days) parts.push(`${days}${t('widget.countdown.days')}`);
        parts.push(
          `${hours}${t('widget.countdown.hours')}`,
          `${minutes}${t('widget.countdown.minutes')}`,
          `${seconds}${t('widget.countdown.seconds')}`
        );
        span.textContent = parts.join(' ');
      }
    }
  }

  clearTick() {
    if (this.timer) {
      this.clearManagedTimeout(this.timer);
      this.timer = null;
    }
  }

  scheduleTick() {
    this.clearTick();
    if (!this.mounted || document.hidden) return;
    if (!this.items.length) return;
    this.timer = this.setManagedTimeout(1000, () => {
      this.timer = null;
      this.updateRemaining();
      this.scheduleTick();
    });
  }

  onUnmount() {
    this.clearTick();
  }
}

if (!customElements.get('countdown-widget')) customElements.define('countdown-widget', CountdownWidget);
