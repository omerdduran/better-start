// @ts-check
import { t } from '../../locales/index.js';
import { formatDuration } from '../../core/date-utils.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

function formatStopwatch(ms) {
  const safe = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const tenths = Math.floor((safe % 1000) / 100);
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${hours ? `${pad(hours)}:` : ''}${pad(minutes)}:${pad(seconds)}.${tenths}`;
}

export class StopwatchWidget extends WidgetBase {
  constructor() {
    super();
    this.state = null;
    this.timer = null;
    this.signature = '';
  }

  extraCss() {
    return `
      .time { font-size: 1.75rem; font-variant-numeric: tabular-nums; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; }
      .controls { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 8px; }
      ol.laps { margin: 8px 0 0; padding: 0 0 0 20px; font-size: 0.72rem; color: var(--color-text-subtle); font-variant-numeric: tabular-nums; max-height: 110px; overflow: auto; }
    `;
  }

  onMount() {
    this.timeEl = h('div', { class: 'time', attrs: { role: 'timer' } });
    this.toggleBtn = h('button', { type: 'button', class: 'primary' });
    this.lapBtn = h('button', { type: 'button', text: t('widget.stopwatch.lap') });
    this.resetBtn = h('button', { type: 'button', text: t('widget.stopwatch.reset') });
    this.list = h('ol', { class: 'laps', attrs: { 'aria-label': t('widget.stopwatch.laps') } });
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this.lapBtn.addEventListener('click', () => this.lap());
    this.resetBtn.addEventListener('click', () => this.reset());
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.stopwatch.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.stopwatch.title') })),
      this.timeEl,
      h('div', { class: 'controls' }, this.toggleBtn, this.lapBtn, this.resetBtn),
      this.list
    );
    this.setContent(card);
    this.loadState();
    const onVisibility = () => {
      if (document.hidden) this.clearTimer();
      else {
        this.updateDisplay();
        this.schedule();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
    this.render();
    this.schedule();
  }

  loadState() {
    const stored = this.store.getLocalData()?.stopwatch ?? {};
    this.state = {
      running: stored.running === true,
      startedAt: Number(stored.startedAt) || 0,
      elapsedMs: typeof stored.elapsedMs === 'number' ? stored.elapsedMs : 0,
      laps: Array.isArray(stored.laps) ? stored.laps.slice(0, 100) : []
    };
    this.signature = JSON.stringify(this.state);
  }

  onState(state) {
    const incoming = state.localData?.stopwatch ?? {};
    const sig = JSON.stringify(incoming);
    if (sig !== this.signature) {
      this.loadState();
      this.render();
      this.schedule();
    }
  }

  currentElapsed() {
    if (!this.state) return 0;
    return this.state.elapsedMs + (this.state.running ? Math.max(0, Date.now() - this.state.startedAt) : 0);
  }

  async persist(patch) {
    await this.store.updateLocal((draft) => {
      draft.stopwatch = { ...draft.stopwatch, ...patch };
    });
  }

  async toggle() {
    if (this.state.running) {
      const elapsed = this.currentElapsed();
      this.state = { ...this.state, running: false, startedAt: 0, elapsedMs: elapsed };
      this.signature = JSON.stringify(this.state);
      await this.persist({ running: false, startedAt: 0, elapsedMs: elapsed });
    } else {
      this.state = { ...this.state, running: true, startedAt: Date.now() };
      this.signature = JSON.stringify(this.state);
      await this.persist({ running: true, startedAt: this.state.startedAt });
    }
    this.render();
    this.schedule();
  }

  async lap() {
    if (!this.state.running) return;
    const laps = [...this.state.laps, this.currentElapsed()].slice(0, 100);
    this.state = { ...this.state, laps };
    this.signature = JSON.stringify(this.state);
    await this.persist({ laps });
    this.render();
  }

  async reset() {
    this.state = { running: false, startedAt: 0, elapsedMs: 0, laps: [] };
    this.signature = JSON.stringify(this.state);
    await this.persist({ running: false, startedAt: 0, elapsedMs: 0, laps: [] });
    this.render();
    this.schedule();
  }

  clearTimer() {
    if (this.timer) {
      this.clearManagedTimeout(this.timer);
      this.timer = null;
    }
  }

  schedule() {
    this.clearTimer();
    if (!this.mounted || document.hidden || !this.state?.running) return;
    this.timer = this.setManagedTimeout(100, () => {
      this.timer = null;
      this.updateDisplay();
      this.schedule();
    });
  }

  render() {
    if (!this.mounted || !this.timeEl || !this.state) return;
    this.toggleBtn.textContent = this.state.running ? t('widget.stopwatch.pause') : t('widget.stopwatch.start');
    this.lapBtn.disabled = !this.state.running;
    this.updateDisplay();
    replaceChildren(this.list);
    this.list.hidden = this.state.laps.length === 0;
    this.state.laps.forEach((lap, index) => {
      this.list.append(h('li', { text: `#${index + 1} ${formatStopwatch(lap)}` }));
    });
  }

  updateDisplay() {
    this.timeEl.textContent = formatStopwatch(this.currentElapsed());
  }

  onUnmount() {
    this.clearTimer();
  }
}

