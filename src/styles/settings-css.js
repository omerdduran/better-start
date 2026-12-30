// Settings panel styles (Shadow DOM). Uses global design tokens.
export const SETTINGS_CSS = `
* { box-sizing: border-box; }
:host { position: relative; z-index: 250; }
dialog.settings-dialog {
  width: min(1040px, 94vw);
  height: min(800px, 92vh);
  max-height: 92vh;
  padding: 0;
  border: var(--border-width) solid var(--color-border);
  border-radius: calc(var(--border-radius) * 0.88 * var(--radius-factor, 1));
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: 0 28px 88px rgba(0, 0, 0, 0.3);
  overflow: hidden;
}
dialog.settings-dialog[open] { display: flex; flex-direction: column; }
dialog.settings-dialog::backdrop { background: var(--color-overlay); backdrop-filter: blur(4px); }
.header { display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--color-border); flex: none; }
.header h2 { margin: 0; font-size: 1.02rem; font-weight: 680; letter-spacing: -0.01em; white-space: nowrap; }
.search-wrap { flex: 1; display: flex; justify-content: flex-end; }
.search-wrap input { width: min(300px, 100%); font: inherit; font-size: 0.8rem; color: var(--color-text); background: color-mix(in srgb, var(--color-background) 65%, transparent); border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.4); padding: 6px 9px; min-height: 32px; }
.search-wrap input::placeholder { color: var(--color-muted); }
.close-btn { width: 32px; height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; background: transparent; color: var(--color-text-subtle); border-radius: calc(var(--border-radius) * 0.4); cursor: pointer; }
.close-btn:hover { color: var(--color-text); border-color: var(--color-border); }
.layout { display: grid; grid-template-columns: 200px minmax(0, 1fr); flex: 1; min-height: 0; }
nav.nav { border-right: 1px solid var(--color-border); padding: 12px 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; background: color-mix(in srgb, var(--color-background) 42%, transparent); }
nav.nav button { text-align: left; border: 0; background: transparent; color: var(--color-text-subtle); padding: 8px 11px; border-radius: calc(var(--border-radius) * 0.42); cursor: pointer; font: inherit; font-size: 0.82rem; display: flex; align-items: center; gap: 8px; }
nav.nav button:hover { color: var(--color-text); background: color-mix(in srgb, var(--color-text) 5%, transparent); }
nav.nav button[aria-current="true"] { color: var(--color-text); background: color-mix(in srgb, var(--color-accent) 11%, transparent); box-shadow: inset 2px 0 0 var(--color-accent); font-weight: 640; }
nav.nav button:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.content { overflow-y: auto; padding: 20px 24px 30px; min-width: 0; scrollbar-gutter: stable; }
.content h3.section-title { margin: 0 0 4px; font-size: 1.08rem; font-weight: 680; letter-spacing: -0.01em; }
.content p.section-desc { margin: 0 0 16px; color: var(--color-text-subtle); font-size: 0.82rem; line-height: 1.5; }
.setting-group { border-top: 1px solid color-mix(in srgb, var(--color-border) 82%, transparent); padding-top: 15px; margin-top: 18px; }
.setting-group:first-of-type { border-top: 0; padding-top: 0; margin-top: 0; }
.setting-group > h4 { margin: 0 0 8px; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.075em; color: var(--color-text-subtle); font-weight: 680; }
.setting-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 8px 0; flex-wrap: wrap; }
.setting-row.vertical { flex-direction: column; align-items: stretch; gap: 6px; }
.setting-row[hidden] { display: none; }
.setting-label { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 180px; }
.setting-label span.label { font-size: 0.84rem; font-weight: 520; color: var(--color-text); }
.setting-label span.hint { font-size: 0.74rem; color: var(--color-text-subtle); line-height: 1.45; }
.setting-control { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; max-width: 100%; }
.setting-control input[type="text"], .setting-control input[type="url"], .setting-control input[type="number"], .setting-control input[type="search"], .setting-control input[type="datetime-local"], .setting-control select, .setting-control textarea, input.text, select.select, textarea.textarea {
  font: inherit; font-size: 0.82rem; color: var(--color-text); background: color-mix(in srgb, var(--color-background) 65%, transparent);
  border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.4); padding: 6px 9px; min-height: 32px; min-width: 0;
}
input[type="text"], input[type="url"], input[type="number"], input[type="password"] { width: 240px; max-width: 100%; }
select, .setting-control select { min-width: 190px; max-width: 100%; }
input.wide, select.wide { width: 320px; max-width: 100%; }
.setting-row.vertical > input.text, .setting-row.vertical > textarea { width: 100%; max-width: 100%; }
textarea { width: 100%; resize: vertical; min-height: 70px; line-height: 1.45; }
input::placeholder, textarea::placeholder { color: var(--color-muted); }
input[type="number"] { width: 90px; }
input[type="range"] { width: 150px; accent-color: var(--color-accent); }
input[type="color"] { width: 38px; height: 30px; padding: 0; border: 1px solid var(--color-border); border-radius: 4px; background: transparent; }
input[type="checkbox"] { accent-color: var(--color-accent); }
button.btn { font: inherit; font-size: 0.78rem; font-weight: 540; padding: 6px 11px; min-height: 32px; border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.4); background: transparent; color: var(--color-text); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
button.btn:hover { border-color: var(--color-accent); }
button.btn.primary { background: var(--color-accent); border-color: var(--color-accent); color: var(--color-accent-text); }
button.btn.danger { color: var(--color-error); border-color: color-mix(in srgb, var(--color-error) 45%, var(--color-border)); }
button.btn.ghost { border-color: transparent; color: var(--color-text-subtle); }
button.btn.icon { padding: 0; width: 30px; height: 30px; min-width: 30px; justify-content: center; }
button.btn:disabled { opacity: 0.55; cursor: default; }
.switch { position: relative; display: inline-flex; align-items: center; cursor: pointer; width: 36px; height: 20px; flex: none; }
.switch input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; z-index: 2; }
.switch input:disabled { cursor: default; }
.switch input:focus-visible + .track { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.switch .track { width: 36px; height: 20px; border-radius: 999px; background: color-mix(in srgb, var(--color-text) 20%, transparent); border: 1px solid var(--color-border); transition: background var(--transition-speed); position: relative; flex: none; }
.switch .track::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--color-surface); transition: transform var(--transition-speed); box-shadow: 0 1px 2px rgba(0,0,0,.25); }
.switch input:checked + .track { background: var(--color-accent); border-color: var(--color-accent); }
.switch input:checked + .track::after { transform: translateX(16px); background: var(--color-accent-text); }
.switch input:disabled + .track { opacity: 0.5; }
.inline-error { color: var(--color-error); font-size: 0.72rem; margin: 4px 0 0; }
.inline-note { color: var(--color-text-subtle); font-size: 0.75rem; line-height: 1.5; margin: 4px 0 0; }
.badge { font-size: 0.64rem; border: 1px solid var(--color-border); border-radius: 999px; padding: 1px 6px; color: var(--color-text-subtle); white-space: nowrap; }
.badge.accent { border-color: var(--color-accent); color: var(--color-accent); }
.banner { border: 1px solid var(--color-border); background: color-mix(in srgb, var(--color-background) 70%, transparent); border-radius: calc(var(--border-radius) * 0.5); padding: 10px 13px; font-size: 0.79rem; line-height: 1.5; color: var(--color-text-subtle); margin-bottom: 14px; }
.banner.warn { border-color: color-mix(in srgb, var(--color-warning) 55%, var(--color-border)); color: var(--color-warning); }
.banner.error { border-color: var(--color-error); color: var(--color-error); }
.code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.76rem; background: color-mix(in srgb, var(--color-text) 6%, transparent); padding: 1px 4px; border-radius: 4px; overflow-wrap: anywhere; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; }
.thumb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 9px; }
.thumb { border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.45); padding: 8px 9px; background: transparent; color: var(--color-text); text-align: left; cursor: pointer; font: inherit; font-size: 0.77rem; display: flex; flex-direction: column; gap: 5px; }
.thumb:hover { border-color: color-mix(in srgb, var(--color-accent) 55%, var(--color-border)); }
.thumb[aria-pressed="true"] { border-color: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-accent); }
.thumb .swatch { display: flex; height: 18px; border-radius: 4px; overflow: hidden; border: 1px solid var(--color-border); }
.thumb .swatch span { flex: 1; }
.item-list { display: flex; flex-direction: column; gap: 4px; }
.list-item { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent); border-radius: calc(var(--border-radius) * 0.45); flex-wrap: wrap; background: color-mix(in srgb, var(--color-surface) 55%, transparent); }
.list-item .grow { flex: 1; min-width: 140px; }
.list-item .key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; font-weight: 600; color: var(--color-accent); min-width: 2.2ch; }
.list-item .name { font-size: 0.83rem; overflow-wrap: anywhere; }
.list-item .sub { font-size: 0.69rem; color: var(--color-text-subtle); overflow-wrap: anywhere; }
.list-item.hidden-in-workspace { opacity: 0.6; }
.form-grid { display: flex; flex-direction: column; gap: 9px; border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.6); padding: 13px; margin-top: 12px; background: color-mix(in srgb, var(--color-background) 42%, transparent); }
.form-grid h4 { margin: 0 0 2px; font-size: 0.82rem; }
.form-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.form-row > label, .form-field { display: flex; flex-direction: column; gap: 3px; font-size: 0.72rem; color: var(--color-text-subtle); flex: 1; min-width: 130px; }
.form-field input, .form-field select, .form-field textarea { width: 100%; }
.form-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px; align-items: center; }
.content > .form-actions { margin: 4px 0 12px; }
.content > .form-actions input[type="search"] { margin-left: auto; width: 210px; }
.cmd-row { padding: 6px 9px; gap: 6px; }
.cmd-row .setting-control { gap: 2px; }
.cmd-row .btn.icon { width: 28px; height: 28px; min-height: 28px; min-width: 28px; padding: 0; }
.cmd-row .sub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.setting-group > h4 { margin-top: 14px; }
.setting-group > h4:first-child { margin-top: 0; }
.setting-group > .item-list + .inline-note { margin-top: 7px; }
.preview-box { border: 1px dashed var(--color-border); border-radius: calc(var(--border-radius) * 0.5); padding: 8px 10px; font-size: 0.76rem; color: var(--color-text-subtle); overflow-wrap: anywhere; }
.preview-box strong { color: var(--color-text); }
.workspace-layout { display: grid; grid-template-columns: minmax(160px, 220px) minmax(0, 1fr); gap: 14px; align-items: start; }
.workspace-list { display: flex; flex-direction: column; gap: 4px; }
.workspace-item { display: flex; align-items: center; gap: 4px; }
.workspace-item button.select { flex: 1; text-align: left; font: inherit; font-size: 0.8rem; padding: 6px 8px; border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.4); background: transparent; color: var(--color-text); cursor: pointer; display: flex; gap: 6px; align-items: center; }
.workspace-item button.select[aria-current="true"] { border-color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 9%, transparent); }
.workspace-editor { border: 1px solid var(--color-border); border-radius: calc(var(--border-radius) * 0.6); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.workspace-editor h4 { margin: 0; font-size: 0.86rem; }
.no-matches { padding: 24px 8px; color: var(--color-text-subtle); font-size: 0.85rem; text-align: center; }
dialog.confirm-dialog { border: var(--border-width) solid var(--color-border); border-radius: calc(var(--border-radius) * 0.65); background: var(--color-elevated); color: var(--color-text); padding: 18px; width: min(420px, 90vw); box-shadow: 0 20px 60px rgba(0,0,0,.3); }
dialog.confirm-dialog::backdrop { background: var(--color-overlay); }
dialog.confirm-dialog h3 { margin: 0 0 8px; font-size: 0.95rem; }
dialog.confirm-dialog p { margin: 0 0 14px; font-size: 0.8rem; color: var(--color-text-subtle); line-height: 1.5; }
dialog.confirm-dialog .actions { display: flex; justify-content: flex-end; gap: 8px; }
.color-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 6px 12px; }
.color-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 0.78rem; }
.shortcut-capture { font-family: ui-monospace, monospace; font-size: 0.76rem; min-width: 110px; text-align: center; }
.help-list { margin: 6px 0 0; padding-left: 18px; font-size: 0.78rem; color: var(--color-text-subtle); line-height: 1.6; }
.about-links { display: flex; flex-direction: column; gap: 6px; font-size: 0.8rem; }
.about-links a { color: var(--color-accent); }
.kbd { font-family: ui-monospace, monospace; font-size: 0.72rem; border: 1px solid var(--color-border); border-radius: 4px; padding: 1px 5px; }
/* ---------- Visual style identities ---------- */
:host-context(html[data-style='industrial']) dialog.settings-dialog { border-radius: 2px; border-color: color-mix(in srgb, var(--color-text) 38%, var(--color-border)); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.22); }
:host-context(html[data-style='industrial']) .header { border-bottom-color: color-mix(in srgb, var(--color-text) 25%, transparent); }
:host-context(html[data-style='industrial']) .header h2 { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.88rem; }
:host-context(html[data-style='industrial']) nav.nav { background: transparent; border-right-color: color-mix(in srgb, var(--color-text) 22%, transparent); }
:host-context(html[data-style='industrial']) nav.nav button { border-radius: 1px; text-transform: uppercase; letter-spacing: 0.07em; font-size: 0.68rem; font-weight: 650; }
:host-context(html[data-style='industrial']) nav.nav button[aria-current="true"] { background: color-mix(in srgb, var(--color-text) 7%, transparent); box-shadow: inset 3px 0 0 var(--color-text); }
:host-context(html[data-style='industrial']) button.btn,
:host-context(html[data-style='industrial']) .setting-control input[type="text"],
:host-context(html[data-style='industrial']) .setting-control input[type="url"],
:host-context(html[data-style='industrial']) .setting-control input[type="number"],
:host-context(html[data-style='industrial']) .setting-control select,
:host-context(html[data-style='industrial']) .form-grid,
:host-context(html[data-style='industrial']) .list-item,
:host-context(html[data-style='industrial']) .thumb,
:host-context(html[data-style='industrial']) .banner { border-radius: 1px; }
:host-context(html[data-style='industrial']) .setting-group > h4 { font-family: ui-monospace, monospace; color: var(--color-text); }
:host-context(html[data-style='industrial']) .thumb .swatch { border-radius: 1px; }

:host-context(html[data-style='swiss']) dialog.settings-dialog { border-radius: 0; border-color: var(--color-text); box-shadow: 0 24px 70px rgba(0, 0, 0, 0.22); }
:host-context(html[data-style='swiss']) .header { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='swiss']) .header h2 { text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.88rem; }
:host-context(html[data-style='swiss']) nav.nav { border-right: 2px solid var(--color-text); background: var(--color-surface); }
:host-context(html[data-style='swiss']) nav.nav button { border-radius: 0; text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.68rem; font-weight: 650; }
:host-context(html[data-style='swiss']) nav.nav button[aria-current="true"] { background: transparent; box-shadow: inset 4px 0 0 var(--color-accent); }
:host-context(html[data-style='swiss']) button.btn,
:host-context(html[data-style='swiss']) .setting-control input[type="text"],
:host-context(html[data-style='swiss']) .setting-control input[type="url"],
:host-context(html[data-style='swiss']) .setting-control input[type="number"],
:host-context(html[data-style='swiss']) .setting-control select,
:host-context(html[data-style='swiss']) .form-grid,
:host-context(html[data-style='swiss']) .list-item,
:host-context(html[data-style='swiss']) .thumb,
:host-context(html[data-style='swiss']) .banner,
:host-context(html[data-style='swiss']) .search-wrap input { border-radius: 0; }
:host-context(html[data-style='swiss']) button.btn { text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.7rem; }
:host-context(html[data-style='swiss']) .banner { border-left: 4px solid var(--color-accent); }
:host-context(html[data-style='swiss']) .form-grid { border-color: var(--color-text); }
:host-context(html[data-style='swiss']) .setting-group { border-top-color: color-mix(in srgb, var(--color-text) 35%, transparent); }

:host-context(html[data-style='editorial']) dialog.settings-dialog { border-radius: 3px; border-color: color-mix(in srgb, var(--color-text) 35%, transparent); }
:host-context(html[data-style='editorial']) .header h2 { font-family: var(--font-family); font-style: italic; font-weight: 520; font-size: 1.12rem; }
:host-context(html[data-style='editorial']) nav.nav { background: transparent; }
:host-context(html[data-style='editorial']) nav.nav button { border-radius: 0; font-style: italic; }
:host-context(html[data-style='editorial']) nav.nav button[aria-current="true"] { background: transparent; box-shadow: inset 0 -1px 0 var(--color-accent); }
:host-context(html[data-style='editorial']) .content h3.section-title { font-style: italic; font-weight: 520; font-size: 1.16rem; }
:host-context(html[data-style='editorial']) .setting-group > h4 { font-family: var(--font-family); text-transform: none; font-style: italic; font-size: 0.86rem; letter-spacing: 0; font-weight: 520; color: var(--color-text); }
:host-context(html[data-style='editorial']) button.btn { border-radius: 0; border-width: 0 0 1px; background: transparent; font-style: italic; }
:host-context(html[data-style='editorial']) button.btn.primary { background: transparent; color: var(--color-accent); border-color: var(--color-accent); }
:host-context(html[data-style='editorial']) .setting-control input[type="text"],
:host-context(html[data-style='editorial']) .setting-control input[type="url"],
:host-context(html[data-style='editorial']) .setting-control input[type="number"],
:host-context(html[data-style='editorial']) .setting-control select,
:host-context(html[data-style='editorial']) .search-wrap input { border-radius: 0; border-width: 0 0 1px; background: transparent; }
:host-context(html[data-style='editorial']) .form-grid { border-radius: 0; border-width: 1px 0; background: transparent; }
:host-context(html[data-style='editorial']) .banner { border-radius: 0; border-width: 0 0 1px; background: transparent; font-style: italic; }

:host-context(html[data-style='brutalist']) dialog.settings-dialog { border-radius: 0; border-width: 2px; border-color: var(--color-text); box-shadow: 8px 8px 0 var(--color-text); }
:host-context(html[data-style='brutalist']) .header { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='brutalist']) .header h2 { font-weight: 800; text-transform: uppercase; }
:host-context(html[data-style='brutalist']) nav.nav { border-right: 2px solid var(--color-text); background: var(--color-surface); }
:host-context(html[data-style='brutalist']) nav.nav button { border-radius: 0; border: 1px solid transparent; text-transform: uppercase; font-weight: 700; font-size: 0.72rem; }
:host-context(html[data-style='brutalist']) nav.nav button[aria-current="true"] { background: var(--color-accent); color: var(--color-accent-text); border: 2px solid var(--color-text); box-shadow: none; }
:host-context(html[data-style='brutalist']) button.btn,
:host-context(html[data-style='brutalist']) .setting-control input[type="text"],
:host-context(html[data-style='brutalist']) .setting-control input[type="url"],
:host-context(html[data-style='brutalist']) .setting-control input[type="number"],
:host-context(html[data-style='brutalist']) .setting-control select,
:host-context(html[data-style='brutalist']) .form-grid,
:host-context(html[data-style='brutalist']) .list-item,
:host-context(html[data-style='brutalist']) .thumb,
:host-context(html[data-style='brutalist']) .banner,
:host-context(html[data-style='brutalist']) .search-wrap input { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='brutalist']) button.btn { font-weight: 750; text-transform: uppercase; font-size: 0.7rem; }
:host-context(html[data-style='brutalist']) button.btn.primary { box-shadow: 2px 2px 0 var(--color-text); }
:host-context(html[data-style='brutalist']) .switch .track { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='brutalist']) .switch .track::after { border-radius: 0; }
:host-context(html[data-style='brutalist']) .banner { box-shadow: 3px 3px 0 var(--color-text); }
:host-context(html[data-style='brutalist']) .thumb .swatch { border-radius: 0; border-width: 2px; }

:host-context(html[data-style='terminal']) dialog.settings-dialog { border-radius: 0; border-color: color-mix(in srgb, var(--color-text) 44%, transparent); font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; box-shadow: 0 20px 52px rgba(0, 0, 0, 0.34); }
:host-context(html[data-style='terminal']) .header { border-bottom-style: dashed; }
:host-context(html[data-style='terminal']) .header h2 { font-family: ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.86rem; }
:host-context(html[data-style='terminal']) .header h2::before { content: '> '; color: var(--color-accent); }
:host-context(html[data-style='terminal']) nav.nav { background: transparent; border-right-style: dashed; }
:host-context(html[data-style='terminal']) nav.nav button { border-radius: 0; font-family: ui-monospace, monospace; font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.04em; }
:host-context(html[data-style='terminal']) nav.nav button[aria-current="true"] { background: color-mix(in srgb, var(--color-accent) 10%, transparent); box-shadow: inset 3px 0 0 var(--color-accent); }
:host-context(html[data-style='terminal']) button.btn,
:host-context(html[data-style='terminal']) .setting-control input[type="text"],
:host-context(html[data-style='terminal']) .setting-control input[type="url"],
:host-context(html[data-style='terminal']) .setting-control input[type="number"],
:host-context(html[data-style='terminal']) .setting-control select,
:host-context(html[data-style='terminal']) .form-grid,
:host-context(html[data-style='terminal']) .list-item,
:host-context(html[data-style='terminal']) .thumb,
:host-context(html[data-style='terminal']) .banner,
:host-context(html[data-style='terminal']) .search-wrap input { border-radius: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
:host-context(html[data-style='terminal']) .form-grid,
:host-context(html[data-style='terminal']) .banner { border-style: dashed; }
:host-context(html[data-style='terminal']) .inline-note,
:host-context(html[data-style='terminal']) .setting-label span.hint { font-family: ui-monospace, monospace; }

:host-context(html[data-style='paper']) dialog.settings-dialog { border-radius: 4px; border-color: color-mix(in srgb, #7f6848 42%, var(--color-border)); background: color-mix(in srgb, #fff8e9 84%, var(--color-surface)); box-shadow: 0 26px 72px rgba(70, 50, 22, 0.26); }
:host-context(html[data-style='paper']) .header { border-bottom-color: color-mix(in srgb, #7f6848 30%, transparent); }
:host-context(html[data-style='paper']) .header h2 { font-style: italic; font-weight: 560; }
:host-context(html[data-style='paper']) nav.nav { background: color-mix(in srgb, #f4e6cd 30%, transparent); border-right-color: color-mix(in srgb, #7f6848 28%, transparent); }
:host-context(html[data-style='paper']) nav.nav button { border-radius: 3px; }
:host-context(html[data-style='paper']) nav.nav button[aria-current="true"] { background: color-mix(in srgb, #e8d6b4 48%, transparent); box-shadow: inset 2px 0 0 color-mix(in srgb, #7f6848 70%, var(--color-accent)); }
:host-context(html[data-style='paper']) button.btn,
:host-context(html[data-style='paper']) .setting-control input[type="text"],
:host-context(html[data-style='paper']) .setting-control input[type="url"],
:host-context(html[data-style='paper']) .setting-control input[type="number"],
:host-context(html[data-style='paper']) .setting-control select,
:host-context(html[data-style='paper']) .form-grid,
:host-context(html[data-style='paper']) .list-item,
:host-context(html[data-style='paper']) .thumb,
:host-context(html[data-style='paper']) .banner,
:host-context(html[data-style='paper']) .search-wrap input { border-radius: 3px; border-color: color-mix(in srgb, #7f6848 32%, transparent); }
:host-context(html[data-style='paper']) .content h3.section-title { font-style: italic; font-weight: 560; }
:host-context(html[data-style='paper']) .setting-group > h4 { font-family: var(--font-family); font-style: italic; text-transform: none; letter-spacing: 0; font-size: 0.86rem; color: color-mix(in srgb, var(--color-text) 82%, #4d3a21); }

:host-context(html[data-style='e-ink']) dialog.settings-dialog { border-radius: 0; border-color: var(--color-text); background: var(--color-background); box-shadow: none; }
:host-context(html[data-style='e-ink']) dialog.settings-dialog::backdrop { backdrop-filter: none; }
:host-context(html[data-style='e-ink']) .header { border-bottom-color: var(--color-text); }
:host-context(html[data-style='e-ink']) nav.nav { background: transparent; border-right-color: var(--color-text); }
:host-context(html[data-style='e-ink']) nav.nav button { border-radius: 0; }
:host-context(html[data-style='e-ink']) nav.nav button[aria-current="true"] { background: transparent; box-shadow: none; text-decoration: underline; text-underline-offset: 3px; color: var(--color-text); }
:host-context(html[data-style='e-ink']) button.btn,
:host-context(html[data-style='e-ink']) .setting-control input[type="text"],
:host-context(html[data-style='e-ink']) .setting-control input[type="url"],
:host-context(html[data-style='e-ink']) .setting-control input[type="number"],
:host-context(html[data-style='e-ink']) .setting-control select,
:host-context(html[data-style='e-ink']) .form-grid,
:host-context(html[data-style='e-ink']) .list-item,
:host-context(html[data-style='e-ink']) .thumb,
:host-context(html[data-style='e-ink']) .banner,
:host-context(html[data-style='e-ink']) .search-wrap input { border-radius: 0; border-color: var(--color-text); background: transparent; box-shadow: none; }
:host-context(html[data-style='e-ink']) button.btn.primary { background: var(--color-text); color: var(--color-background); }
:host-context(html[data-style='e-ink']) .switch .track { border-radius: 0; border-color: var(--color-text); }
:host-context(html[data-style='e-ink']) .switch .track::after { border-radius: 0; }
:host-context(html[data-style='e-ink']) .banner { border-left: 4px solid var(--color-text); }
:host-context(html[data-style='e-ink']) .thumb .swatch { border-radius: 0; border-color: var(--color-text); }

:host-context(html[data-style='glass']) dialog.settings-dialog { border-radius: calc(var(--border-radius) * 1.3); border-color: color-mix(in srgb, #ffffff 42%, var(--color-border)); background: color-mix(in srgb, var(--color-surface) 68%, transparent); backdrop-filter: blur(30px) saturate(150%); box-shadow: 0 30px 90px rgba(0, 0, 0, 0.3), inset 0 1px 0 color-mix(in srgb, #ffffff 42%, transparent); }
:host-context(html[data-style='glass']) dialog.settings-dialog::backdrop { backdrop-filter: blur(12px) saturate(130%); }
:host-context(html[data-style='glass']) .header,
:host-context(html[data-style='glass']) nav.nav { border-color: color-mix(in srgb, var(--color-border) 50%, transparent); }
:host-context(html[data-style='glass']) nav.nav { background: color-mix(in srgb, var(--color-surface) 28%, transparent); }
:host-context(html[data-style='glass']) nav.nav button { border-radius: 999px; padding-left: 13px; }
:host-context(html[data-style='glass']) nav.nav button[aria-current="true"] { box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 35%, transparent); }
:host-context(html[data-style='glass']) button.btn,
:host-context(html[data-style='glass']) .setting-control input[type="text"],
:host-context(html[data-style='glass']) .setting-control input[type="url"],
:host-context(html[data-style='glass']) .setting-control input[type="number"],
:host-context(html[data-style='glass']) .setting-control select,
:host-context(html[data-style='glass']) .form-grid,
:host-context(html[data-style='glass']) .list-item,
:host-context(html[data-style='glass']) .thumb,
:host-context(html[data-style='glass']) .banner,
:host-context(html[data-style='glass']) .search-wrap input { border-radius: 11px; background: color-mix(in srgb, var(--color-surface) 42%, transparent); border-color: color-mix(in srgb, #ffffff 28%, var(--color-border)); }
:host-context(html[data-style='glass']) button.btn { border-radius: 999px; }
:host-context(html[data-style='glass']) .banner { backdrop-filter: blur(16px); }
@media (prefers-reduced-transparency: reduce) {
  :host-context(html[data-style='glass']) dialog.settings-dialog,
  :host-context(html[data-style='glass']) .banner { background: var(--color-surface); backdrop-filter: none; }
}

:host-context(html[data-style='bento']) dialog.settings-dialog { border-radius: 16px; }
:host-context(html[data-style='bento']) .header { padding: 16px 20px; }
:host-context(html[data-style='bento']) nav.nav { padding: 12px 10px; }
:host-context(html[data-style='bento']) nav.nav button { border-radius: 10px; padding: 9px 12px; }
:host-context(html[data-style='bento']) nav.nav button[aria-current="true"] { box-shadow: none; }
:host-context(html[data-style='bento']) button.btn,
:host-context(html[data-style='bento']) .setting-control input[type="text"],
:host-context(html[data-style='bento']) .setting-control input[type="url"],
:host-context(html[data-style='bento']) .setting-control input[type="number"],
:host-context(html[data-style='bento']) .setting-control select,
:host-context(html[data-style='bento']) .form-grid,
:host-context(html[data-style='bento']) .list-item,
:host-context(html[data-style='bento']) .thumb,
:host-context(html[data-style='bento']) .banner,
:host-context(html[data-style='bento']) .search-wrap input { border-radius: 10px; }
:host-context(html[data-style='bento']) .form-grid { background: var(--color-surface); box-shadow: 0 3px 12px rgba(0, 0, 0, 0.05); }
:host-context(html[data-style='bento']) .list-item { background: var(--color-surface); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04); }

:host-context(html[data-style='bauhaus']) dialog.settings-dialog { border-radius: 0; border-width: 2px; border-color: var(--color-text); box-shadow: none; }
:host-context(html[data-style='bauhaus']) .header { border-bottom: 2px solid var(--color-text); }
:host-context(html[data-style='bauhaus']) .header h2 { text-transform: uppercase; letter-spacing: 0.07em; font-weight: 800; font-size: 0.9rem; }
:host-context(html[data-style='bauhaus']) nav.nav { background: transparent; border-right: 2px solid var(--color-text); }
:host-context(html[data-style='bauhaus']) nav.nav button { border-radius: 0; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 650; font-size: 0.7rem; }
:host-context(html[data-style='bauhaus']) nav.nav button[aria-current="true"] { background: var(--color-accent); color: var(--color-accent-text); box-shadow: none; border-left: 5px solid var(--color-text); }
:host-context(html[data-style='bauhaus']) button.btn,
:host-context(html[data-style='bauhaus']) .setting-control input[type="text"],
:host-context(html[data-style='bauhaus']) .setting-control input[type="url"],
:host-context(html[data-style='bauhaus']) .setting-control input[type="number"],
:host-context(html[data-style='bauhaus']) .setting-control select,
:host-context(html[data-style='bauhaus']) .form-grid,
:host-context(html[data-style='bauhaus']) .list-item,
:host-context(html[data-style='bauhaus']) .thumb,
:host-context(html[data-style='bauhaus']) .banner,
:host-context(html[data-style='bauhaus']) .search-wrap input { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='bauhaus']) button.btn { text-transform: uppercase; font-weight: 750; font-size: 0.68rem; letter-spacing: 0.05em; }
:host-context(html[data-style='bauhaus']) .form-grid { border-top: 6px solid var(--color-accent); }
:host-context(html[data-style='bauhaus']) .banner { border-left: 6px solid var(--color-accent); }
:host-context(html[data-style='bauhaus']) .setting-group > h4 { color: var(--color-text); font-weight: 800; }
:host-context(html[data-style='bauhaus']) .switch .track { border-radius: 0; border-width: 2px; border-color: var(--color-text); }
:host-context(html[data-style='bauhaus']) .switch .track::after { border-radius: 0; }
:host-context(html[data-style='bauhaus']) .thumb .swatch { border-radius: 0; border-width: 2px; }

:host-context(html[data-style='monochrome']) dialog.settings-dialog { border-radius: 0; border-color: var(--color-text); box-shadow: 0 24px 64px rgba(0, 0, 0, 0.32); }
:host-context(html[data-style='monochrome']) .header { border-bottom-color: var(--color-text); }
:host-context(html[data-style='monochrome']) nav.nav { background: transparent; border-right-color: var(--color-text); }
:host-context(html[data-style='monochrome']) nav.nav button { border-radius: 0; }
:host-context(html[data-style='monochrome']) nav.nav button[aria-current="true"] { box-shadow: inset 3px 0 0 var(--color-text); background: color-mix(in srgb, var(--color-text) 8%, transparent); }
:host-context(html[data-style='monochrome']) button.btn,
:host-context(html[data-style='monochrome']) .setting-control input[type="text"],
:host-context(html[data-style='monochrome']) .setting-control input[type="url"],
:host-context(html[data-style='monochrome']) .setting-control input[type="number"],
:host-context(html[data-style='monochrome']) .setting-control select,
:host-context(html[data-style='monochrome']) .form-grid,
:host-context(html[data-style='monochrome']) .list-item,
:host-context(html[data-style='monochrome']) .thumb,
:host-context(html[data-style='monochrome']) .banner,
:host-context(html[data-style='monochrome']) .search-wrap input { border-radius: 0; border-color: var(--color-text); }
:host-context(html[data-style='monochrome']) .banner { border-left: 4px solid var(--color-text); }
:host-context(html[data-style='monochrome']) .thumb .swatch { border-radius: 0; }

@media (max-width: 760px) {
  dialog.settings-dialog { width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; }
  .layout { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
  nav.nav { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--color-border); padding: 6px; }
  nav.nav button { white-space: nowrap; }
  .content { padding: 14px 14px 28px; }
  .workspace-layout { grid-template-columns: 1fr; }
  .grid-2 { grid-template-columns: 1fr; }
  .header h2 { display: none; }
}
`;
