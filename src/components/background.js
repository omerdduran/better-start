// @ts-check
import { getPatternImage, resolvePaletteId, getPalette } from '../core/appearance.js';
import { resolveWorkspaceConfig } from '../core/workspaces.js';
import { getAssetBlob } from '../platform/assets.js';
import { t } from '../locales/index.js';
import { emit, h, replaceChildren } from './dom.js';

const STYLES = `
:host { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
.layer { position: absolute; inset: 0; }
.base { background: var(--color-background); }
.media-wrap { overflow: hidden; }
.media-wrap img, .media-wrap video {
  width: 100%; height: 100%; display: block; object-position: var(--bg-position, center);
  object-fit: var(--bg-fit, cover);
}
.media-wrap[data-size="contain"] { --bg-fit: contain; }
.media-wrap[data-size="auto"] { --bg-fit: none; }
.pattern { opacity: 1; }
.overlay { opacity: 0; }
.grain { opacity: 0; mix-blend-mode: soft-light; }
.vignette { background: radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,0.42) 100%); opacity: 0; }
.vignette.on { opacity: 1; }
`;

export class AppBackground extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.store = null;
    this.unsubscribe = null;
    this.mediaQuery = null;
    this.reduceQuery = null;
    this.currentAssetId = '';
    this.currentUrl = '';
    this.loadToken = 0;
    this.currentMedia = null;
    this.prefersDark = false;
    this.prefersReduced = false;
    this.lastSignature = '';
    this.background = null;
    this.effective = null;

    const style = document.createElement('style');
    style.textContent = STYLES;
    this.layer = h('div', { class: 'layer' });
    this.base = h('div', { class: 'layer base' });
    this.mediaWrap = h('div', { class: 'layer media-wrap' });
    this.mediaHost = h('div', { class: 'layer' });
    this.pattern = h('div', { class: 'layer pattern' });
    this.overlay = h('div', { class: 'layer overlay' });
    this.grain = h('div', { class: 'layer grain' });
    this.vignette = h('div', { class: 'layer vignette' });
    this.layer.append(this.mediaHost, this.base, this.mediaWrap, this.pattern);
    this.shadowRoot.append(style, this.layer, this.overlay, this.grain, this.vignette);

    this.onSchemeChange = () => {
      this.prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      this.render(true);
    };
    this.onReducedChange = () => {
      this.prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.updateVideoPlayback();
    };
    this.onVisibility = () => this.updateVideoPlayback();
  }

  connectedCallback() {
    this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    this.reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.prefersDark = this.mediaQuery.matches;
    this.prefersReduced = this.reduceQuery.matches;
    this.mediaQuery.addEventListener('change', this.onSchemeChange);
    this.reduceQuery.addEventListener('change', this.onReducedChange);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  disconnectedCallback() {
    if (this.unsubscribe) this.unsubscribe();
    this.mediaQuery?.removeEventListener('change', this.onSchemeChange);
    this.reduceQuery?.removeEventListener('change', this.onReducedChange);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.releaseUrl();
  }

  setStore(store) {
    this.store = store;
    this.render(true);
    this.unsubscribe = store.subscribe((state) => {
      const effective = resolveWorkspaceConfig(state.config);
      const signature = JSON.stringify({
        background: effective.appearance.background,
        themeMode: effective.appearance.themeMode,
        palette: effective.appearance.palette,
        motion: effective.appearance.motion
      });
      if (signature !== this.lastSignature) this.render(false);
    });
  }

  releaseUrl() {
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = '';
    }
  }

  render(force) {
    if (!this.store) return;
    const state = this.store.getState();
    const effective = resolveWorkspaceConfig(state.config);
    const bg = effective.appearance.background;
    this.background = bg;
    this.effective = effective;
    this.lastSignature = JSON.stringify({
      background: bg,
      themeMode: effective.appearance.themeMode,
      palette: effective.appearance.palette,
      motion: effective.appearance.motion
    });
    const palette = getPalette(resolvePaletteId(effective.appearance, this.prefersDark));
    const isDark = palette.scheme === 'dark';

    // Base
    this.base.style.background = bg.color && bg.type === 'solid' ? bg.color : 'var(--color-background)';
    if (bg.type === 'solid' && bg.color) this.base.style.background = bg.color;
    else if (bg.type === 'gradient' && bg.gradient) this.base.style.background = bg.gradient;
    else if (bg.color) this.base.style.background = bg.color;
    else this.base.style.background = 'var(--color-background)';

    // Pattern (background shorthand supports position/size from pattern CSS)
    if (bg.type === 'pattern' && bg.pattern && bg.pattern !== 'none') {
      this.pattern.style.background = getPatternImage(bg.pattern, bg.patternOpacity);
    } else {
      this.pattern.style.background = 'none';
    }
    if (bg.type === 'gradient' && bg.gradient) {
      this.pattern.style.background = 'none';
    }

    // Overlay / grain / vignette
    this.overlay.style.background = bg.overlayColor || '#000000';
    this.overlay.style.opacity = String(Number(bg.overlay) > 0 ? bg.overlay : 0);
    if (Number(bg.grain) > 0) {
      this.grain.style.background = getPatternImage('noise', Math.min(0.5, Number(bg.grain) * 0.35));
      this.grain.style.opacity = String(Math.min(1, Number(bg.grain)));
    } else {
      this.grain.style.background = 'none';
      this.grain.style.opacity = '0';
    }
    this.vignette.classList.toggle('on', bg.vignette === true);

    // Filter on layer
    const filters = [];
    if (Number(bg.blur) > 0) filters.push(`blur(${Number(bg.blur)}px)`);
    if (Number(bg.brightness) && Number(bg.brightness) !== 1) filters.push(`brightness(${Number(bg.brightness)})`);
    if (Number(bg.contrast) && Number(bg.contrast) !== 1) filters.push(`contrast(${Number(bg.contrast)})`);
    this.layer.style.filter = filters.length ? filters.join(' ') : 'none';
    // Avoid blurred edge gaps
    if (Number(bg.blur) > 0) {
      this.layer.style.inset = `-${Number(bg.blur) * 2}px`;
    } else {
      this.layer.style.inset = '0';
    }

    const assetId =
      bg.type === 'image' || bg.type === 'video' ? (isDark ? bg.darkAssetId || bg.assetId || '' : bg.lightAssetId || bg.assetId || '') : '';
    if (assetId) {
      this.loadMedia(assetId, bg, force);
    } else {
      this.clearMedia();
    }
    this.updateVideoPlayback();
  }

  clearMedia() {
    this.loadToken += 1;
    this.currentAssetId = '';
    this.currentMedia = null;
    this.releaseUrl();
    replaceChildren(this.mediaWrap);
    replaceChildren(this.mediaHost);
  }

  async loadMedia(assetId, bg, force) {
    if (!force && assetId === this.currentAssetId && this.currentMedia) {
      // Update positioning/sizing without reloading.
      this.applyMediaPosition(bg);
      return;
    }
    this.loadToken += 1;
    const token = this.loadToken;
    this.currentAssetId = assetId;
    this.currentMedia = null;
    this.releaseUrl();
    replaceChildren(this.mediaWrap);
    const record = await getAssetBlob(assetId).catch(() => null);
    if (token !== this.loadToken) return;
    if (!record) {
      emit(this, 'bs-toast', { message: t('settings.layout.assetMissing'), tone: 'error' });
      return;
    }
    const url = URL.createObjectURL(record);
    this.currentUrl = url;
    const isVideo = bg.type === 'video';
    if (isVideo) {
      const video = h('video', {
        attrs: {
          muted: '',
          loop: '',
          playsinline: '',
          preload: 'metadata',
          'aria-hidden': 'true'
        }
      });
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.src = url;
      video.addEventListener('error', () => {
        if (token === this.loadToken) {
          this.clearMedia();
          emit(this, 'bs-toast', { message: t('settings.layout.assetError'), tone: 'error' });
        }
      });
      this.mediaHost.append(video);
      this.currentMedia = video;
    } else {
      const img = h('img', { alt: '', attrs: { 'aria-hidden': 'true', draggable: 'false' } });
      img.src = url;
      img.addEventListener('error', () => {
        if (token === this.loadToken) {
          this.clearMedia();
          emit(this, 'bs-toast', { message: t('settings.layout.assetError'), tone: 'error' });
        }
      });
      this.mediaWrap.append(img);
      this.currentMedia = img;
    }
    this.applyMediaPosition(bg);
    this.updateVideoPlayback();
  }

  applyMediaPosition(bg) {
    this.mediaWrap.dataset.size = bg.size || 'cover';
    const positionMap = {
      center: 'center',
      top: 'center top',
      bottom: 'center bottom',
      left: 'left center',
      right: 'right center',
      'top left': 'left top',
      'top right': 'right top',
      'bottom left': 'left bottom',
      'bottom right': 'right bottom'
    };
    this.mediaWrap.style.setProperty('--bg-position', positionMap[bg.position] || 'center');
    this.mediaWrap.style.setProperty('--bg-fit', bg.size === 'contain' ? 'contain' : bg.size === 'auto' ? 'none' : 'cover');
    this.mediaHost.style.setProperty('--bg-position', positionMap[bg.position] || 'center');
    this.mediaHost.style.setProperty('--bg-fit', bg.size === 'contain' ? 'contain' : bg.size === 'auto' ? 'none' : 'cover');
  }

  shouldAnimate() {
    if (!this.effective) return false;
    const motion = this.effective.appearance.motion;
    if (motion === 'reduce') return false;
    if (motion === 'system' && this.prefersReduced) return false;
    return true;
  }

  updateVideoPlayback() {
    const media = this.currentMedia;
    if (!media || !(media instanceof HTMLVideoElement)) return;
    const canPlay = this.shouldAnimate() && !document.hidden;
    if (canPlay) {
      const promise = media.play();
      if (promise && typeof promise.catch === 'function') promise.catch(() => {});
    } else if (!media.paused) {
      media.pause();
    }
  }
}

if (!customElements.get('app-background')) customElements.define('app-background', AppBackground);
