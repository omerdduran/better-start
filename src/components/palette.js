// @ts-check
import { t, translateError, getLocaleTag } from '../locales/index.js';
import { ACTIONS } from '../core/actions.js';
import { PALETTES, VISUAL_STYLES, LAYOUTS } from '../core/appearance.js';
import { getSuggestions, resolveBang, resolveQuery } from '../core/commands/parser.js';
import { searchItems } from '../core/fuzzy.js';
import { resolveUtility } from '../core/utilities/index.js';
import { resolveWorkspaceConfig } from '../core/workspaces.js';
import { copyText } from '../platform/clipboard.js';
import { activateTab, openLaunchGroup, openUrl, requestOptionalPermission, searchBookmarks, searchOpenTabs } from '../platform/tabs.js';
import { executeGeneralSearch, usesBrowserDefaultSearch } from '../platform/search.js';
import { emit, h, icon, replaceChildren } from './dom.js';
import { createRegistry } from '../core/commands/registry.js';

const STYLES = `
:host { position: relative; z-index: 200; }
* { box-sizing: border-box; }
dialog {
  border: var(--border-width, 1px) solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  padding: 0;
  width: min(740px, calc(100vw - 28px));
  max-height: min(80vh, 740px);
  border-radius: calc(var(--border-radius) * 1.02);
  box-shadow: 0 24px 70px rgba(0,0,0,0.3);
  overflow: hidden;
}
dialog::backdrop { background: var(--color-overlay); backdrop-filter: blur(6px); }
dialog[open] { display: flex; flex-direction: column; animation: palette-in var(--animation-duration, 180ms) ease-out; }
@keyframes palette-in { from { opacity: 0; transform: translateY(8px) scale(0.99); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  dialog[open] { animation: none; }
}
.top { display: flex; align-items: center; gap: 10px; padding: 15px 17px; border-bottom: 1px solid var(--color-border); flex: none; }
.mode-chip { font-family: ui-monospace, monospace; font-size: 0.78rem; padding: 3px 8px; border: 1px solid var(--color-border); border-radius: 999px; color: var(--color-text-subtle); white-space: nowrap; }
.mode-chip[hidden] { display: none; }
input {
  flex: 1; min-width: 0; border: 0; outline: 0; background: transparent;
  color: var(--color-text); font: inherit; font-size: 1.2rem; line-height: 1.4; padding: 2px 0;
}
input::placeholder { color: var(--color-muted); }
.body { overflow-y: auto; padding: 11px 13px 13px; display: flex; flex-direction: column; gap: 10px; }
.preview { border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.7); padding: 13px 15px; background: color-mix(in srgb, var(--color-background) 78%, var(--color-surface)); display: flex; flex-direction: column; gap: 8px; }
.preview[hidden] { display: none; }
.preview-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.preview-kicker { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-subtle); }
.preview-title { font-weight: 650; font-size: 0.95rem; overflow-wrap: anywhere; }
.preview-url { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; color: var(--color-text-subtle); overflow-wrap: anywhere; word-break: break-all; }
.preview-result { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.35rem; font-weight: 650; overflow-wrap: anywhere; user-select: all; }
.preview-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 0.8rem; color: var(--color-text-subtle); }
.preview-actions { display: flex; flex-wrap: wrap; gap: 6px; }
button.action {
  font: inherit; font-size: 0.78rem; background: transparent; color: var(--color-text);
  border: 1px solid var(--color-border); border-radius: 999px; padding: 5px 10px; cursor: pointer;
  display: inline-flex; align-items: center; gap: 5px;
}
button.action:hover { border-color: var(--color-accent); }
button.action:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
button.action.primary { background: var(--color-accent); color: var(--color-accent-text); border-color: var(--color-accent); }
button.action.danger { color: var(--color-error); }
button.action:disabled { opacity: 0.55; cursor: default; }
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.list[hidden] { display: none; }
.option { display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: calc(var(--border-radius) * 0.55); cursor: pointer; border: 1px solid transparent; }
.option:hover { background: color-mix(in srgb, var(--color-text) 5%, transparent); }
.option[aria-selected="true"] { background: color-mix(in srgb, var(--color-accent) 12%, transparent); border-color: color-mix(in srgb, var(--color-accent) 38%, transparent); }
.option-key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; min-width: 2.4rem; color: var(--color-accent); white-space: nowrap; }
.option-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.option-label { font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.option-desc { font-size: 0.75rem; color: var(--color-text-subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.option-meta { font-size: 0.68rem; color: var(--color-text-subtle); border: 1px solid var(--color-border); border-radius: 999px; padding: 1px 6px; white-space: nowrap; }
.custom { display: flex; flex-direction: column; gap: 10px; font-size: 0.88rem; }
.custom[hidden] { display: none; }
.custom p { margin: 0; color: var(--color-text-subtle); line-height: 1.5; }
.custom h3 { margin: 6px 0 0; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-subtle); font-weight: 600; }
.custom code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
.help-grid { display: grid; grid-template-columns: minmax(150px, 200px) 1fr; gap: 4px 12px; font-size: 0.8rem; }
.help-grid .muted { color: var(--color-text-subtle); }
.help-table { width: 100%; border-collapse: collapse; font-size: 0.78rem; }
.help-table th { text-align: left; font-weight: 600; color: var(--color-text-subtle); padding: 4px 8px 4px 0; border-bottom: 1px solid var(--color-border); }
.help-table td { padding: 4px 8px 4px 0; border-bottom: 1px solid color-mix(in srgb, var(--color-border) 55%, transparent); vertical-align: top; overflow-wrap: anywhere; }
.help-table td:first-child { font-family: ui-monospace, monospace; color: var(--color-accent); white-space: nowrap; }
.footer { display: flex; flex-wrap: wrap; gap: 10px 16px; padding: 9px 16px; border-top: 1px solid var(--color-border); font-size: 0.72rem; color: var(--color-text-subtle); }
.footer span { white-space: nowrap; }
.status { padding: 0 16px 10px; font-size: 0.78rem; color: var(--color-text-subtle); min-height: 1.2em; }
.status.error { color: var(--color-error); }
.status:empty { display: none; }
.empty { padding: 14px 10px; color: var(--color-text-subtle); font-size: 0.88rem; }
/* ---------- Visual style identities ---------- */
:host-context(html[data-style='industrial']) dialog { border-radius: 2px; border-color: color-mix(in srgb, var(--color-text) 38%, var(--color-border)); }
:host-context(html[data-style='industrial']) .top { border-bottom-color: color-mix(in srgb, var(--color-text) 24%, transparent); }
:host-context(html[data-style='industrial']) .mode-chip { border-radius: 1px; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.68rem; }
:host-context(html[data-style='industrial']) input { font-size: 1.05rem; letter-spacing: 0.01em; }
:host-context(html[data-style='industrial']) .preview { border-radius: 1px; background: var(--color-surface); }
:host-context(html[data-style='industrial']) .preview-kicker { font-family: ui-monospace, monospace; letter-spacing: 0.09em; }
:host-context(html[data-style='industrial']) .option { border-radius: 1px; }
:host-context(html[data-style='industrial']) .option[aria-selected="true"] { border-color: var(--color-text); background: color-mix(in srgb, var(--color-text) 7%, transparent); }
:host-context(html[data-style='industrial']) button.action { border-radius: 1px; text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.7rem; }
:host-context(html[data-style='industrial']) .footer { text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.66rem; }
:host-context(html[data-style='industrial']) .option-key { color: var(--color-text); font-weight: 700; }

:host-context(html[data-style='swiss']) dialog { border-radius: 0; border-color: var(--color-text); box-shadow: 0 24px 70px rgba(0, 0, 0, 0.24); }
:host-context(html[data-style='swiss']) .top { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='swiss']) .mode-chip { border-radius: 0; border-color: var(--color-text); text-transform: uppercase; letter-spacing: 0.07em; }
:host-context(html[data-style='swiss']) .preview { border-radius: 0; border-left: 4px solid var(--color-accent); background: var(--color-surface); }
:host-context(html[data-style='swiss']) .option { border-radius: 0; border-bottom: 1px solid color-mix(in srgb, var(--color-text) 12%, transparent); }
:host-context(html[data-style='swiss']) .option[aria-selected="true"] { background: color-mix(in srgb, var(--color-accent) 10%, transparent); border-color: transparent; border-left: 4px solid var(--color-accent); }
:host-context(html[data-style='swiss']) button.action { border-radius: 0; text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.7rem; }
:host-context(html[data-style='swiss']) .footer { border-top: 2px solid var(--color-text); text-transform: uppercase; letter-spacing: 0.05em; }

:host-context(html[data-style='editorial']) dialog { border-radius: 3px; border-color: color-mix(in srgb, var(--color-text) 35%, transparent); box-shadow: 0 26px 70px rgba(0, 0, 0, 0.26); }
:host-context(html[data-style='editorial']) input { font-style: italic; font-size: 1.22rem; }
:host-context(html[data-style='editorial']) .preview { border-radius: 2px; border-width: 1px 0; border-color: color-mix(in srgb, var(--color-text) 28%, transparent); background: transparent; }
:host-context(html[data-style='editorial']) .preview-title { font-style: italic; font-size: 1.04rem; }
:host-context(html[data-style='editorial']) .option { border-radius: 0; border-bottom: 1px solid color-mix(in srgb, var(--color-text) 10%, transparent); }
:host-context(html[data-style='editorial']) .option[aria-selected="true"] { background: transparent; border-color: transparent; border-bottom-color: var(--color-accent); }
:host-context(html[data-style='editorial']) .option-label { font-size: 1rem; }
:host-context(html[data-style='editorial']) .option-key { font-family: var(--font-family); font-style: italic; color: var(--color-accent); }
:host-context(html[data-style='editorial']) button.action { border-radius: 0; border-width: 0 0 1px; padding: 3px 1px; font-style: italic; }
:host-context(html[data-style='editorial']) button.action.primary { background: transparent; color: var(--color-accent); border-color: var(--color-accent); }
:host-context(html[data-style='editorial']) .mode-chip { border-radius: 0; font-style: italic; }

:host-context(html[data-style='brutalist']) dialog { border-radius: 0; border-width: 2px; border-color: var(--color-text); box-shadow: 8px 8px 0 var(--color-text); }
:host-context(html[data-style='brutalist']) .top { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='brutalist']) .mode-chip { border-radius: 0; border-width: 2px; border-color: var(--color-text); color: var(--color-text); font-weight: 700; }
:host-context(html[data-style='brutalist']) .preview { border-radius: 0; border-width: 2px; border-color: var(--color-text); background: var(--color-surface); }
:host-context(html[data-style='brutalist']) .option { border-radius: 0; border-color: transparent; border-bottom: 1px dashed color-mix(in srgb, var(--color-text) 28%, transparent); }
:host-context(html[data-style='brutalist']) .option[aria-selected="true"] { background: var(--color-accent); color: var(--color-accent-text); border: 2px solid var(--color-text); }
:host-context(html[data-style='brutalist']) .option[aria-selected="true"] .option-key,
:host-context(html[data-style='brutalist']) .option[aria-selected="true"] .option-desc,
:host-context(html[data-style='brutalist']) .option[aria-selected="true"] .option-meta { color: var(--color-accent-text); border-color: var(--color-accent-text); }
:host-context(html[data-style='brutalist']) button.action { border-radius: 0; border-width: 2px; border-color: var(--color-text); font-weight: 700; text-transform: uppercase; }
:host-context(html[data-style='brutalist']) button.action.primary { box-shadow: 2px 2px 0 var(--color-text); }
:host-context(html[data-style='brutalist']) .footer { border-top: 2px solid var(--color-text); font-weight: 600; }

:host-context(html[data-style='terminal']) dialog { border-radius: 0; border-color: color-mix(in srgb, var(--color-text) 42%, transparent); box-shadow: 0 18px 46px rgba(0, 0, 0, 0.32); font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
:host-context(html[data-style='terminal']) .top { border-bottom-color: color-mix(in srgb, var(--color-text) 28%, transparent); }
:host-context(html[data-style='terminal']) .mode-chip { border-radius: 0; text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.68rem; }
:host-context(html[data-style='terminal']) input { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 1.08rem; }
:host-context(html[data-style='terminal']) .preview { border-radius: 0; border-style: dashed; background: transparent; }
:host-context(html[data-style='terminal']) .option { border-radius: 0; border-left: 3px solid transparent; }
:host-context(html[data-style='terminal']) .option[aria-selected="true"] { border-radius: 0; border-color: transparent; border-left-color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 10%, transparent); }
:host-context(html[data-style='terminal']) .option-key { color: var(--color-accent); }
:host-context(html[data-style='terminal']) button.action { border-radius: 0; font-family: ui-monospace, monospace; font-size: 0.72rem; }
:host-context(html[data-style='terminal']) .footer { border-top-style: dashed; font-family: ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.04em; }

:host-context(html[data-style='paper']) dialog { border-radius: 4px; border-color: color-mix(in srgb, #7f6848 40%, var(--color-border)); background: color-mix(in srgb, #fff8e9 86%, var(--color-surface)); box-shadow: 0 24px 64px rgba(70, 50, 22, 0.26); }
:host-context(html[data-style='paper']) .preview { border-radius: 3px; background: color-mix(in srgb, #f4e6cd 35%, transparent); border-color: color-mix(in srgb, #7f6848 34%, transparent); }
:host-context(html[data-style='paper']) .option { border-radius: 3px; }
:host-context(html[data-style='paper']) .option[aria-selected="true"] { background: color-mix(in srgb, #e8d6b4 42%, transparent); border-color: color-mix(in srgb, #7f6848 42%, transparent); }
:host-context(html[data-style='paper']) button.action { border-radius: 3px; border-color: color-mix(in srgb, #7f6848 42%, var(--color-border)); }
:host-context(html[data-style='paper']) .preview-title { font-style: italic; }

:host-context(html[data-style='e-ink']) dialog { border-radius: 0; border-color: var(--color-text); box-shadow: none; background: var(--color-background); }
:host-context(html[data-style='e-ink']) dialog::backdrop { backdrop-filter: none; }
:host-context(html[data-style='e-ink']) .top { border-bottom-color: var(--color-text); }
:host-context(html[data-style='e-ink']) .mode-chip { border-radius: 0; border-color: var(--color-text); color: var(--color-text); }
:host-context(html[data-style='e-ink']) .preview { border-radius: 0; border-color: var(--color-text); background: transparent; }
:host-context(html[data-style='e-ink']) .option { border-radius: 0; border-left: 4px solid transparent; }
:host-context(html[data-style='e-ink']) .option[aria-selected="true"] { border-radius: 0; background: transparent; border-color: transparent; border-left-color: var(--color-text); text-decoration: underline; text-decoration-thickness: 1px; }
:host-context(html[data-style='e-ink']) .option-key { color: var(--color-text); font-weight: 800; }
:host-context(html[data-style='e-ink']) button.action { border-radius: 0; border-color: var(--color-text); }
:host-context(html[data-style='e-ink']) button.action.primary { background: var(--color-text); color: var(--color-background); }
:host-context(html[data-style='e-ink']) .footer { border-top-color: var(--color-text); }

:host-context(html[data-style='glass']) dialog { border-radius: calc(var(--border-radius) * 1.35); border-color: color-mix(in srgb, #ffffff 42%, var(--color-border)); background: color-mix(in srgb, var(--color-surface) 68%, transparent); backdrop-filter: blur(30px) saturate(150%); box-shadow: 0 28px 80px rgba(0, 0, 0, 0.28), inset 0 1px 0 color-mix(in srgb, #ffffff 46%, transparent); }
:host-context(html[data-style='glass']) dialog::backdrop { background: color-mix(in srgb, var(--color-overlay) 78%, transparent); backdrop-filter: blur(12px) saturate(130%); }
:host-context(html[data-style='glass']) .top,
:host-context(html[data-style='glass']) .footer { border-color: color-mix(in srgb, var(--color-border) 48%, transparent); }
:host-context(html[data-style='glass']) .preview { border-radius: calc(var(--border-radius) * 1.1); background: color-mix(in srgb, var(--color-background) 42%, transparent); backdrop-filter: blur(18px); border-color: color-mix(in srgb, #ffffff 22%, var(--color-border)); }
:host-context(html[data-style='glass']) .option { border-radius: calc(var(--border-radius) * 0.9); }
:host-context(html[data-style='glass']) .option[aria-selected="true"] { background: color-mix(in srgb, var(--color-accent) 18%, transparent); border-color: color-mix(in srgb, #ffffff 35%, var(--color-accent)); box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 30%, transparent); }
:host-context(html[data-style='glass']) button.action { border-radius: 999px; }
@media (prefers-reduced-transparency: reduce) {
  :host-context(html[data-style='glass']) dialog,
  :host-context(html[data-style='glass']) .preview { background: var(--color-surface); backdrop-filter: none; }
}

:host-context(html[data-style='bento']) dialog { border-radius: calc(var(--border-radius) * 1.35); border-color: color-mix(in srgb, var(--color-border) 90%, transparent); box-shadow: 0 26px 72px rgba(0, 0, 0, 0.26); }
:host-context(html[data-style='bento']) .top { padding: 16px 18px; }
:host-context(html[data-style='bento']) .body { gap: 12px; padding: 12px 14px 14px; }
:host-context(html[data-style='bento']) .preview { border-radius: 15px; background: var(--color-surface); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.07); border-color: color-mix(in srgb, var(--color-border) 85%, transparent); }
:host-context(html[data-style='bento']) .option { border-radius: 12px; padding: 10px 11px; }
:host-context(html[data-style='bento']) .option[aria-selected="true"] { border-radius: 12px; background: var(--color-surface); border-color: color-mix(in srgb, var(--color-accent) 42%, var(--color-border)); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.07); }
:host-context(html[data-style='bento']) button.action { border-radius: 10px; }
:host-context(html[data-style='bento']) .mode-chip { border-radius: 9px; }

:host-context(html[data-style='bauhaus']) dialog { border-radius: 0; border-width: 2px; border-color: var(--color-text); box-shadow: none; }
:host-context(html[data-style='bauhaus']) .top { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='bauhaus']) .mode-chip { border-radius: 0; border-width: 2px; border-color: var(--color-text); text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700; }
:host-context(html[data-style='bauhaus']) .preview { border-radius: 0; border-width: 2px; border-color: var(--color-text); border-left: 8px solid var(--color-accent); background: var(--color-surface); }
:host-context(html[data-style='bauhaus']) .preview-kicker { font-weight: 750; letter-spacing: 0.1em; }
:host-context(html[data-style='bauhaus']) .option { border-radius: 0; border-bottom: 1px solid color-mix(in srgb, var(--color-text) 22%, transparent); }
:host-context(html[data-style='bauhaus']) .option[aria-selected="true"] { border-radius: 0; background: color-mix(in srgb, var(--color-accent) 12%, transparent); border-color: transparent; border-left: 5px solid var(--color-accent); }
:host-context(html[data-style='bauhaus']) .option-key { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; min-width: 24px; border-radius: 50%; background: var(--color-accent); color: var(--color-accent-text); border: 2px solid var(--color-text); font-size: 0.68rem; font-weight: 800; }
:host-context(html[data-style='bauhaus']) button.action { border-radius: 0; border-width: 2px; border-color: var(--color-text); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700; font-size: 0.7rem; }
:host-context(html[data-style='bauhaus']) button.action.primary { background: var(--color-accent); color: var(--color-accent-text); border-color: var(--color-text); }
:host-context(html[data-style='bauhaus']) .footer { border-top: 2px solid var(--color-text); }

:host-context(html[data-style='monochrome']) dialog { border-radius: 0; border-color: var(--color-text); box-shadow: 0 24px 64px rgba(0, 0, 0, 0.32); }
:host-context(html[data-style='monochrome']) .mode-chip { border-radius: 0; border-color: var(--color-text); color: var(--color-text); }
:host-context(html[data-style='monochrome']) .preview { border-radius: 0; border-color: var(--color-text); background: var(--color-surface); }
:host-context(html[data-style='monochrome']) .option { border-radius: 0; }
:host-context(html[data-style='monochrome']) .option[aria-selected="true"] { border-radius: 0; background: color-mix(in srgb, var(--color-text) 10%, transparent); border-color: var(--color-text); }
:host-context(html[data-style='monochrome']) button.action { border-radius: 0; border-color: var(--color-text); }
:host-context(html[data-style='monochrome']) .option-key { font-weight: 800; }
`;