export class TimerWidget extends WidgetBase {
  constructor() {
    super();
    this.state = null;
    this.timer = null;
    this.signature = '';
    this.lastDuration = 0;
  }

  extraCss() {
    return `
      .time { font-size: 1.75rem; font-variant-numeric: tabular-nums; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; }
      .time.finished { color: var(--color-accent); }
      .inputs { display: flex; gap: 5px; align-items: center; margin-top: 6px; font-size: 0.72rem; color: var(--color-text-subtle); }
      .inputs input { width: 58px; }
      .controls { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 8px; }
    `;
  }

  onMount() {
    this.timeEl = h('div', { class: 'time', attrs: { role: 'timer' } });
    this.minutesInput = h('input', {
      type: 'number',
      min: '0',
      max: '1440',
      value: '5',
      attrs: { 'aria-label': t('widget.timer.minutes') }
    });
    this.secondsInput = h('input', { type: 'number', min: '0', max: '59', value: '0', attrs: { 'aria-label': t('widget.timer.seconds') } });
    this.toggleBtn = h('button', { type: 'button', class: 'primary' });
    this.resetBtn = h('button', { type: 'button', text: t('widget.timer.reset') });
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this.resetBtn.addEventListener('click', () => this.reset());
    const onDurationChange = () => this.updateDuration();
    this.minutesInput.addEventListener('change', onDurationChange);
    this.secondsInput.addEventListener('change', onDurationChange);
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.timer.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.timer.title') })),
      this.timeEl,
      h(
        'div',
        { class: 'inputs' },
        this.minutesInput,
        h('span', { text: t('widget.timer.minutes') }),
        this.secondsInput,
        h('span', { text: t('widget.timer.seconds') })
      ),
      h('div', { class: 'controls' }, this.toggleBtn, this.resetBtn)
    );
    this.setContent(card);
    this.loadState();
    this.applyInputs();
    const onVisibility = () => {
      if (document.hidden) this.clearTimer();
      else this.tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
    this.render();
    this.schedule();
  }

  loadState() {
    const stored = this.store.getLocalData()?.timer ?? {};
    const durationMs = typeof stored.durationMs === 'number' && stored.durationMs > 0 ? stored.durationMs : 5 * 60000;
    this.state = {
      running: stored.running === true,
      endsAt: Number(stored.endsAt) || 0,
      remainingMs: typeof stored.remainingMs === 'number' ? stored.remainingMs : durationMs,
      durationMs
    };
    this.signature = JSON.stringify(this.state);
  }

  applyInputs() {
    if (!this.state) return;
    const minutes = Math.floor(this.state.durationMs / 60000);
    const seconds = Math.floor((this.state.durationMs % 60000) / 1000);
    this.minutesInput.value = String(minutes);
    this.secondsInput.value = String(seconds);
    this.lastDuration = this.state.durationMs;
  }

  onConfigure() {
    // No widget-specific settings beyond enabled.
  }

  onState(state) {
    const incoming = state.localData?.timer ?? {};
    const sig = JSON.stringify(incoming);
    if (sig !== this.signature) {
      const previousDuration = this.state?.durationMs;
      this.loadState();
      if (this.state.durationMs !== previousDuration) this.applyInputs();
      this.render();
      this.schedule();
    }
  }

