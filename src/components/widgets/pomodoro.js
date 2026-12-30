// @ts-check
import { t } from '../../locales/index.js';
import { formatDuration } from '../../core/date-utils.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

export class PomodoroWidget extends WidgetBase {
  constructor() {
    super();
    this.state = null;
    this.timer = null;
    this.signature = '';
  }

  extraCss() {
    return `
      .time { font-size: 2rem; font-variant-numeric: tabular-nums; font-weight: 600; letter-spacing: -0.01em; line-height: 1.1; }
      .mode { font-size: 0.78rem; color: var(--color-text-subtle); margin-bottom: 8px; }
      .controls { display: flex; flex-wrap: wrap; gap: 5px; }
      .meta { font-size: 0.68rem; color: var(--color-muted); margin-top: 8px; }
    `;
  }

  durationFor(mode) {
    const s = this.settings ?? {};
    const minutes = mode === 'focus' ? (s.focusMinutes ?? 25) : mode === 'short' ? (s.shortBreakMinutes ?? 5) : (s.longBreakMinutes ?? 15);
    return Math.max(1, Number(minutes)) * 60000;
  }

  modeLabel(mode) {
    return mode === 'focus' ? t('widget.pomodoro.focus') : mode === 'short' ? t('widget.pomodoro.short') : t('widget.pomodoro.long');
  }

