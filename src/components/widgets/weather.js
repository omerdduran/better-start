// @ts-check
import { t, getLocaleTag } from '../../locales/index.js';
import { WeatherService, weatherGlyph } from '../../services/weather.js';
import { h, replaceChildren, icon } from '../dom.js';
import { WidgetBase } from './common.js';

export class WeatherWidget extends WidgetBase {
  constructor() {
    super();
    this.service = null;
    this.controller = null;
    this.generation = 0;
    this.refreshTimer = null;
    this.data = null;
    this.error = null;
    this.cached = false;
    this.stale = false;
    this.loading = false;
    this.privacyAllowed = false;
    this.fetchedAt = 0;
  }

  extraCss() {
    return `
      :host { pointer-events: auto; max-width: 240px; }
      .weather { padding: 6px 4px; user-select: none; }
      .main { display: flex; align-items: center; gap: 8px; }
      .glyph { font-size: 1.5rem; line-height: 1; color: var(--color-text); width: 1.6em; text-align: center; }
      .temp { font-size: 1.25rem; font-variant-numeric: tabular-nums; line-height: 1.1; }
      .place { font-size: 0.76rem; color: var(--color-text-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px; }
      .desc { font-size: 0.72rem; color: var(--color-muted); }
      .details { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 4px; font-size: 0.68rem; color: var(--color-text-subtle); }
      .details span { white-space: nowrap; }
      .meta { display: flex; gap: 6px; align-items: center; margin-top: 4px; font-size: 0.65rem; color: var(--color-muted); }
      .meta a, .meta button.link { color: inherit; background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer; font: inherit; }
      .meta button.link:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
      .error { color: var(--color-text-subtle); font-size: 0.75rem; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      details.forecast { margin-top: 5px; font-size: 0.7rem; color: var(--color-text-subtle); }
      details.forecast summary { cursor: pointer; color: var(--color-muted); outline-offset: 2px; }
      details.forecast ul { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
      details.forecast li { display: flex; justify-content: space-between; gap: 10px; }
      .retry { padding: 2px 6px; min-height: 20px; font-size: 0.68rem; }
      :host-context(html[data-style='industrial']) .weather { border-left: 2px solid var(--color-text); padding-left: 8px; }
      :host-context(html[data-style='industrial']) .temp { font-family: ui-monospace, monospace; }
      :host-context(html[data-style='swiss']) .weather { border-left: 4px solid var(--color-accent); padding-left: 10px; }
      :host-context(html[data-style='editorial']) .weather { border-bottom: 1px solid color-mix(in srgb, var(--color-text) 25%, transparent); padding-bottom: 8px; }
      :host-context(html[data-style='editorial']) .place, :host-context(html[data-style='editorial']) .desc { font-style: italic; }
      :host-context(html[data-style='brutalist']) .weather { border: 2px solid var(--color-text); background: var(--color-surface); box-shadow: 3px 3px 0 var(--color-text); padding: 8px; }
      :host-context(html[data-style='terminal']) .weather { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border: 1px dashed color-mix(in srgb, var(--color-text) 35%, transparent); padding: 7px; }
      :host-context(html[data-style='paper']) .weather { font-style: italic; border-bottom: 1px solid color-mix(in srgb, #7f6848 35%, transparent); padding-bottom: 7px; }
      :host-context(html[data-style='e-ink']) .weather { border: 1px solid var(--color-text); padding: 7px; }
      :host-context(html[data-style='glass']) .weather { background: color-mix(in srgb, var(--color-surface) 44%, transparent); border: 1px solid color-mix(in srgb, #ffffff 34%, var(--color-border)); border-radius: calc(var(--border-radius) * 1.1); padding: 9px 11px; backdrop-filter: blur(22px) saturate(140%); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12); }
      :host-context(html[data-style='bento']) .weather { background: var(--color-surface); border: 1px solid color-mix(in srgb, var(--color-border) 86%, transparent); border-radius: 15px; padding: 10px 12px; box-shadow: 0 5px 18px rgba(0, 0, 0, 0.07); }
      :host-context(html[data-style='bauhaus']) .weather { border: 2px solid var(--color-text); border-left: 7px solid var(--color-accent); padding: 8px 10px; }
      :host-context(html[data-style='bauhaus']) .temp { font-weight: 800; }
      :host-context(html[data-style='monochrome']) .weather { border: 1px solid var(--color-text); padding: 7px; }
    `;
  }

