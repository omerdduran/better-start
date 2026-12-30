// @ts-check
import { t, getLocaleTag } from '../../locales/index.js';
import { calculateSunTimes, daysInMonth, getDayOfYear, getIsoWeek, msUntilNext } from '../../core/date-utils.js';
import { validateUrl } from '../../core/url.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

function makeId(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export class YearProgressWidget extends WidgetBase {
  constructor() {
    super();
    this.timer = null;
  }

  extraCss() {
    return `
      .percent { font-size: 1.2rem; font-weight: 600; font-variant-numeric: tabular-nums; }
      .bar { height: 6px; border-radius: 999px; background: color-mix(in srgb, var(--color-text) 10%, transparent); overflow: hidden; margin: 8px 0 6px; }
      .fill { height: 100%; background: var(--color-accent); border-radius: inherit; }
      .muted { font-size: 0.7rem; }
    `;
  }

  onMount() {
    this.percentEl = h('div', { class: 'percent' });
    this.fill = h('div', { class: 'fill' });
    this.bar = h('div', { class: 'bar', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, this.fill);
    this.mutedEl = h('div', { class: 'muted' });
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.yearProgress.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.yearProgress.title') })),
      this.percentEl,
      this.bar,
      this.mutedEl
    );
    this.setContent(card);
    this.update();
    this.schedule();
  }

  schedule() {
    if (this.timer) this.clearManagedTimeout(this.timer);
    this.timer = this.setManagedTimeout(msUntilNext(new Date(), 'day') + 50, () => {
      this.timer = null;
      this.update();
      this.schedule();
    });
  }

  update() {
    if (!this.mounted || !this.percentEl) return;
    const now = new Date();
    const year = now.getFullYear();
    const total = daysInMonth(year, 2) === 29 ? 366 : 365;
    const day = getDayOfYear(now);
    const percent = Math.min(100, (day / total) * 100);
    this.percentEl.textContent = t('widget.yearProgress.percent', { percent: percent.toFixed(1) });
    this.fill.style.width = `${percent}%`;
    this.bar.setAttribute('aria-valuenow', String(Math.round(percent)));
    this.mutedEl.textContent = t('widget.yearProgress.daysLeft', { days: Math.max(0, total - day) });
  }

  onUnmount() {
    if (this.timer) this.clearManagedTimeout(this.timer);
  }
}

export class WeekNumberWidget extends WidgetBase {
  constructor() {
    super();
    this.timer = null;
  }

  extraCss() {
    return `.value { font-size: 1.25rem; font-weight: 600; font-variant-numeric: tabular-nums; }`;
  }

  onMount() {
    this.valueEl = h('div', { class: 'value' });
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.weekNumber.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.weekNumber.title') })),
      this.valueEl
    );
    this.setContent(card);
    this.update();
    this.schedule();
  }

  schedule() {
    if (this.timer) this.clearManagedTimeout(this.timer);
    this.timer = this.setManagedTimeout(msUntilNext(new Date(), 'day') + 50, () => {
      this.timer = null;
      this.update();
      this.schedule();
    });
  }

  update() {
    if (!this.mounted || !this.valueEl) return;
    const { week } = getIsoWeek(new Date());
    this.valueEl.textContent = t('widget.weekNumber.value', { week });
  }

  onUnmount() {
    if (this.timer) this.clearManagedTimeout(this.timer);
  }
}

export class ReadingListWidget extends WidgetBase {
  constructor() {
    super();
    this.signature = '';
  }

  extraCss() {
    return `
      .add-form { display: grid; grid-template-columns: 1fr; gap: 4px; margin-bottom: 8px; }
      ul.items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
      li.item { display: flex; align-items: center; gap: 6px; }
      li.item a { flex: 1; min-width: 0; color: var(--color-text); font-size: 0.8rem; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      li.item a:hover { text-decoration: underline; }
      .error { color: var(--color-error); font-size: 0.68rem; min-height: 1em; }
    `;
  }