export class CommandPalette extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.store = null;
    /** @type {any} */
    this.browser = null;
    /** @type {any} */
    this.app = null;
    /** @type {any} */
    this.config = null;
    /** @type {any} */
    this.localData = null;
    /** @type {any} */
    this.status = null;
    /** @type {any} */
    this.effective = null;
    /** @type {any} */
    this.registry = null;
    /** @type {any} */
    this.resolution = null;
    /** @type {Array<any>} */
    this.results = [];
    this.activeIndex = -1;
    this.pendingGroupConfirm = '';
    this.requestToken = 0;
    this.suggestionTimer = null;
    this.unsubscribe = null;
    this.lastConfigSnapshot = '';
    this.previousFocus = null;
    this.customMode = '';
    this.permissionBusy = false;
    this.utilityResult = null;

    const style = document.createElement('style');
    style.textContent = STYLES;
    this.dialog = h('dialog', { attrs: { 'aria-label': t('palette.label') } });
    this.modeChip = h('span', { class: 'mode-chip', hidden: true });
    this.input = h('input', {
      type: 'text',
      class: 'palette-input',
      placeholder: t('palette.placeholder'),
      attrs: {
        role: 'combobox',
        'aria-expanded': 'true',
        'aria-controls': 'palette-listbox',
        'aria-autocomplete': 'list',
        'aria-label': t('palette.label'),
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false'
      }
    });
    this.preview = h('section', { class: 'preview', attrs: { 'aria-label': t('palette.preview') }, hidden: true });
    this.list = h('ul', { class: 'list', id: 'palette-listbox', attrs: { role: 'listbox', 'aria-label': t('palette.label') } });
    this.custom = h('div', { class: 'custom', hidden: true });
    this.statusLine = h('div', { class: 'status', attrs: { role: 'status', 'aria-live': 'polite' } });
    const body = h('div', { class: 'body' }, this.preview, this.custom, this.list);
    this.footer = h('div', { class: 'footer' });
    this.refreshLabels();
    this.dialog.append(style, h('div', { class: 'top' }, this.modeChip, this.input), body, this.footer, this.statusLine);
    this.shadowRoot.append(this.dialog);

    this.input.addEventListener('input', () => {
      if (this.inputEventIsComposing) return;
      this.onInput();
    });
    this.input.addEventListener('compositionstart', () => {
      this.inputEventIsComposing = true;
    });
    this.input.addEventListener('compositionend', () => {
      this.inputEventIsComposing = false;
      this.onInput();
    });
    this.input.addEventListener('keydown', (event) => this.onKeyDown(event));
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.close();
    });
  }

  setStore(store, browser, app) {
    this.store = store;
    this.browser = browser;
    this.app = app;
    if (this.unsubscribe) this.unsubscribe();
    this.applyState(store.getState());
    this.unsubscribe = store.subscribe((state) => {
      const snapshot = JSON.stringify(state.config);
      const changed = snapshot !== this.lastConfigSnapshot;
      this.applyState(state);
      if (changed && this.isOpen()) this.update();
    });
  }

  applyState(state) {
    this.config = state.config;
    this.localData = state.localData;
    this.status = state.status;
    this.lastConfigSnapshot = JSON.stringify(state.config);
    this.effective = resolveWorkspaceConfig(state.config);
    this.registry = createRegistry(state.config);
  }

  isOpen() {
    return this.dialog.open;
  }

  refreshLabels() {
    const placeholder = t('palette.placeholder');
    if (this.input) {
      this.input.placeholder = placeholder;
      this.input.setAttribute('aria-label', t('palette.label'));
    }
    if (this.dialog) this.dialog.setAttribute('aria-label', t('palette.label'));
    if (this.preview) this.preview.setAttribute('aria-label', t('palette.preview'));
    if (this.list) this.list.setAttribute('aria-label', t('palette.label'));
    if (this.footer) {
      replaceChildren(
        this.footer,
        h('span', { text: `${t('palette.enterHint')} — ${t('palette.open')}` }),
        h('span', { text: `↑↓ — ${t('palette.navigateHint')}` }),
        h('span', { text: `Esc — ${t('palette.cancel')}` })
      );
    }
  }

  getResolution() {
    return this.resolution;
  }

  setStatus(message, tone = '') {
    this.statusLine.textContent = message || '';
    this.statusLine.className = `status${tone === 'error' ? ' error' : ''}`;
  }

  open(initial = '') {
    if (!this.store) return;
    this.refreshLabels();
    if (!this.dialog.open) {
      this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.dialog.showModal();
      emit(this, 'bs-palette-opened', {});
    }
    this.input.value = initial;
    this.input.focus();
    const length = this.input.value.length;
    try {
      this.input.setSelectionRange(length, length);
    } catch {
      // ignore
    }
    this.setStatus('');
    this.update();
  }

  close() {
    if (this.suggestionTimer) {
      clearTimeout(this.suggestionTimer);
      this.suggestionTimer = null;
    }
    if (this.dialog.open) this.dialog.close();
    this.input.value = '';
    this.results = [];
    this.activeIndex = -1;
    this.pendingGroupConfirm = '';
    this.requestToken += 1;
    this.setStatus('');
    replaceChildren(this.list);
    replaceChildren(this.custom);
    this.custom.hidden = true;
    this.list.hidden = false;
    this.preview.hidden = true;
    replaceChildren(this.preview);
    if (this.previousFocus && document.contains(this.previousFocus)) {
      this.previousFocus.focus();
    }
    this.previousFocus = null;
    emit(this, 'bs-palette-closed', {});
  }

  onInput() {
    this.pendingGroupConfirm = '';
    const delay = Number(this.config?.search?.suggestionDelay ?? 0);
    const trimmed = this.input.value.trim();
    const isMode = /^[>@#!=:?~]/.test(trimmed);
    if (this.suggestionTimer) {
      clearTimeout(this.suggestionTimer);
      this.suggestionTimer = null;
    }
    if (!isMode && delay > 0) {
      this.suggestionTimer = setTimeout(() => {
        this.suggestionTimer = null;
        this.update();
      }, delay);
    } else {
      this.update();
    }
  }

  update() {
    if (!this.dialog.open || !this.store) return;
    const raw = this.input.value;
    const trimmed = raw.trim();
    const token = ++this.requestToken;
    this.resolution = resolveQuery(raw, { config: this.config, registry: this.registry });
    this.utilityResult = null;
    this.customMode = '';
    this.results = [];
    this.activeIndex = -1;
    this.custom.hidden = true;
    this.list.hidden = false;
    replaceChildren(this.custom);

    const resolution = this.resolution;
    let modeLabel = '';
    if (resolution.type === 'mode') {
      modeLabel =
        {
          action: t('palette.mode.actions'),
          tab: t('palette.mode.tabs'),
          bookmark: t('palette.mode.bookmarks'),
          bang: t('palette.mode.bangs'),
          calculator: t('palette.mode.calculator'),
          workspace: t('palette.mode.workspaces'),
          help: t('palette.mode.help'),
          theme: t('palette.mode.themes')
        }[resolution.mode] || '';
    }
    this.modeChip.hidden = !modeLabel;
    this.modeChip.textContent = modeLabel;
    this.input.setAttribute('aria-label', modeLabel ? `${t('palette.label')} — ${modeLabel}` : t('palette.label'));

    if (!trimmed) {
      this.renderEmptyHint();
      return;
    }

    if (resolution.type === 'mode') {
      this.handleMode(resolution, token);
      return;
    }

    // Natural-language offline utilities only when the query would otherwise be a web search.
    if (resolution.type === 'search') {
      const utility = resolveUtility(trimmed, { mode: 'auto', now: new Date(), locale: getLocaleTag() });
      if (utility) {
        this.utilityResult = utility;
      }
    }

    // Launch groups list (typing "start" or partial group name)
    if (resolution.type === 'launch-groups') {
      this.results = (resolution.matches ?? []).map((entry, index) => this.launchGroupResult(entry.group, index));
      this.activeIndex = this.results.length ? 0 : -1;
      this.renderResults();
      this.renderPreview();
      return;
    }

    if (resolution.type === 'launch-group') {
      const group = resolution.group;
      this.results = [this.launchGroupResult(group, 0)];
      this.activeIndex = 0;
      this.renderResults();
      this.renderPreview();
      return;
    }

    // Normal mode contextual suggestions.
    const suggestions = getSuggestions(trimmed, { config: this.config, registry: this.registry, limit: 8 });
    this.results = suggestions.map((suggestion, index) => {
      const command = suggestion.command;
      const isAlias = suggestion.reason === 'alias';
      return {
        id: `suggestion-${index}`,
        kind: 'command-suggestion',
        key: isAlias ? suggestion.key : command.key,
        label: suggestion.name,
        description: this.describeCommand(command),
        meta: suggestion.reason === 'child' ? t('palette.mode.command') : '',
        complete: `${isAlias ? suggestion.key : command.key} `,
        executeQuery: isAlias ? suggestion.key : command.key,
        command
      };
    });
    this.renderResults();
    this.renderPreview();
    if (this.resolution.type === 'error') {
      this.setStatus(translateError(this.resolution), 'error');
    } else {
      this.setStatus('');
    }
  }

  renderEmptyHint() {
    this.resolution = { type: 'empty', query: '' };
    this.results = [];
    this.activeIndex = -1;
    this.renderResults();
    this.preview.hidden = true;
    replaceChildren(this.preview);
    this.setStatus('');
    this.custom.hidden = true;
  }

  describeCommand(command) {
    if (!command) return '';
    const parts = [];
    if (command.searchTemplate) parts.push(`${command.searchTemplate}`);
    else if (command.url) parts.push(command.url);
    if (command.aliases?.length) parts.push(`aliases: ${command.aliases.join(', ')}`);
    return parts.join(' · ');
  }

  launchGroupResult(group, index) {
    return {
      id: `group-${index}`,
      kind: 'launch-group',
      key: 'start',
      label: group.name,
      description: `${group.items.length} · ${group.openIn === 'window' ? t('settings.launchGroups.window') : t('settings.launchGroups.tabs')}`,
      meta: t('palette.mode.launch'),
      group
    };
  }

  handleMode(resolution, token) {
    const mode = resolution.mode;
    const query = resolution.query.trim();
    if (mode === 'help') {
      this.activeIndex = -1;
      this.results = [];
      this.list.hidden = true;
      this.custom.hidden = false;
      this.renderHelp(query);
      this.renderPreview();
      return;
    }
    if (mode === 'action') {
      const items = searchItems(
        query,
        ACTIONS.map((action) => ({
          id: action.id,
          action,
          terms: [action.id, t(action.labelKey), t(action.descKey), ...(action.keywords ?? [])]
        })),
        20
      );
      this.results = items.map(({ item }, index) => ({
        id: `action-${index}`,
        kind: 'action',
        key: '>',
        label: t(item.action.labelKey),
        description: t(item.action.descKey),
        meta: t('palette.mode.actions'),
        actionId: item.action.id
      }));
      if (!this.results.length) this.setStatus(t('palette.noActions'));
      this.activeIndex = this.results.length ? 0 : -1;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (mode === 'workspace') {
      const workspaces = this.config.workspaces.items;
      const items = searchItems(
        query,
        workspaces.map((w) => ({ id: w.id, workspace: w, terms: [w.id, w.name] })),
        20
      );
      const activeId = this.config.workspaces.activeId;
      this.results = items.map(({ item }, index) => ({
        id: `workspace-${index}`,
        kind: 'workspace',
        key: item.workspace.icon || ':',
        label: item.workspace.name,
        description: item.workspace.id,
        meta: item.workspace.id === activeId ? t('palette.active') : t('palette.mode.workspaces'),
        workspaceId: item.workspace.id
      }));
      if (!this.results.length) this.setStatus(t('palette.noWorkspaces'));
      this.activeIndex = this.results.length ? 0 : -1;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (mode === 'theme') {
      const current = this.config.appearance;
      const entries = [
        ...PALETTES.map((p) => ({
          type: 'palette',
          id: `palette:${p.id}`,
          label: t(`theme.palette.${p.id}`),
          terms: [p.id, p.label, 'palette', 'color', 'theme'],
          active: current.palette === p.id,
          apply: () => ({ palette: p.id })
        })),
        ...VISUAL_STYLES.map((style) => ({
          type: 'style',
          id: `style:${style}`,
          label: t(`theme.style.${style}`),
          terms: [style, 'style', 'visual'],
          active: current.visualStyle === style,
          apply: () => ({ visualStyle: style })
        })),
        ...LAYOUTS.map((layout) => ({
          type: 'layout',
          id: `layout:${layout}`,
          label: t(`theme.layout.${layout}`),
          terms: [layout, 'layout'],
          active: current.layout === layout,
          apply: () => ({ layout })
        }))
      ];
      const grouped = [
        ...entries.filter((e) => e.type === 'palette'),
        ...entries.filter((e) => e.type === 'style'),
        ...entries.filter((e) => e.type === 'layout')
      ];
      const ranked = query
        ? searchItems(
            query,
            grouped.map((e) => ({ id: e.id, entry: e, terms: [...e.terms, e.label] })),
            30
          ).map((r) => r.item.entry)
        : grouped;
      this.results = ranked.map((entry, index) => ({
        id: `theme-${index}`,
        kind: 'theme',
        key: entry.type === 'palette' ? '~' : entry.type === 'style' ? '◐' : '▦',
        label: entry.label,
        description: entry.active ? t('palette.active') : t(`palette.mode.themes`),
        meta: entry.active ? t('palette.active') : '',
        themeEntry: entry
      }));
      if (!this.results.length) this.setStatus(t('palette.noThemes'));
      this.activeIndex = this.results.length ? 0 : -1;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (mode === 'bang') {
      const bang = resolveBang(this.config, resolution.query);
      if (bang.type === 'bang-result') {
        this.results = [
          {
            id: 'bang-result',
            kind: 'bang',
            key: `!${bang.key}`,
            label: bang.bang.name || bang.key,
            description: bang.url,
            meta: t('palette.mode.search'),
            url: bang.url
          }
        ];
        this.resolution = { ...bang, type: 'bang-result' };
        this.activeIndex = 0;
        this.renderResults();
        this.renderPreview();
        return;
      }
      if (bang.type === 'bang-preview') {
        this.results = [];
        this.resolution = { ...bang, type: 'bang-preview' };
        this.activeIndex = -1;
        this.renderResults();
        this.renderPreview();
        this.setStatus(t('palette.bangNeedsTerm', { key: bang.key }), 'error');
        return;
      }
      if (bang.type === 'error') {
        this.results = [];
        this.resolution = { ...bang, type: 'error', query: resolution.raw };
        this.activeIndex = -1;
        this.renderResults();
        this.renderPreview();
        this.setStatus(translateError(bang), 'error');
        return;
      }
      const bangs = bang.bangs ?? [];
      const ranked = query
        ? searchItems(
            query,
            bangs.map((b) => ({ id: b.key, bang: b, terms: [b.key, b.name] })),
            20
          )
        : bangs.map((b) => ({ item: { id: b.key, bang: b }, score: 0 }));
      this.results = ranked.map(({ item }, index) => ({
        id: `bang-${index}`,
        kind: 'bang-item',
        key: `!${item.bang.key}`,
        label: item.bang.name || item.bang.key,
        description: item.bang.template,
        meta: t('palette.mode.bangs'),
        complete: `!${item.bang.key} `
      }));
      if (!this.results.length) this.setStatus(t('palette.noBangs'));
      this.activeIndex = this.results.length ? 0 : -1;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (mode === 'calculator') {
      const utility = resolveUtility(query, { mode: 'calc', now: new Date(), locale: getLocaleTag() });
      if (utility) {
        this.utilityResult = utility;
        if (utility.ok) {
          this.resolution = { type: 'utility', query, utility };
          this.results = [
            {
              id: 'utility-result',
              kind: 'utility',
              key: '=',
              label: utility.result,
              description: utility.detail ?? t('palette.mode.utility'),
              meta: t('palette.mode.utility'),
              copy: utility.result
            }
          ];
          this.activeIndex = 0;
          this.renderResults();
          this.renderPreview();
          this.setStatus('');
        } else {
          this.resolution = { type: 'error', code: /** @type {any} */ (utility).code, query };
          this.results = [];
          this.activeIndex = -1;
          this.renderResults();
          this.renderPreview();
          this.setStatus(translateError(utility), 'error');
        }
      } else {
        this.resolution = { type: 'mode', mode: 'calculator', query: '', raw: '=' };
        this.results = [];
        this.activeIndex = -1;
        this.renderResults();
        this.preview.hidden = true;
        replaceChildren(this.preview);
        this.setStatus('');
      }
      return;
    }
    if (mode === 'tab' || mode === 'bookmark') {
      this.handleSearchMode(mode, query, token);
      return;
    }
  }

  async handleSearchMode(mode, query, token) {
    const isTab = mode === 'tab';
    const settingKey = isTab ? 'tabSearch' : 'bookmarkSearch';
    const permission = isTab ? 'tabs' : 'bookmarks';
    this.resolution = { type: 'mode', mode, query };
    this.results = [];
    this.activeIndex = -1;
    if (!this.browser?.isExtension) {
      this.list.hidden = true;
      this.custom.hidden = false;
      this.activeIndex = -1;
      this.renderPermissionPanel(t(isTab ? 'palette.tabSearchUnavailable' : 'palette.bookmarkSearchUnavailable'), null);
      this.renderPreview();
      return;
    }
    const permissionOk = await this.browser.permissions.contains({ permissions: [permission] });
    if (token !== this.requestToken) return;
    const enabled = this.config.privacy[settingKey] === true && permissionOk;
    if (!enabled) {
      this.list.hidden = true;
      this.custom.hidden = false;
      this.results = [];
      this.activeIndex = -1;
      const denied = this.config.privacy[settingKey] === true && !permissionOk;
      const message = denied ? t('palette.permissionRevoked') : t(isTab ? 'palette.tabSearchDisabled' : 'palette.bookmarkSearchDisabled');
      this.renderPermissionPanel(message, permission, isTab ? 'tab' : 'bookmark');
      this.renderPreview();
      if (denied) {
        // Permission revoked: turn the stored preference off so UI stays truthful.
        this.turnOffSearchPermission(settingKey).catch(() => {});
      }
      return;
    }
    this.list.hidden = false;
    this.custom.hidden = true;
    replaceChildren(this.custom);
    if (!query && !isTab) {
      this.setStatus(t('palette.noBookmarks'));
      this.renderResults();
      this.renderPreview();
      return;
    }
    const response = isTab
      ? await searchOpenTabs(query, { browser: this.browser, limit: 20 })
      : await searchBookmarks(query, { browser: this.browser, limit: 20 });
    if (token !== this.requestToken) return;
    if (!response.ok) {
      if (response.code === 'permission.denied') {
        this.turnOffSearchPermission(settingKey).catch(() => {});
        this.list.hidden = true;
        this.custom.hidden = false;
        this.renderPermissionPanel(t('palette.permissionRevoked'), permission, isTab ? 'tab' : 'bookmark');
        this.setStatus(t('palette.permissionRevoked'), 'error');
      } else {
        this.setStatus(t(isTab ? 'palette.noTabs' : 'palette.noBookmarks'), 'error');
      }
      this.results = [];
      this.activeIndex = -1;
      this.renderResults();
      this.renderPreview();
      return;
    }
    this.results = response.items.map((item, index) => ({
      id: `${mode}-${index}`,
      kind: isTab ? 'tab' : 'bookmark',
      key: isTab ? '@' : '#',
      label: item.title,
      description: item.url,
      meta: isTab ? t('palette.mode.tabs') : t('palette.mode.bookmarks'),
      tab: isTab ? item : null,
      url: isTab ? null : item.url
    }));
    if (!this.results.length) this.setStatus(t(isTab ? 'palette.noTabs' : 'palette.noBookmarks'));
    this.activeIndex = this.results.length ? 0 : -1;
    this.renderResults();
    this.renderPreview();
  }

  async turnOffSearchPermission(settingKey) {
    if (!this.store || this.store.isReadonly()) return;
    try {
      await this.store.updateConfig((draft) => {
        draft.privacy[settingKey] = false;
      });
    } catch {
      // Ignore; UI already reflects revoked permission.
    }
  }

  renderPermissionPanel(message, permission, mode) {
    replaceChildren(this.custom);
    const isTab = mode === 'tab';
    const children = [
      h('h3', { text: t(isTab ? 'palette.mode.tabs' : 'palette.mode.bookmarks') }),
      h('p', { text: message }),
      h('p', {
        text: t(isTab ? 'palette.tabPermissionExplain' : 'palette.bookmarkPermissionExplain')
      })
    ];
    if (permission) {
      const button = h('button', {
        class: 'action primary',
        type: 'button',
        text: t(isTab ? 'palette.enableTabSearch' : 'palette.enableBookmarkSearch')
      });
      button.disabled = this.permissionBusy;
      button.addEventListener('click', async () => {
        if (this.permissionBusy) return;
        this.permissionBusy = true;
        button.disabled = true;
        try {
          const result = await requestOptionalPermission(this.browser, permission);
          if (!result.granted) {
            this.setStatus(
              result.unavailable
                ? t(isTab ? 'palette.tabSearchUnavailable' : 'palette.bookmarkSearchUnavailable')
                : t('palette.permissionDenied'),
              'error'
            );
            return;
          }
          try {
            await this.store.updateConfig((draft) => {
              draft.privacy[isTab ? 'tabSearch' : 'bookmarkSearch'] = true;
            });
          } catch {
            // Permission granted even if config is read-only; search can still run if privacy flag was true.
            if (this.store.isReadonly()) {
              this.setStatus(t('settings.managedConfig'), 'error');
              return;
            }
          }
          this.permissionBusy = false;
          this.update();
        } catch {
          this.setStatus(t('palette.permissionError'), 'error');
        } finally {
          this.permissionBusy = false;
          button.disabled = false;
        }
      });
      children.push(button);
    }
    replaceChildren(this.custom, ...children);
  }

  renderHelp(query) {
    replaceChildren(this.custom);
    const lower = query.toLowerCase();
    const container = h('div', { class: 'custom-help' });
    container.append(
      h('h3', { text: t('palette.helpModes') }),
      h('p', { text: t('palette.helpModesList') }),
      h('h3', { text: t('palette.helpShortcuts') }),
      h(
        'div',
        { class: 'help-grid' },
        h('span', { text: t('palette.enterHint') }),
        h('span', { class: 'muted', text: t('palette.open') }),
        h('span', { text: 'Ctrl/Cmd+Enter' }),
        h('span', { class: 'muted', text: t('common.openNewTab') }),
        h('span', { text: 'Alt+Enter' }),
        h('span', { class: 'muted', text: t('common.openBackgroundTab') }),
        h('span', { text: 'Tab' }),
        h('span', { class: 'muted', text: t('palette.completeSuggestion') }),
        h('span', { text: 'Ctrl/Cmd+Shift+C' }),
        h('span', { class: 'muted', text: t('palette.copyUrl') }),
        h('span', { text: t('palette.closeHint') }),
        h('span', { class: 'muted', text: t('common.close') })
      ),
      h('h3', { text: t('palette.helpUtilities') }),
      h('p', { text: t('palette.helpUtilityExamples') }),
      h('p', { text: t('palette.helpGroups') })
    );
    const commands = this.registry.all().filter((cmd) => {
      if (!lower) return true;
      return (
        cmd.key.toLowerCase().includes(lower) ||
        (cmd.name || '').toLowerCase().includes(lower) ||
        (cmd.url || '').toLowerCase().includes(lower)
      );
    });
    container.append(h('h3', { text: t('palette.helpCommands') }));
    if (!commands.length) {
      container.append(h('p', { text: t('palette.noCommands') }));
    } else {
      const table = h('table', { class: 'help-table' });
      const thead = h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { text: t('palette.entryKey') }),
          h('th', { text: t('palette.entryName') }),
          h('th', { text: t('palette.entryDestination') })
        )
      );
      const tbody = h('tbody');
      for (const cmd of commands) {
        const aliases = cmd.aliases?.length ? ` (${cmd.aliases.join(', ')})` : '';
        tbody.append(
          h(
            'tr',
            {},
            h('td', { text: `${cmd.key}${aliases}` }),
            h('td', { text: cmd.hidden || cmd.hiddenInWorkspace ? '—' : cmd.name || '—' }),
            h('td', { text: cmd.searchTemplate ? `${cmd.url} ${cmd.searchTemplate}` : cmd.url || '—' })
          )
        );
      }
      table.append(thead, tbody);
      container.append(table);
    }
    replaceChildren(this.custom, container);
  }

  renderResults() {
    replaceChildren(this.list);
    this.list.hidden = !this.results.length || this.custom.hidden === false || this.resolution?.type === 'utility';
    if (!this.results.length) {
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    const fragment = document.createDocumentFragment();
    this.results.forEach((result, index) => {
      const selected = index === this.activeIndex;
      const option = h(
        'li',
        {
          class: 'option',
          id: `palette-option-${index}`,
          attrs: {
            role: 'option',
            'aria-selected': selected ? 'true' : 'false',
            'data-index': index
          }
        },
        h('span', { class: 'option-key', text: result.key || '' }),
        h(
          'span',
          { class: 'option-main' },
          h('span', { class: 'option-label', text: result.label || '' }),
          result.description ? h('span', { class: 'option-desc', text: result.description }) : null
        ),
        result.meta ? h('span', { class: 'option-meta', text: result.meta }) : null
      );
      option.addEventListener('click', (event) => {
        this.activeIndex = index;
        this.renderResults();
        this.activateResult(result, event);
      });
      fragment.append(option);
    });
    this.list.append(fragment);
    if (this.activeIndex >= 0) {
      this.input.setAttribute('aria-activedescendant', `palette-option-${this.activeIndex}`);
      const active = this.list.children[this.activeIndex];
      if (active && typeof active.scrollIntoView === 'function') {
        active.scrollIntoView({ block: 'nearest' });
      }
    } else {
      this.input.removeAttribute('aria-activedescendant');
    }
  }

  actionButton(label, iconName, onClick, extraClass = '', ariaLabel = '') {
    const button = h(
      'button',
      { class: `action ${extraClass}`.trim(), type: 'button', attrs: { 'aria-label': ariaLabel || label } },
      iconName ? icon(iconName, 14) : null,
      h('span', { text: label })
    );
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick(event);
    });
    return button;
  }

  renderPreview() {
    const resolution = this.resolution;
    if (!resolution || resolution.type === 'empty' || resolution.type === 'mode') {
      this.preview.hidden = true;
      replaceChildren(this.preview);
      return;
    }
    const preview = this.preview;
    replaceChildren(preview);
    preview.hidden = false;

    if (this.utilityResult) {
      const utility = this.utilityResult;
      if (utility.ok) {
        preview.append(
          h('div', { class: 'preview-head' }, h('span', { class: 'preview-kicker', text: t('palette.mode.utility') })),
          h('div', { class: 'preview-result', text: utility.result, attrs: { 'aria-live': 'polite' } }),
          utility.detail ? h('div', { class: 'preview-row', text: utility.detail }) : null,
          h(
            'div',
            { class: 'preview-actions' },
            this.actionButton(
              t('palette.copyResult'),
              'copy',
              async () => {
                const ok = await copyText(utility.result);
                this.setStatus(ok ? t('palette.resultCopied') : t('common.error'), ok ? '' : 'error');
                emit(this, 'bs-toast', { message: ok ? t('palette.resultCopied') : t('common.error'), tone: ok ? 'success' : 'error' });
              },
              'primary'
            ),
            this.actionButton(t('palette.enterHint'), 'check', async () => {
              const ok = await copyText(utility.result);
              this.setStatus(ok ? t('palette.resultCopied') : t('common.error'), ok ? '' : 'error');
            })
          )
        );
      } else {
        preview.append(
          h('div', { class: 'preview-head' }, h('span', { class: 'preview-kicker', text: t('palette.mode.error') })),
          h('div', { class: 'preview-title', text: translateError(utility) })
        );
      }
      return;
    }

    const res = this.resolution;
    if (res?.type === 'error') {
      preview.append(
        h(
          'div',
          { class: 'preview-head' },
          h('span', { class: 'preview-kicker', text: t('palette.mode.error') }),
          res.key ? h('span', { class: 'preview-title', text: res.key }) : null
        ),
        h('div', { class: 'preview-title', text: translateError(res) }),
        res.params?.missing?.length
          ? h('div', { class: 'preview-row', text: t('palette.previewMissing', { params: res.params.missing.join(', ') }) })
          : null
      );
      return;
    }

    if (res?.type === 'bang-preview') {
      preview.append(
        h(
          'div',
          { class: 'preview-head' },
          h('span', { class: 'preview-kicker', text: t('palette.mode.bangs') }),
          h('span', { class: 'preview-title', text: res.bang.name || res.key })
        ),
        h('div', { class: 'preview-row', text: t('palette.bangNeedsTerm', { key: res.key }) }),
        h('div', { class: 'preview-url', text: res.bang.template })
      );
      return;
    }

    if (this.customMode || res?.type === 'launch-groups') {
      if (res?.type === 'launch-groups') {
        const selected = this.results[Math.max(0, this.activeIndex)] ?? this.results[0];
        if (selected) this.renderGroupPreview(selected.group);
      }
      return;
    }

    if (res?.type === 'launch-group') {
      this.renderGroupPreview(res.group);
      return;
    }

    if (!res || !res.type) {
      preview.hidden = true;
      return;
    }

    if (res.type === 'bang-result') {
      preview.append(
        h(
          'div',
          { class: 'preview-head' },
          h('span', { class: 'preview-kicker', text: t('palette.mode.bangs') }),
          h('span', { class: 'preview-title', text: res.bang.name || res.key })
        ),
        h('div', { class: 'preview-url', text: res.url }),
        h(
          'div',
          { class: 'preview-actions' },
          this.actionButton(t('palette.open'), 'external', () => this.executeCurrent({}), 'primary'),
          this.actionButton(t('palette.openNewTab'), 'external', () => this.executeCurrent({ newTab: true })),
          this.actionButton(t('palette.copyUrl'), 'copy', async () => {
            const ok = await copyText(res.url);
            this.setStatus(ok ? t('palette.copiedUrl') : t('common.error'));
          })
        )
      );
      return;
    }

    if (res.type === 'utility') {
      return;
    }

    const url = res.url || '';
    const browserSearch = res.type === 'search' && usesBrowserDefaultSearch(this.browser);
    const kickerMap = {
      url: t('palette.mode.url'),
      command: t('palette.mode.command'),
      'command-search': t('palette.mode.commandSearch'),
      path: t('palette.mode.path'),
      parameters: t('palette.mode.parameters'),
      localhost: t('palette.mode.localhost'),
      search: browserSearch ? t('palette.typeSearchBrowser') : `${t('palette.typeSearch', { engine: res.engine?.name ?? '' })}`
    };
    const kicker = kickerMap[res.type] ?? t('palette.mode.command');
    const title = browserSearch ? res.query : res.name || res.key || res.query || '';
    const head = h(
      'div',
      { class: 'preview-head' },
      h('span', { class: 'preview-kicker', text: kicker }),
      h('span', { class: 'preview-title', text: title })
    );
    preview.append(head);
    if (res.key) {
      const command = res.command || (res.key ? this.registry.get(res.key) : null);
      const meta = [];
      if (command?.aliases?.length) meta.push(`${t('palette.aliases')}: ${command.aliases.join(', ')}`);
      const children = res.key ? this.registry.childrenOf(res.key) : [];
      if (children.length) meta.push(children.map((c) => c.key).join(' · '));
      if (meta.length) preview.append(h('div', { class: 'preview-row', text: meta.join('  ·  ') }));
    }
    if (res.type === 'error') {
      // handled above
    }
    if (browserSearch) {
      preview.append(h('div', { class: 'preview-row', text: t('palette.previewBrowserSearch') }));
    } else {
      preview.append(h('div', { class: 'preview-url', text: url }));
    }
    if (res.searchTerm) {
      preview.append(h('div', { class: 'preview-row', text: `${t('palette.previewParameters')}: ${res.searchTerm}` }));
    }
    if (res.args?.length) {
      preview.append(h('div', { class: 'preview-row', text: `${t('palette.previewParameters')}: ${res.args.join(', ')}` }));
    }
    if (res.params?.missing?.length) {
      preview.append(h('div', { class: 'preview-row', text: t('palette.previewMissing', { params: res.params.missing.join(', ') }) }));
    }
    const actions = h('div', { class: 'preview-actions' });
    actions.append(
      this.actionButton(t('palette.open'), 'external', () => this.executeCurrent({}), 'primary'),
      this.actionButton(t('palette.openNewTab'), 'external', () => this.executeCurrent({ newTab: true }))
    );
    if (!browserSearch) {
      actions.append(
        this.actionButton(t('palette.copyUrl'), 'copy', async () => {
          const ok = await copyText(url);
          this.setStatus(ok ? t('palette.copiedUrl') : t('common.error'));
          emit(this, 'bs-toast', { message: ok ? t('palette.copiedUrl') : t('common.error'), tone: ok ? 'success' : 'error' });
        })
      );
    }
    const commandKey = res.key && this.registry.get(res.key) ? res.key : '';
    if (commandKey) {
      actions.append(
        this.actionButton(t('palette.editCommand'), 'edit', () => {
          this.close();
          this.app?.openCommandEditor?.(commandKey);
        }),
        this.actionButton(
          t('palette.deleteCommand'),
          'trash',
          () => {
            this.close();
            this.app?.deleteCommandFromPalette?.(commandKey);
          },
          'danger'
        )
      );
    }
    preview.append(actions);
    preview.append(h('div', { class: 'preview-row', text: browserSearch ? t('palette.previewKeyHints') : t('palette.previewKeyHints') }));
  }

  renderGroupPreview(group) {
    const preview = this.preview;
    preview.hidden = false;
    replaceChildren(preview);
    const pending = this.pendingGroupConfirm === group.id || this.pendingGroupConfirm === `${group.id}:window`;
    const pendingWindow = this.pendingGroupConfirm === `${group.id}:window`;
    preview.append(
      h(
        'div',
        { class: 'preview-head' },
        h('span', { class: 'preview-kicker', text: t('palette.mode.launch') }),
        h('span', { class: 'preview-title', text: group.name })
      ),
      h('div', { class: 'preview-row', text: `${group.items.length} URL${group.items.length === 1 ? '' : 's'}` })
    );
    const list = h('ul', { class: 'list' });
    for (const item of group.items.slice(0, 8)) {
      list.append(
        h(
          'li',
          { class: 'option' },
          h('span', { class: 'option-key', text: item.label || '·' }),
          h(
            'span',
            { class: 'option-main' },
            h('span', { class: 'option-label', text: item.label || item.url }),
            h('span', { class: 'option-desc', text: item.url })
          )
        )
      );
    }
    preview.append(list);
    if (group.items.length > 8) {
      preview.append(h('div', { class: 'preview-row', text: settingsGroupLargeWarning(group.items.length) }));
    }
    if (pending) {
      preview.append(h('div', { class: 'preview-title', text: t('palette.groupTooLarge', { count: group.items.length }) }));
    }
    preview.append(
      h(
        'div',
        { class: 'preview-actions' },
        this.actionButton(
          pending ? t('palette.groupConfirm', { count: group.items.length }) : t('palette.openGroup', { count: group.items.length }),
          'external',
          () => this.activateGroup(group, pendingWindow ? { window: true } : {}),
          'primary'
        ),
        this.actionButton(t('palette.openGroupWindow'), 'external', () => this.activateGroup(group, { window: true })),
        this.actionButton(t('settings.launchGroups.background'), 'download', () => this.activateGroup(group, { background: true }))
      )
    );
  }

  onKeyDown(event) {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.results.length) return;
      this.activeIndex = this.activeIndex < 0 ? 0 : (this.activeIndex + 1) % this.results.length;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.results.length) return;
      this.activeIndex =
        this.activeIndex < 0 ? this.results.length - 1 : (this.activeIndex - 1 + this.results.length) % this.results.length;
      this.renderResults();
      this.renderPreview();
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const active = this.activeIndex >= 0 ? this.results[this.activeIndex] : null;
      const target = active?.complete ? active : this.results.find((r) => r.complete);
      if (target?.complete && this.resolution?.type !== 'mode') {
        event.preventDefault();
        this.input.value = target.complete;
        this.activeIndex = -1;
        this.input.focus();
        this.update();
        return;
      }
      if (target?.complete && this.resolution?.mode === 'bang') {
        event.preventDefault();
        this.input.value = target.complete;
        this.update();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const modifiers = {
        newTab: event.ctrlKey || event.metaKey,
        background: event.altKey,
        copy: event.shiftKey && (event.ctrlKey || event.metaKey)
      };
      if (this.activeIndex >= 0 && this.results[this.activeIndex]) {
        this.activateResult(this.results[this.activeIndex], modifiers);
      } else {
        this.executeCurrent(modifiers);
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      this.copyCurrent();
    }
  }

  async copyCurrent() {
    const res = this.resolution;
    if (this.utilityResult?.ok) {
      await copyText(this.utilityResult.result);
      this.setStatus(t('palette.resultCopied'));
      return;
    }
    if (res?.type === 'search' && usesBrowserDefaultSearch(this.browser)) {
      this.setStatus(t('palette.searchCopyUnavailable'), 'error');
      return;
    }
    const url = res?.url;
    if (!url) {
      this.setStatus(t('common.error'), 'error');
      return;
    }
    const ok = await copyText(url);
    this.setStatus(ok ? t('palette.copiedUrl') : t('common.error'), ok ? '' : 'error');
    if (ok) emit(this, 'bs-toast', { message: t('palette.copiedUrl'), tone: 'success' });
  }

  async activateResult(result, modifiers = {}) {
    if (!result) return;
    if (result.kind === 'launch-group') {
      await this.activateGroup(result.group, {});
      return;
    }
    if (result.kind === 'action') {
      this.close();
      await this.app?.runAction?.(result.actionId, this);
      return;
    }
    if (result.kind === 'workspace') {
      await this.switchWorkspace(result.workspaceId);
      return;
    }
    if (result.kind === 'theme') {
      await this.applyThemeEntry(result.themeEntry);
      return;
    }
    if (result.kind === 'utility') {
      const text = result.copy;
      const ok = await copyText(text);
      this.setStatus(ok ? t('palette.resultCopied') : t('common.error'), ok ? '' : 'error');
      if (ok) emit(this, 'bs-toast', { message: t('palette.resultCopied'), tone: 'success' });
      return;
    }
    if (result.kind === 'bang-item') {
      this.input.value = result.complete || '';
      this.update();
      return;
    }
    if (result.kind === 'bang') {
      await this.openUrlWithModifiers(result.url, modifiers);
      return;
    }
    if (result.kind === 'tab') {
      const ok = await activateTab(this.browser, result.tab);
      if (ok.ok) this.close();
      else this.setStatus(t('common.error'), 'error');
      return;
    }
    if (result.kind === 'bookmark') {
      await this.openUrlWithModifiers(result.url, modifiers);
      return;
    }
    if (result.kind === 'command-suggestion') {
      const query = result.executeQuery ?? result.command?.key ?? '';
      if (!query) return;
      const resolution = resolveQuery(query, { config: this.config, registry: this.registry });
      await this.openResolution(resolution, modifiers);
      return;
    }
  }

  async openUrlWithModifiers(url, modifiers = {}) {
    /** @type {'current' | 'newTab' | 'background'} */
    let mode = 'current';
    if (modifiers.newTab) mode = 'newTab';
    else if (modifiers.background) mode = 'background';
    else if (this.config.search.openInNewTab) mode = 'newTab';
    if (modifiers.newTab && modifiers.background) mode = 'background';
    const result = await openUrl(url, { mode, browser: this.browser, win: window });
    if (result.ok) {
      this.close();
    } else {
      this.setStatus(t(result.code === 'open.popup_blocked' ? 'palette.permissionDenied' : 'common.error'), 'error');
    }
  }

  /**
   * Execute a URL-bearing resolution.
   * @param {any} resolution
   * @param {{ newTab?: boolean, background?: boolean }} modifiers
   */
  async openResolution(resolution, modifiers = {}) {
    if (!resolution) return;
    if (resolution.type === 'error') {
      this.setStatus(translateError(resolution), 'error');
      return;
    }
    if (resolution.type === 'utility') {
      const ok = await copyText(resolution.utility.result);
      this.setStatus(ok ? t('palette.resultCopied') : t('common.error'), ok ? '' : 'error');
      return;
    }
    if (resolution.type === 'launch-group') {
      await this.activateGroup(resolution.group, {});
      return;
    }
    if (resolution.type === 'search' && usesBrowserDefaultSearch(this.browser)) {
      /** @type {'current' | 'newTab' | 'background'} */
      let mode = 'current';
      if (modifiers.newTab) mode = 'newTab';
      else if (modifiers.background) mode = 'background';
      else if (this.config.search.openInNewTab) mode = 'newTab';
      if (modifiers.newTab && modifiers.background) mode = 'background';
      const searched = await executeGeneralSearch({
        browser: this.browser,
        config: this.config,
        query: resolution.query,
        resolution,
        mode,
        win: window
      });
      if (searched.ok) this.close();
      else this.setStatus(t(searched.code === 'search.failed' ? 'palette.searchFailed' : 'common.error'), 'error');
      return;
    }
    if (
      resolution.type === 'bang-result' ||
      resolution.type === 'url' ||
      resolution.type === 'command' ||
      resolution.type === 'command-search' ||
      resolution.type === 'path' ||
      resolution.type === 'parameters' ||
      resolution.type === 'localhost' ||
      resolution.type === 'search'
    ) {
      await this.openUrlWithModifiers(resolution.url, modifiers);
      return;
    }
    if (resolution.type === 'bang') {
      const bang = resolveBang(this.config, resolution.query);
      if (bang.type === 'bang-result') await this.openUrlWithModifiers(bang.url, modifiers);
      else this.setStatus(t('palette.bangNeedsTerm', { key: bang.key ?? '' }), 'error');
      return;
    }
    if (resolution.type === 'bang-preview') {
      this.setStatus(t('palette.bangNeedsTerm', { key: resolution.key }), 'error');
    }
  }

  async executeCurrent(modifiers = {}) {
    const resolution = this.resolution;
    if (!resolution || resolution.type === 'empty') return;
    if (resolution.type === 'error') {
      this.setStatus(translateError(resolution), 'error');
      emit(this, 'bs-toast', { message: translateError(resolution), tone: 'error' });
      return;
    }
    if (this.utilityResult) {
      if (this.utilityResult.ok) {
        const ok = await copyText(this.utilityResult.result);
        this.setStatus(ok ? t('palette.resultCopied') : t('common.error'), ok ? '' : 'error');
        if (ok) emit(this, 'bs-toast', { message: t('palette.resultCopied'), tone: 'success' });
      } else {
        this.setStatus(translateError(this.utilityResult), 'error');
      }
      return;
    }
    if (resolution.type === 'launch-group' || resolution.type === 'launch-groups') {
      if (resolution.type === 'launch-group') {
        await this.activateGroup(resolution.group, {});
      }
      return;
    }
    if (resolution.type === 'mode') {
      if (resolution.mode === 'bang') {
        const bang = resolveBang(this.config, resolution.query);
        if (bang.type === 'bang-result') await this.openUrlWithModifiers(bang.url, modifiers);
        else this.setStatus(t('palette.bangNeedsTerm', { key: bang.key ?? '' }), 'error');
      } else if (resolution.mode === 'calculator') {
        const utility = resolveUtility(resolution.query, { mode: 'calc', now: new Date(), locale: getLocaleTag() });
        if (utility?.ok) {
          const ok = await copyText(utility.result);
          this.setStatus(ok ? t('palette.resultCopied') : t('common.error'));
        } else if (utility) {
          this.setStatus(translateError(utility), 'error');
        }
      } else if (resolution.mode === 'tab' || resolution.mode === 'bookmark') {
        if (this.results[0]) await this.activateResult(this.results[0], modifiers);
      }
      return;
    }
    await this.openResolution(resolution, modifiers);
  }

  async activateGroup(group, options) {
    if (!group) return;
    const pendingKey = options.window ? `${group.id}:window` : group.id;
    if (group.items.length > 8 && this.pendingGroupConfirm !== pendingKey) {
      this.pendingGroupConfirm = pendingKey;
      this.renderGroupPreview(group);
      this.setStatus(t('palette.groupTooLarge', { count: group.items.length }), 'error');
      return;
    }
    this.pendingGroupConfirm = '';
    const groupToOpen = options.window ? { ...group, openIn: 'window' } : group;
    if (options.background) groupToOpen.background = true;
    const result = await openLaunchGroup(groupToOpen, {
      browser: this.browser,
      win: window
    });
    if (result.opened > 0) {
      emit(this, 'bs-toast', {
        message:
          result.opened === result.total
            ? t('palette.groupOpened', { count: result.opened, total: result.total })
            : t('settings.launchGroups.partialFailure', { count: result.opened, total: result.total }),
        tone: result.opened === result.total ? 'success' : 'error'
      });
    } else {
      emit(this, 'bs-toast', { message: t('settings.launchGroups.partialFailure', { count: 0, total: result.total }), tone: 'error' });
    }
    if (result.opened > 0) this.close();
  }

  async switchWorkspace(id) {
    if (!this.store) return;
    if (this.config.workspaces.activeId === id) {
      this.close();
      return;
    }
    try {
      await this.store.updateConfig((draft) => {
        draft.workspaces.activeId = id;
      });
      this.close();
      emit(this, 'bs-toast', { message: t('settings.workspaces.saved'), tone: 'success' });
    } catch (error) {
      this.setStatus(translateError(error), 'error');
    }
  }

  async applyThemeEntry(entry) {
    if (!entry || !this.store) return;
    try {
      await this.store.updateConfig((draft) => {
        Object.assign(draft.appearance, entry.apply());
      });
      this.close();
      emit(this, 'bs-toast', { message: t('palette.applyTheme'), tone: 'success' });
    } catch (error) {
      this.setStatus(translateError(error), 'error');
    }
  }
}

function settingsGroupLargeWarning(count) {
  return t('palette.groupTooLarge', { count });
}

if (!customElements.get('command-palette')) customElements.define('command-palette', CommandPalette);