  onMount() {
    this.root = h('div', { class: 'weather' });
    this.setContent(this.root);
    this.service = this.services?.weather;
    if (!this.service && this.store?.service) {
      this.service = new WeatherService({ storage: this.store.service });
    }
    this.setupVisibility();
    this.applySettingsAndLoad();
  }

  setupVisibility() {
    const onVisibility = () => {
      if (document.hidden) {
        this.clearRefreshTimer();
      } else if (this.settings && this.privacyAllowed) {
        const age = Date.now() - this.fetchedAt;
        if (!this.data || age >= (this.service?.ttlMs ?? 30 * 60 * 1000)) {
          this.load(true);
        } else {
          this.scheduleRefresh();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  applySettingsAndLoad() {
    if (!this.settings || !this.effective) return;
    const privacyAllowed = this.effective.privacy?.weather === true;
    const changed =
      !this.data ||
      this.lastLocation !== this.settings.location ||
      this.lastUnits !== this.settings.units ||
      this.lastPrivacy !== privacyAllowed;
    this.lastLocation = this.settings.location;
    this.lastUnits = this.settings.units;
    this.lastPrivacy = privacyAllowed;
    this.privacyAllowed = privacyAllowed;
    if (changed) {
      this.data = null;
      this.error = null;
      this.cached = false;
    }
    this.load(false);
  }

  onConfigure() {
    this.applySettingsAndLoad();
  }

  onEffectiveChange() {
    if (!this.settings || !this.effective) return;
    const privacyAllowed = this.effective.privacy?.weather === true;
    if (privacyAllowed !== this.lastPrivacy) {
      this.privacyAllowed = privacyAllowed;
      this.lastPrivacy = privacyAllowed;
      if (!privacyAllowed) {
        this.abort();
        this.data = null;
        this.clearRefreshTimer();
        this.render();
      } else {
        this.load(false);
      }
    }
  }

  onUnmount() {
    this.abort();
    this.clearRefreshTimer();
  }

  abort() {
    this.generation += 1;
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
  }

  clearRefreshTimer() {
    if (this.refreshTimer) {
      this.clearManagedTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  async load(force = false) {
    if (!this.mounted || !this.settings || !this.effective) return;
    this.abort();
    this.clearRefreshTimer();
    if (!this.effective.privacy?.weather) {
      this.loading = false;
      this.render();
      return;
    }
    if (!this.service) {
      this.error = { code: 'weather.unavailable' };
      this.render();
      return;
    }
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    this.loading = true;
    this.error = null;
    if (!this.data) this.render();
    try {
      const result = await this.service.getWeather({
        location: this.settings.location || '',
        units: this.settings.units === 'fahrenheit' ? 'fahrenheit' : 'celsius',
        force,
        signal: controller.signal
      });
      if (generation !== this.generation || !this.mounted || controller.signal.aborted) return;
      this.data = result.data;
      this.cached = result.cached;
      this.stale = result.stale;
      this.fetchedAt = result.fetchedAt;
      this.loading = false;
      this.error = result.error ?? null;
      this.render();
      this.scheduleRefresh();
    } catch (error) {
      if (generation !== this.generation || !this.mounted) return;
      if (error?.code === 'weather.aborted') return;
      this.loading = false;
      this.error = error;
      this.render();
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  scheduleRefresh() {
    this.clearRefreshTimer();
    if (!this.mounted || document.hidden || !this.privacyAllowed || !this.service) return;
    const ttl = this.service.ttlMs ?? 30 * 60 * 1000;
    const delay = Math.max(60000, this.fetchedAt + ttl - Date.now());
    this.refreshTimer = this.setManagedTimeout(delay, () => {
      this.refreshTimer = null;
      this.load(false);
    });
  }

  retry() {
    this.load(true);
  }

  render() {
    if (!this.mounted || !this.root) return;
    replaceChildren(this.root);
    if (!this.settings) return;
    if (!this.effective?.privacy?.weather) {
      this.root.append(h('div', { class: 'error' }, h('span', { text: t('settings.widgets.weatherPrivacyOff') })));
      return;
    }
    if (this.loading && !this.data) {
      this.root.append(h('div', { class: 'error' }, h('span', { text: t('widget.weather.loading') })));
      return;
    }
    if (!this.data) {
      const button = h('button', { class: 'retry', type: 'button', text: t('widget.weather.retry') });
      button.addEventListener('click', () => this.retry());
      this.root.append(
        h(
          'div',
          { class: 'error' },
          h('span', { text: t(this.error?.code === 'weather.invalid_location' ? 'widget.weather.noLocation' : 'widget.weather.error') }),
          button
        )
      );
      return;
    }
    const d = this.data;
    const isF = this.settings.units === 'fahrenheit';
    const temp = isF ? d.tempF : d.tempC;
    const unit = isF ? '°F' : '°C';
    const place = this.settings.location?.trim() || d.locationName || '';
    const main = h(
      'div',
      { class: 'main' },
      h('span', { class: 'glyph', text: weatherGlyph(d.code), attrs: { 'aria-hidden': 'true' } }),
      h(
        'div',
        {},
        h('div', { class: 'temp', text: `${Math.round(Number(temp))}${unit}` }),
        place ? h('div', { class: 'place', text: place, attrs: { title: place } }) : null,
        d.desc ? h('div', { class: 'desc', text: d.desc }) : null
      )
    );
    this.root.append(main);

    const details = h('div', { class: 'details' });
    if (this.settings.humidity && d.humidity !== null) {
      details.append(h('span', { text: t('widget.weather.humidityShort', { value: Math.round(d.humidity) }) }));
    }
    if (this.settings.wind && (isF ? d.windMph : d.windKmph) !== null) {
      const wind = isF ? d.windMph : d.windKmph;
      details.append(h('span', { text: t('widget.weather.windShort', { value: Math.round(Number(wind)), unit: isF ? 'mph' : 'km/h' }) }));
    }
    if (this.settings.uv && d.uvIndex !== null) {
      details.append(h('span', { text: t('widget.weather.uvShort', { value: Math.round(Number(d.uvIndex)) }) }));
    }
    if (details.childElementCount) this.root.append(details);

    if (this.settings.forecast && Array.isArray(d.forecast) && d.forecast.length) {
      const summary = h('summary', { text: t('widget.weather.forecastShort') });
      const detailsEl = h('details', { class: 'forecast' }, summary);
      const list = h('ul');
      for (const day of d.forecast) {
        const date = new Date(`${day.date}T12:00:00`);
        const name = Number.isFinite(date.getTime())
          ? new Intl.DateTimeFormat(getLocaleTag(), { weekday: 'short' }).format(date)
          : day.date;
        const avg = isF ? day.avgF : day.avgC;
        list.append(
          h('li', {}, h('span', { text: `${name} ${weatherGlyph(day.code)}` }), h('span', { text: `${Math.round(Number(avg))}${unit}` }))
        );
      }
      detailsEl.append(list);
      this.root.append(detailsEl);
    }

    const meta = h('div', { class: 'meta' });
    if (this.stale && this.error) {
      meta.append(h('span', { text: t('settings.widgets.weatherCached') }));
    } else if (this.fetchedAt) {
      const time = new Intl.DateTimeFormat(getLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(this.fetchedAt));
      meta.append(h('span', { text: t('widget.weather.updated', { time }) }));
    } else if (this.cached) {
      meta.append(h('span', { text: t('settings.widgets.weatherCached') }));
    }
    if (this.error) {
      const retry = h('button', { class: 'link', type: 'button', text: t('widget.weather.retry') });
      retry.addEventListener('click', () => this.retry());
      meta.append(retry);
    }
    meta.append(h('span', { attrs: { title: t('widget.weather.disclosure') } }, 'wttr.in'));
    this.root.append(meta);
  }
}

if (!customElements.get('weather-widget')) customElements.define('weather-widget', WeatherWidget);
export { icon };