  onMount() {
    this.titleInput = h('input', {
      type: 'text',
      placeholder: t('widget.readingList.titlePlaceholder'),
      attrs: { 'aria-label': t('widget.readingList.titlePlaceholder'), maxlength: '200' }
    });
    this.urlInput = h('input', {
      type: 'url',
      placeholder: t('widget.readingList.urlPlaceholder'),
      attrs: { 'aria-label': t('widget.readingList.urlPlaceholder') }
    });
    this.errorEl = h('div', { class: 'error', attrs: { role: 'alert' } });
    const addBtn = h('button', { type: 'submit', class: 'primary', text: t('widget.readingList.add') });
    this.form = h('form', { class: 'add-form' }, this.titleInput, this.urlInput, addBtn, this.errorEl);
    this.form.addEventListener('submit', (event) => this.add(event));
    this.list = h('ul', { class: 'items' });
    this.emptyEl = h('p', { class: 'empty', text: t('widget.readingList.empty') });
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.readingList.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.readingList.title') })),
      this.form,
      this.emptyEl,
      this.list
    );
    this.setContent(card);
    this.renderList();
  }

  onState(state) {
    const items = state.localData?.readingList ?? [];
    const sig = JSON.stringify(items);
    if (sig !== this.signature) this.renderList();
  }

  async add(event) {
    event.preventDefault();
    const rawUrl = this.urlInput.value.trim();
    const checked = validateUrl(rawUrl);
    if (!checked.ok) {
      this.errorEl.textContent = t('validation.url.invalid');
      this.urlInput.setAttribute('aria-invalid', 'true');
      return;
    }
    const title = this.titleInput.value.trim().slice(0, 200) || checked.value;
    const item = { id: makeId('r'), title, url: checked.value, addedAt: Date.now() };
    try {
      await this.store.updateLocal((draft) => {
        draft.readingList = [...(draft.readingList ?? []), item].slice(0, 200);
      });
      this.titleInput.value = '';
      this.urlInput.value = '';
      this.errorEl.textContent = '';
      this.urlInput.removeAttribute('aria-invalid');
    } catch {
      this.errorEl.textContent = t('common.error');
    }
  }

  async remove(id) {
    try {
      await this.store.updateLocal((draft) => {
        draft.readingList = (draft.readingList ?? []).filter((item) => item.id !== id);
      });
    } catch {
      // ignore
    }
  }

  renderList() {
    if (!this.mounted || !this.list) return;
    const items = this.store?.getLocalData()?.readingList ?? [];
    this.signature = JSON.stringify(items);
    replaceChildren(this.list);
    this.emptyEl.hidden = items.length > 0;
    for (const item of items) {
      const removeBtn = h('button', {
        type: 'button',
        class: 'icon-btn',
        text: '×',
        attrs: { 'aria-label': `${t('widget.readingList.remove')}: ${item.title}` }
      });
      removeBtn.addEventListener('click', () => this.remove(item.id));
      let hostname = item.url;
      try {
        hostname = new URL(item.url).hostname;
      } catch {
        // keep url
      }
      this.list.append(
        h(
          'li',
          { class: 'item' },
          h(
            'a',
            { href: item.url, target: '_blank', rel: 'noopener noreferrer', title: `${item.title} — ${item.url}` },
            h('span', { text: item.title }),
            h('span', { class: 'muted', text: ` · ${hostname}` })
          ),
          removeBtn
        )
      );
    }
  }
}

export class SunriseWidget extends WidgetBase {
  constructor() {
    super();
    this.timer = null;
  }

  extraCss() {
    return `
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
      .label { font-size: 0.68rem; color: var(--color-text-subtle); }
      .value { font-size: 1.05rem; font-weight: 550; font-variant-numeric: tabular-nums; }
      .daylight { font-size: 0.7rem; color: var(--color-muted); margin-top: 6px; }
    `;
  }

  onMount() {
    this.content = h('div');
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.sunrise.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.sunrise.title') })),
      this.content
    );
    this.setContent(card);
    this.renderSun();
    this.schedule();
  }

  onConfigure() {
    if (!this.mounted) return;
    this.renderSun();
  }

  onEffectiveChange() {
    if (this.mounted) this.renderSun();
  }

  schedule() {
    if (this.timer) this.clearManagedTimeout(this.timer);
    this.timer = this.setManagedTimeout(msUntilNext(new Date(), 'day') + 50, () => {
      this.timer = null;
      this.renderSun();
      this.schedule();
    });
  }

  renderSun() {
    if (!this.mounted || !this.content) return;
    replaceChildren(this.content);
    const lat = this.settings?.latitude;
    const lon = this.settings?.longitude;
    if (typeof lat !== 'number' || typeof lon !== 'number') {
      this.content.append(h('p', { class: 'empty', text: t('widget.sunrise.missing') }));
      return;
    }
    const now = new Date();
    const result = calculateSunTimes({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      latitude: lat,
      longitude: lon,
      locale: getLocaleTag()
    });
    if (!result) {
      this.content.append(h('p', { class: 'empty', text: t('widget.sunrise.unavailable') }));
      return;
    }
    const hours = Math.floor(result.daylightMinutes / 60);
    const minutes = result.daylightMinutes % 60;
    this.content.append(
      h(
        'div',
        { class: 'grid' },
        h('div', {}, h('div', { class: 'label', text: t('widget.sunrise.sunrise') }), h('div', { class: 'value', text: result.sunrise })),
        h('div', {}, h('div', { class: 'label', text: t('widget.sunrise.sunset') }), h('div', { class: 'value', text: result.sunset }))
      ),
      h('div', { class: 'daylight', text: t('widget.sunrise.daylight', { hours, minutes }) })
    );
  }

  onUnmount() {
    if (this.timer) this.clearManagedTimeout(this.timer);
  }
}

if (!customElements.get('year-progress-widget')) customElements.define('year-progress-widget', YearProgressWidget);
if (!customElements.get('week-number-widget')) customElements.define('week-number-widget', WeekNumberWidget);
if (!customElements.get('reading-list-widget')) customElements.define('reading-list-widget', ReadingListWidget);
if (!customElements.get('sunrise-widget')) customElements.define('sunrise-widget', SunriseWidget);