  onMount() {
    this.timeEl = h('div', { class: 'time', attrs: { role: 'timer' } });
    this.modeEl = h('div', { class: 'mode' });
    this.metaEl = h('div', { class: 'meta' });
    this.toggleBtn = h('button', { type: 'button', class: 'primary' });
    this.resetBtn = h('button', { type: 'button', text: t('widget.pomodoro.reset') });
    this.skipBtn = h('button', { type: 'button', text: t('widget.pomodoro.skip') });
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this.resetBtn.addEventListener('click', () => this.reset());
    this.skipBtn.addEventListener('click', () => this.skip());
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.pomodoro.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.pomodoro.title') })),
      this.timeEl,
      this.modeEl,
      h('div', { class: 'controls' }, this.toggleBtn, this.resetBtn, this.skipBtn),
      this.metaEl
    );
    this.setContent(card);
    this.loadState();
    const onVisibility = () => {
      if (document.hidden) this.clearTimer();
      else {
        this.tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.addCleanup(() => document.removeEventListener('visibilitychange', onVisibility));
    this.render();
    this.schedule();
  }

  loadState() {
    const stored = this.store.getLocalData()?.pomodoro ?? {};
    const mode = ['focus', 'short', 'long'].includes(stored.mode) ? stored.mode : 'focus';
    const duration = this.durationFor(mode);
    this.state = {
      mode,
      running: stored.running === true,
      endsAt: Number(stored.endsAt) || 0,
      remainingMs: typeof stored.remainingMs === 'number' ? stored.remainingMs : duration,
      completedFocus: Number(stored.completedFocus) || 0
    };
    if (!this.state.running && (this.state.remainingMs <= 0 || this.state.remainingMs > duration)) {
      this.state.remainingMs = duration;
    }
    this.signature = JSON.stringify(this.state);
  }

  onState(state) {
    const incoming = state.localData?.pomodoro ?? {};
    const sig = JSON.stringify(incoming);
    if (sig !== this.signature) {
      this.loadState();
      this.render();
      this.schedule();
    }
  }

  onConfigure() {
    if (!this.mounted || !this.state) return;
    if (!this.state.running) {
      this.state.remainingMs = this.durationFor(this.state.mode);
    }
    this.render();
    this.schedule();
  }

  remaining() {
    if (!this.state) return 0;
    if (this.state.running) return Math.max(0, this.state.endsAt - Date.now());
    return Math.max(0, this.state.remainingMs);
  }

  nextMode(mode) {
    if (mode === 'focus') {
      const completed = this.state.completedFocus + 1;
      const every = Number(this.settings?.longBreakEvery) || 4;
      return completed % every === 0 ? 'long' : 'short';
    }
    return 'focus';
  }

  async persist(patch) {
    await this.store.updateLocal((draft) => {
      draft.pomodoro = { ...draft.pomodoro, ...patch };
    });
  }

  async toggle() {
    if (!this.state) return;
    if (this.state.running) {
      await this.pause();
    } else {
      await this.start();
    }
  }

  async start() {
    let remaining = this.state.remainingMs;
    if (remaining <= 0) remaining = this.durationFor(this.state.mode);
    const next = { ...this.state, running: true, endsAt: Date.now() + remaining, remainingMs: remaining };
    this.state = next;
    this.signature = JSON.stringify(next);
    await this.persist({ running: true, endsAt: next.endsAt, remainingMs: remaining });
    this.render();
    this.schedule();
  }

  async pause() {
    const remaining = this.remaining();
    const next = { ...this.state, running: false, endsAt: 0, remainingMs: remaining };
    this.state = next;
    this.signature = JSON.stringify(next);
    await this.persist({ running: false, endsAt: 0, remainingMs: remaining });
    this.render();
    this.schedule();
  }

  async reset() {
    const remaining = this.durationFor(this.state.mode);
    const next = { ...this.state, running: false, endsAt: 0, remainingMs: remaining };
    this.state = next;
    this.signature = JSON.stringify(next);
    await this.persist({ running: false, endsAt: 0, remainingMs: remaining });
    this.render();
    this.schedule();
  }

  async skip() {
    const nextMode = this.nextMode(this.state.mode);
    const next = { ...this.state, mode: nextMode, running: false, endsAt: 0, remainingMs: this.durationFor(nextMode) };
    this.state = next;
    this.signature = JSON.stringify(next);
    await this.persist({ mode: nextMode, running: false, endsAt: 0, remainingMs: next.remainingMs });
    this.render();
    this.schedule();
  }

  async complete() {
    if (!this.state) return;
    let completedFocus = this.state.completedFocus;
    if (this.state.mode === 'focus') completedFocus += 1;
    const nextMode = this.state.mode === 'focus' ? this.nextMode('focus') : 'focus';
    const next = {
      mode: nextMode,
      running: false,
      endsAt: 0,
      remainingMs: this.durationFor(nextMode),
      completedFocus
    };
    this.state = next;
    this.signature = JSON.stringify(next);
    try {
      await this.persist(next);
    } catch {
      // Keep UI state even if persistence fails.
    }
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
    const remaining = this.remaining();
    if (remaining <= 0) {
      this.complete();
      return;
    }
    const delay = Math.min(remaining, 1000);
    this.timer = this.setManagedTimeout(delay, () => {
      this.timer = null;
      if (this.remaining() <= 0) {
        this.complete();
      } else {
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
    this.updateDisplay();
  }

  updateDisplay() {
    const remaining = this.remaining();
    this.timeEl.textContent = formatDuration(remaining, { hours: remaining >= 3600000 });
    this.modeEl.textContent = this.modeLabel(this.state.mode);
    const duration = this.durationFor(this.state.mode);
    if (this.state.running) this.toggleBtn.textContent = t('widget.pomodoro.pause');
    else if (remaining < duration && remaining > 0) this.toggleBtn.textContent = t('widget.pomodoro.resume');
    else this.toggleBtn.textContent = t('widget.pomodoro.start');
    const next = this.nextMode(this.state.mode);
    this.metaEl.textContent = `${t('widget.pomodoro.sessions', { count: this.state.completedFocus })} · ${t('widget.pomodoro.next', { mode: this.modeLabel(next) })}`;
  }

  onUnmount() {
    this.clearTimer();
  }
}

if (!customElements.get('pomodoro-widget')) customElements.define('pomodoro-widget', PomodoroWidget);
export { replaceChildren };
