// @ts-check
import { formatDate, getLanguage, getLocaleTag } from '../../locales/index.js';
import { localIsoDate, msUntilNext, parseSecondaryTimezones } from '../../core/date-utils.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export class ClockWidget extends WidgetBase {
  constructor() {
    super();
    this.timer = null;
    this.zones = [];
  }

  extraCss() {
    return `
      :host { pointer-events: auto; }
      .clock { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; padding: 6px 4px; user-select: none; text-align: right; }
      :host([data-layout="minimal"]) .clock, :host([data-layout="command"]) .clock { align-items: center; text-align: center; }
      :host([data-layout="minimal"]) .time { font-size: clamp(3.2rem, 10vw, 6.4rem); letter-spacing: -0.04em; }
      :host([data-layout="typography"]) .clock { align-items: flex-end; }
      :host([data-layout="typography"]) .time { font-size: clamp(2.4rem, 6vw, 4rem); font-weight: 500; letter-spacing: -0.02em; white-space: nowrap; }
      .time { font-size: 1.72rem; font-variant-numeric: tabular-nums; line-height: 1.08; color: var(--color-text); font-weight: 560; letter-spacing: -0.015em; }
      .date { color: var(--color-text-subtle); font-size: 0.78rem; letter-spacing: 0.01em; }
      :host-context(html[data-style='industrial']) .clock { align-items: flex-start; text-align: left; }
      :host-context(html[data-style='industrial']) .time { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; font-size: 1.58rem; }
      :host-context(html[data-style='industrial']) .date { text-transform: uppercase; letter-spacing: 0.09em; font-size: 0.66rem; }
      :host-context(html[data-style='swiss']) .clock { align-items: flex-start; text-align: left; border-left: 4px solid var(--color-accent); padding-left: 10px; }
      :host-context(html[data-style='swiss']) .time { font-weight: 750; font-size: 1.85rem; letter-spacing: -0.03em; }
      :host-context(html[data-style='swiss']) .date { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.66rem; }
      :host-context(html[data-style='editorial']) .time { font-style: italic; font-weight: 500; font-size: 1.85rem; }
      :host-context(html[data-style='editorial']) .date { font-style: italic; }
      :host-context(html[data-style='brutalist']) .time { font-family: ui-monospace, monospace; font-weight: 800; font-size: 1.7rem; }
      :host-context(html[data-style='brutalist']) .date { text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; }
      :host-context(html[data-style='terminal']) .clock { align-items: flex-start; text-align: left; }
      :host-context(html[data-style='terminal']) .time { font-family: ui-monospace, monospace; font-size: 1.62rem; }
      :host-context(html[data-style='terminal']) .date { font-family: ui-monospace, monospace; text-transform: uppercase; font-size: 0.68rem; }
      :host-context(html[data-style='paper']) .time { font-style: italic; font-weight: 520; }
      :host-context(html[data-style='paper']) .date { font-style: italic; color: color-mix(in srgb, var(--color-text-subtle) 78%, #5c4527); }
      :host-context(html[data-style='e-ink']) .time { font-weight: 800; }
      :host-context(html[data-style='bento']) .clock { background: var(--color-surface); border: 1px solid color-mix(in srgb, var(--color-border) 86%, transparent); border-radius: 15px; padding: 10px 13px; box-shadow: 0 5px 18px rgba(0, 0, 0, 0.07); }
      :host-context(html[data-style='bauhaus']) .time { font-weight: 800; }
      :host-context(html[data-style='bauhaus']) .date { text-transform: uppercase; letter-spacing: 0.06em; font-weight: 650; }
      :host-context(html[data-style='monochrome']) .time { font-weight: 800; }
      .secondary { margin-top: 4px; display: flex; flex-direction: column; gap: 2px; align-items: flex-end; }
      :host([data-layout="minimal"]) .secondary, :host([data-layout="command"]) .secondary { align-items: center; }
      .secondary-row { display: flex; gap: 6px; font-size: 0.72rem; color: var(--color-text-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .secondary-label { color: var(--color-muted); }
      .secondary-day { color: var(--color-muted); }
      .analog { display: none; }
      .clock[data-analog="true"] .time { display: none; }
      .clock[data-analog="true"] .analog { display: block; }
      svg.analog { width: 118px; height: 118px; }
      .face { fill: transparent; stroke: var(--color-border); stroke-width: 1.2; }
      .tick { stroke: var(--color-text-subtle); stroke-width: 1; }
      .hand { stroke: var(--color-text); stroke-linecap: round; }
      .hand.hour { stroke-width: 2.6; }
      .hand.minute { stroke-width: 1.8; }
      .hand.second { stroke: var(--color-accent); stroke-width: 1; }
      .center { fill: var(--color-accent); }
    `;
  }

  onMount() {
    this.clockRoot = h('div', { class: 'clock' });
    this.timeEl = h('div', { class: 'time' });
    this.dateEl = h('div', { class: 'date' });
    this.secondaryEl = h('div', { class: 'secondary' });
    this.analogEl = this.buildAnalog();
    this.srTime = h('span', { class: 'sr-only' });
    this.clockRoot.append(this.analogEl, this.timeEl, this.srTime, this.dateEl, this.secondaryEl);
    this.setContent(this.clockRoot);
    this.setupVisibility();
    this.applySettings();
    this.update();
    this.start();
  }

  buildAnalog() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'analog');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');
    const face = document.createElementNS(SVG_NS, 'circle');
    face.setAttribute('class', 'face');
    face.setAttribute('cx', '50');
    face.setAttribute('cy', '50');
    face.setAttribute('r', '46');
    svg.append(face);
    for (let i = 0; i < 12; i += 1) {
      const angle = (i * 30 * Math.PI) / 180;
      const inner = i % 3 === 0 ? 36 : 40;
      const tick = document.createElementNS(SVG_NS, 'line');
      tick.setAttribute('class', 'tick');
      tick.setAttribute('x1', String(50 + Math.sin(angle) * inner));
      tick.setAttribute('y1', String(50 - Math.cos(angle) * inner));
      tick.setAttribute('x2', String(50 + Math.sin(angle) * 44));
      tick.setAttribute('y2', String(50 - Math.cos(angle) * 44));
      svg.append(tick);
    }
    this.hourHand = document.createElementNS(SVG_NS, 'line');
    this.hourHand.setAttribute('class', 'hand hour');
    this.hourHand.setAttribute('x1', '50');
    this.hourHand.setAttribute('y1', '50');
    this.hourHand.setAttribute('x2', '50');
    this.hourHand.setAttribute('y2', '27');
    this.minuteHand = document.createElementNS(SVG_NS, 'line');
    this.minuteHand.setAttribute('class', 'hand minute');
    this.minuteHand.setAttribute('x1', '50');
    this.minuteHand.setAttribute('y1', '50');
    this.minuteHand.setAttribute('x2', '50');
    this.minuteHand.setAttribute('y2', '16');
    this.secondHand = document.createElementNS(SVG_NS, 'line');
    this.secondHand.setAttribute('class', 'hand second');
    this.secondHand.setAttribute('x1', '50');
    this.secondHand.setAttribute('y1', '57');
    this.secondHand.setAttribute('x2', '50');
    this.secondHand.setAttribute('y2', '12');
    const center = document.createElementNS(SVG_NS, 'circle');
    center.setAttribute('class', 'center');
    center.setAttribute('cx', '50');
    center.setAttribute('cy', '50');
    center.setAttribute('r', '2.2');
    svg.append(this.hourHand, this.minuteHand, this.secondHand, center);
    return svg;
  }

  setupVisibility() {
    const onVisibility = () => {
      if (document.hidden) this.stop();
      else {
        this.update();
        this.start();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  applySettings() {
    if (!this.settings) return;
    this.zones = parseSecondaryTimezones(this.settings.secondaryTimezones || '');
    this.clockRoot.dataset.analog = this.settings.analog ? 'true' : 'false';
    this.dateEl.hidden = this.settings.showDate === false;
  }

  onConfigure() {
    if (!this.mounted) return;
    this.applySettings();
    this.stop();
    this.update();
    this.start();
  }

  onUnmount() {
    this.stop();
  }

  stop() {
    if (this.timer) {
      this.clearManagedTimeout(this.timer);
      this.timer = null;
    }
  }

  start() {
    this.stop();
    if (!this.mounted || document.hidden || !this.settings) return;
    const now = new Date();
    const delay = msUntilNext(now, this.settings.showSeconds ? 'second' : 'minute');
    this.timer = this.setManagedTimeout(Math.min(delay, 60000), () => {
      this.timer = null;
      this.update();
      this.start();
    });
  }

  update() {
    if (!this.settings || !this.mounted) return;
    const now = new Date();
    const locale = getLocaleTag();
    /** @type {Intl.DateTimeFormatOptions} */
    const options = {
      hour: '2-digit',
      minute: '2-digit',
      hour12: !this.settings.format24h
    };
    if (this.settings.showSeconds) options.second = '2-digit';
    let timeText;
    try {
      timeText = new Intl.DateTimeFormat(locale, options).format(now);
    } catch {
      timeText = now.toLocaleTimeString();
    }
    this.timeEl.textContent = timeText;
    this.srTime.textContent = timeText;

    this.dateEl.hidden = this.settings.showDate === false;
    if (this.dateEl.hidden === false) {
      const mode = this.settings.dateFormat || 'long';
      if (mode === 'iso') this.dateEl.textContent = localIsoDate(now);
      else if (mode === 'short') {
        this.dateEl.textContent = formatDate(now, { year: '2-digit', month: '2-digit', day: '2-digit' });
      } else if (mode === 'medium') {
        this.dateEl.textContent = formatDate(now, { year: 'numeric', month: 'short', day: 'numeric' });
      } else {
        this.dateEl.textContent = formatDate(now, { weekday: 'long', month: 'long', day: 'numeric' });
      }
    }

    // Analog hands
    const seconds = now.getSeconds() + now.getMilliseconds() / 1000;
    const minutes = now.getMinutes() + seconds / 60;
    const hours = (now.getHours() % 12) + minutes / 60;
    const hourDeg = hours * 30;
    const minDeg = minutes * 6;
    const secDeg = seconds * 6;
    this.hourHand?.setAttribute('transform', `rotate(${hourDeg} 50 50)`);
    this.minuteHand?.setAttribute('transform', `rotate(${minDeg} 50 50)`);
    this.secondHand?.setAttribute('transform', `rotate(${secDeg} 50 50)`);
    if (this.settings.analog) this.secondHand.style.display = this.settings.showSeconds ? '' : 'none';

    // Secondary timezones
    replaceChildren(this.secondaryEl);
    if (this.zones.length) {
      const localKey = localIsoDate(now);
      for (const zone of this.zones) {
        try {
          const time = new Intl.DateTimeFormat(locale, {
            timeZone: zone.timeZone,
            hour: '2-digit',
            minute: '2-digit',
            hour12: !this.settings.format24h
          }).format(now);
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: zone.timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
          }).formatToParts(now);
          const get = (/** @type {string} */ type) => parts.find((p) => p.type === type)?.value ?? '';
          const zoneKey = `${get('year')}-${get('month')}-${get('day')}`;
          const dayLabel =
            zoneKey !== localKey ? new Intl.DateTimeFormat(locale, { timeZone: zone.timeZone, weekday: 'short' }).format(now) : '';
          const row = h(
            'div',
            { class: 'secondary-row' },
            h('span', { class: 'secondary-label', text: zone.label }),
            h('span', { text: time }),
            dayLabel ? h('span', { class: 'secondary-day', text: `· ${dayLabel}` }) : null
          );
          this.secondaryEl.append(row);
        } catch {
          // Ignore invalid timezone values.
        }
      }
    }
  }
}

if (!customElements.get('clock-widget')) customElements.define('clock-widget', ClockWidget);
export { getLanguage };
