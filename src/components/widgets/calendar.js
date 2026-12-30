// @ts-check
import { t, getLocaleTag, getLanguage } from '../../locales/index.js';
import { daysInMonth, getIsoWeek, msUntilNext } from '../../core/date-utils.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

export class CalendarWidget extends WidgetBase {
  constructor() {
    super();
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth() + 1;
    this.timer = null;
  }

  extraCss() {
    return `
      .cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
      .cal-title { font-weight: 600; font-size: 0.86rem; }
      .cal-nav { display: flex; gap: 4px; }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
      th { font-weight: 500; color: var(--color-text-subtle); font-size: 0.65rem; padding: 2px 0 4px; text-align: center; }
      td { text-align: center; font-size: 0.74rem; height: 24px; color: var(--color-text); border-radius: 6px; }
      td.other { color: var(--color-muted); opacity: 0.45; }
      td.today { font-weight: 700; box-shadow: inset 0 0 0 1.5px var(--color-accent); color: var(--color-accent); }
      th.week, td.week { color: var(--color-muted); font-size: 0.62rem; width: 22px; }
    `;
  }

  firstDayIndex() {
    const setting = this.settings?.firstDay ?? 'locale';
    if (setting === 'monday') return 1;
    if (setting === 'sunday') return 7;
    try {
      const locale = new Intl.Locale(getLocaleTag());
      const info = /** @type {any} */ (locale).getWeekInfo?.() ?? /** @type {any} */ (locale).weekInfo;
      if (info?.firstDay) return info.firstDay;
    } catch {
      // fall through
    }
    const lang = getLanguage();
    return lang === 'en' ? 7 : 1;
  }

  onMount() {
    this.titleEl = h('div', { class: 'cal-title' });
    this.prevBtn = h('button', { type: 'button', class: 'icon-btn', text: '‹', attrs: { 'aria-label': t('widget.calendar.prev') } });
    this.nextBtn = h('button', { type: 'button', class: 'icon-btn', text: '›', attrs: { 'aria-label': t('widget.calendar.next') } });
    this.todayBtn = h('button', { type: 'button', class: 'icon-btn', text: t('widget.calendar.today') });
    this.prevBtn.addEventListener('click', () => this.shiftMonth(-1));
    this.nextBtn.addEventListener('click', () => this.shiftMonth(1));
    this.todayBtn.addEventListener('click', () => this.goToday());
    this.gridHost = h('div');
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.calendar.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.calendar.title') }), this.todayBtn),
      h('div', { class: 'cal-head' }, this.titleEl, h('div', { class: 'cal-nav' }, this.prevBtn, this.nextBtn)),
      this.gridHost
    );
    this.setContent(card);
    this.renderGrid();
    this.scheduleMidnight();
  }

  onConfigure() {
    if (!this.mounted) return;
    this.renderGrid();
  }

  scheduleMidnight() {
    if (this.timer) this.clearManagedTimeout(this.timer);
    this.timer = this.setManagedTimeout(msUntilNext(new Date(), 'day') + 50, () => {
      this.timer = null;
      this.renderGrid();
      this.scheduleMidnight();
    });
  }

  shiftMonth(delta) {
    let month = this.viewMonth + delta;
    let year = this.viewYear;
    while (month < 1) {
      month += 12;
      year -= 1;
    }
    while (month > 12) {
      month -= 12;
      year += 1;
    }
    this.viewMonth = month;
    this.viewYear = year;
    this.renderGrid();
  }

  goToday() {
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth() + 1;
    this.renderGrid();
  }

  renderGrid() {
    if (!this.mounted || !this.gridHost) return;
    const locale = getLocaleTag();
    this.titleEl.textContent = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
      new Date(this.viewYear, this.viewMonth - 1, 1)
    );
    const firstDay = this.firstDayIndex();
    const weekNumbers = this.settings?.weekNumbers === true;
    const totalDays = daysInMonth(this.viewYear, this.viewMonth);
    const firstDate = new Date(this.viewYear, this.viewMonth - 1, 1);
    const firstIsoDay = firstDate.getDay() === 0 ? 7 : firstDate.getDay();
    const leading = (firstIsoDay - firstDay + 7) % 7;
    const today = new Date();
    const isTodayMonth = today.getFullYear() === this.viewYear && today.getMonth() + 1 === this.viewMonth;

    const table = h('table', { attrs: { role: 'grid', 'aria-label': this.titleEl.textContent } });
    const thead = h('thead');
    const headRow = h('tr');
    if (weekNumbers)
      headRow.append(
        h('th', { class: 'week', attrs: { scope: 'col', 'aria-label': t('settings.widgets.weekNumbers') } }, t('widget.calendar.week'))
      );
    const weekdayFormatter = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    // 2024-01-01 is a Monday (ISO day 1). Use that week to format weekday names.
    for (let col = 0; col < 7; col += 1) {
      const isoDay = ((firstDay - 1 + col) % 7) + 1;
      const sample = new Date(2024, 0, isoDay); // Jan 1 2024 is Monday
      headRow.append(h('th', { attrs: { scope: 'col' }, text: weekdayFormatter.format(sample) }));
    }
    thead.append(headRow);
    const tbody = h('tbody');
    let day = 1 - leading;
    while (day <= totalDays) {
      const row = h('tr');
      const rowDate = new Date(this.viewYear, this.viewMonth - 1, day);
      if (weekNumbers) {
        const week = getIsoWeek(rowDate).week;
        row.append(h('th', { class: 'week', attrs: { scope: 'row' }, text: String(week) }));
      }
      for (let col = 0; col < 7; col += 1) {
        if (day < 1 || day > totalDays) {
          row.append(h('td'));
        } else {
          const isToday = isTodayMonth && today.getDate() === day;
          const cell = h(
            'td',
            {
              class: isToday ? 'today' : '',
              attrs: {
                ...(isToday ? { 'aria-current': 'date' } : {}),
                'aria-label': new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(
                  new Date(this.viewYear, this.viewMonth - 1, day)
                )
              }
            },
            h('span', { text: String(day) }),
            isToday ? h('span', { class: 'sr-only', text: ` ${t('widget.calendar.today')}` }) : null
          );
          row.append(cell);
        }
        day += 1;
      }
      tbody.append(row);
    }
    table.append(thead, tbody);
    replaceChildren(this.gridHost, table);
  }
}

if (!customElements.get('calendar-widget')) customElements.define('calendar-widget', CalendarWidget);