  remaining() {
    if (!this.state) return 0;
    if (this.state.running) return Math.max(0, this.state.endsAt - Date.now());
    return Math.max(0, this.state.remainingMs);
  }

  async persist(patch) {
    await this.store.updateLocal((draft) => {
      draft.timer = { ...draft.timer, ...patch };
    });
  }

  async updateDuration() {
    if (this.state.running) return;
    const minutes = Math.max(0, Math.min(1440, Math.floor(Number(this.minutesInput.value) || 0)));
    const seconds = Math.max(0, Math.min(59, Math.floor(Number(this.secondsInput.value) || 0)));
    const durationMs = Math.max(1000, (minutes * 60 + seconds) * 1000);
    this.minutesInput.value = String(minutes);
    this.secondsInput.value = String(seconds);
    this.lastDuration = durationMs;
    this.state = { ...this.state, durationMs, remainingMs: durationMs, running: false, endsAt: 0 };
    this.signature = JSON.stringify(this.state);
    await this.persist({ durationMs, remainingMs: durationMs, running: false, endsAt: 0 });
    this.render();
  }

  async toggle() {
    if (this.state.running) {
      const remaining = this.remaining();
      this.state = { ...this.state, running: false, endsAt: 0, remainingMs: remaining };
      this.signature = JSON.stringify(this.state);
      await this.persist({ running: false, endsAt: 0, remainingMs: remaining });
    } else {
      let remaining = this.state.remainingMs;
      if (remaining <= 0) remaining = this.state.durationMs;
      const next = { ...this.state, running: true, endsAt: Date.now() + remaining, remainingMs: remaining };
      this.state = next;
      this.signature = JSON.stringify(this.state);
      await this.persist({ running: true, endsAt: next.endsAt, remainingMs: remaining });
    }
    this.render();
    this.schedule();
  }

  async reset() {
    const remaining = this.state.durationMs;
    this.state = { ...this.state, running: false, endsAt: 0, remainingMs: remaining };
    this.signature = JSON.stringify(this.state);
    await this.persist({ running: false, endsAt: 0, remainingMs: remaining });
    this.render();
  }

  async complete() {
    this.state = { ...this.state, running: false, endsAt: 0, remainingMs: 0 };
    this.signature = JSON.stringify(this.state);
    try {
      await this.persist({ running: false, endsAt: 0, remainingMs: 0 });
    } catch {
      // keep UI state
    }
    this.render();
  }

  clearTimer() {
    if (this.timer) {
      this.clearManagedTimeout(this.timer);
      this.timer = null;
    }
  }

  schedule() {
    this.clearTimer();
    if (!this.mounted || document.hidden || !this.state?.running) return;
    const remaining = this.remaining();
    if (remaining <= 0) {
      this.complete();
      return;
    }
    this.timer = this.setManagedTimeout(Math.min(remaining, 500), () => {
      this.timer = null;
      if (this.remaining() <= 0) this.complete();
      else {
        this.updateDisplay();
        this.schedule();
      }
    });
  }

  tick() {
    if (!this.state) return;
    if (this.state.running && this.remaining() <= 0) this.complete();
    else {
      this.updateDisplay();
      this.schedule();
    }
  }

  render() {
    if (!this.mounted || !this.timeEl || !this.state) return;
    this.minutesInput.disabled = this.state.running;
    this.secondsInput.disabled = this.state.running;
    this.toggleBtn.textContent = this.state.running
      ? t('widget.timer.pause')
      : this.state.remainingMs > 0 && this.state.remainingMs < this.state.durationMs
        ? t('widget.pomodoro.resume')
        : t('widget.timer.start');
    this.updateDisplay();
  }

  updateDisplay() {
    const remaining = this.remaining();
    const finished = !this.state.running && remaining === 0;
    this.timeEl.classList.toggle('finished', finished);
    this.timeEl.textContent = finished ? t('widget.timer.finished') : formatDuration(remaining, { hours: remaining >= 3600000 });
  }

  onUnmount() {
    this.clearTimer();
  }
}

if (!customElements.get('stopwatch-widget')) customElements.define('stopwatch-widget', StopwatchWidget);
if (!customElements.get('timer-widget')) customElements.define('timer-widget', TimerWidget);
