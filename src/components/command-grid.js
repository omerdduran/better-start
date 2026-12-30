// @ts-check
import { createRegistry } from '../core/commands/registry.js';
import { openUrl } from '../platform/tabs.js';
import { h, icon, replaceChildren } from './dom.js';

const STYLES = `
:host { display: block; width: 100%; max-width: var(--content-max-width, 960px); }
.commands { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--grid-columns, 4), minmax(0, 1fr)); gap: 8px 10px; }
.command {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; min-height: 46px;
  color: var(--color-text); text-decoration: none; border-radius: calc(var(--border-radius) * 0.62);
  transition: background var(--transition-speed), color var(--transition-speed), border-color var(--transition-speed), box-shadow var(--transition-speed);
  border: 1px solid transparent; background: transparent;
}
.command:hover { background: color-mix(in srgb, var(--color-accent) 8%, transparent); border-color: color-mix(in srgb, var(--color-accent) 22%, transparent); }
.command:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; color: var(--color-text); background: color-mix(in srgb, var(--color-accent) 8%, transparent); }
.key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.77rem; font-weight: 650; color: var(--color-accent); min-width: 2.3ch; text-align: center; }
.name { font-size: 0.94rem; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cmd-icon { display: inline-flex; color: var(--color-muted); flex: none; align-items: center; justify-content: center; }
:host([data-icons="false"]) .cmd-icon { display: none; }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 18px 24px; align-items: start; }
.column-title { margin: 0 0 8px; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-subtle); font-weight: 650; }
.column-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.column-list .command { min-height: 36px; padding: 6px 8px; }
.empty { color: var(--color-text-subtle); font-size: 0.9rem; text-align: center; padding: 12px; }
@media (max-width: 640px) {
  .commands { grid-template-columns: repeat(min(var(--grid-columns, 4), 2), minmax(0, 1fr)); gap: 6px; }
  .command { padding: 8px 9px; min-height: 42px; gap: 8px; }
}
:host([data-layout="list"]) .commands,
:host([data-layout="sidebar"]) .commands,
:host([data-layout="terminal"]) .commands,
:host([data-layout="typography"]) .commands {
  grid-template-columns: 1fr;
  gap: 2px;
}
:host([data-layout="list"]) .command { min-height: 36px; padding: 6px 10px; }
:host([data-layout="typography"]) .command { justify-content: center; }
:host([data-layout="typography"]) .key { display: none; }
:host([data-layout="terminal"]) .command { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-radius: 0; padding-left: 2px; }
:host([data-layout="columns"]) .commands { display: none; }
:host([data-layout="minimal"]) .commands,
:host([data-layout="command"]) .commands,
:host([data-layout="blank"]) .commands { display: none; }
:host([data-layout="minimal"]) .columns,
:host([data-layout="command"]) .columns,
:host([data-layout="blank"]) .columns { display: none; }
:host([data-layout="columns"]) .columns { display: grid; }
:host([data-layout="grid"]) .commands { gap: calc(var(--content-spacing, 16px) * 0.55); }

/* ---------- Visual style identities ---------- */
:host-context(html[data-style='industrial']) .commands { gap: 6px; }
:host-context(html[data-style='industrial']) .command {
  border: 1px solid color-mix(in srgb, var(--color-text) 16%, transparent);
  border-radius: 2px; background: color-mix(in srgb, var(--color-surface) 45%, transparent);
  min-height: 44px; padding: 9px 11px; gap: 9px;
}
:host-context(html[data-style='industrial']) .command:hover {
  border-color: var(--color-text); background: var(--color-surface);
}
:host-context(html[data-style='industrial']) .key {
  font-size: 0.67rem; font-weight: 700; color: var(--color-text); background: color-mix(in srgb, var(--color-text) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-text) 20%, transparent); border-radius: 1px; padding: 2px 4px; min-width: 21px;
}
:host-context(html[data-style='industrial']) .name {
  font-size: 0.78rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.075em;
}
:host-context(html[data-style='industrial']) .cmd-icon { color: var(--color-text-subtle); }

:host-context(html[data-style='swiss']) .commands {
  gap: 0; border-top: 1px solid var(--color-text); border-left: 1px solid var(--color-text);
  background: var(--color-surface);
}
:host-context(html[data-style='swiss']) .command {
  border-radius: 0; border: 0; border-right: 1px solid color-mix(in srgb, var(--color-text) 28%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--color-text) 28%, transparent);
  min-height: 54px; padding: 12px 12px; background: transparent; gap: 9px;
}
:host-context(html[data-style='swiss']) .command:hover { background: color-mix(in srgb, var(--color-accent) 9%, transparent); }
:host-context(html[data-style='swiss']) .key {
  color: var(--color-text-subtle); font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.06em; min-width: 21px;
}
:host-context(html[data-style='swiss']) .name { font-size: 0.94rem; font-weight: 650; letter-spacing: -0.005em; }
:host-context(html[data-style='swiss']) .cmd-icon { display: none; }

:host-context(html[data-style='editorial']) .commands { gap: 4px 22px; }
:host-context(html[data-style='editorial']) .command {
  border-radius: 0; border: 0; border-bottom: 1px solid color-mix(in srgb, var(--color-text) 18%, transparent);
  padding: 10px 2px 8px; min-height: 50px; align-items: baseline; gap: 9px; background: transparent;
}
:host-context(html[data-style='editorial']) .command:hover { background: transparent; border-bottom-color: var(--color-accent); }
:host-context(html[data-style='editorial']) .cmd-icon { display: none; }
:host-context(html[data-style='editorial']) .key {
  color: var(--color-accent); font-family: var(--font-family); font-style: italic; font-weight: 400; font-size: 0.82rem; min-width: 1.6ch;
}
:host-context(html[data-style='editorial']) .name { font-size: 1.03rem; font-weight: 500; letter-spacing: 0.005em; }

:host-context(html[data-style='brutalist']) .commands { gap: 12px; }
:host-context(html[data-style='brutalist']) .command {
  border: 2px solid var(--color-text); border-radius: 0; background: var(--color-surface);
  box-shadow: 3px 3px 0 var(--color-text); min-height: 50px; padding: 10px 11px;
}
:host-context(html[data-style='brutalist']) .command:hover {
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface)); box-shadow: 4px 4px 0 var(--color-accent);
  transform: translate(-1px, -1px);
}
:host-context(html[data-style='brutalist']) .key { color: var(--color-text); font-weight: 800; font-size: 0.8rem; }
:host-context(html[data-style='brutalist']) .name { font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; font-size: 0.86rem; }

:host-context(html[data-style='terminal']) .commands { gap: 0; }
:host-context(html[data-style='terminal']) .command {
  border-radius: 0; border: 0; border-bottom: 1px dashed color-mix(in srgb, var(--color-text) 16%, transparent);
  min-height: 38px; padding: 5px 2px; gap: 8px;
}
:host-context(html[data-style='terminal']) .command::before {
  content: '>'; color: var(--color-accent); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.76rem; flex: none;
}
:host-context(html[data-style='terminal']) .command:hover { background: color-mix(in srgb, var(--color-accent) 9%, transparent); border-bottom-color: var(--color-accent); }
:host-context(html[data-style='terminal']) .cmd-icon { display: none; }
:host-context(html[data-style='terminal']) .key { color: var(--color-accent); font-size: 0.76rem; min-width: 2.2ch; }
:host-context(html[data-style='terminal']) .name { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.84rem; }

:host-context(html[data-style='paper']) .commands { gap: 6px 12px; }
:host-context(html[data-style='paper']) .command {
  border-radius: 3px; border: 1px solid transparent; border-bottom-color: color-mix(in srgb, #7f6848 26%, transparent);
  padding: 9px 10px; min-height: 48px;
}
:host-context(html[data-style='paper']) .command:hover {
  background: color-mix(in srgb, #fff8e9 55%, transparent); border-color: color-mix(in srgb, #7f6848 35%, transparent);
}
:host-context(html[data-style='paper']) .key { color: color-mix(in srgb, var(--color-accent) 82%, #5c4527); font-style: italic; }
:host-context(html[data-style='paper']) .name { font-size: 0.97rem; letter-spacing: 0.005em; }

:host-context(html[data-style='e-ink']) .commands {
  gap: 0; border-top: 1px solid var(--color-text); border-left: 1px solid var(--color-text);
}
:host-context(html[data-style='e-ink']) .command {
  border-radius: 0; border: 0; border-right: 1px solid var(--color-text); border-bottom: 1px solid var(--color-text);
  background: transparent; min-height: 46px; padding: 9px 10px; box-shadow: none;
}
:host-context(html[data-style='e-ink']) .command:hover { background: color-mix(in srgb, var(--color-text) 9%, transparent); }
:host-context(html[data-style='e-ink']) .key { color: var(--color-text); font-weight: 800; }
:host-context(html[data-style='e-ink']) .cmd-icon { color: var(--color-text); }

:host-context(html[data-style='glass']) .commands { gap: 10px; }
:host-context(html[data-style='glass']) .command {
  border-radius: calc(var(--border-radius) * 1.1); border: 1px solid color-mix(in srgb, var(--color-border) 55%, transparent);
  background: color-mix(in srgb, var(--color-surface) 42%, transparent);
  backdrop-filter: blur(16px) saturate(135%);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.06), inset 0 1px 0 color-mix(in srgb, #ffffff 30%, transparent);
  min-height: 48px; padding: 10px 13px;
}
:host-context(html[data-style='glass']) .command:hover {
  background: color-mix(in srgb, var(--color-surface) 66%, transparent);
  border-color: color-mix(in srgb, var(--color-accent) 38%, var(--color-border));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.1), inset 0 1px 0 color-mix(in srgb, #ffffff 40%, transparent);
}
@media (prefers-reduced-transparency: reduce) {
  :host-context(html[data-style='glass']) .command { background: var(--color-surface); backdrop-filter: none; }
}

:host-context(html[data-style='bento']) .commands { gap: 10px; }
:host-context(html[data-style='bento']) .command {
  display: grid; grid-template-columns: 30px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 10px; row-gap: 2px;
  align-items: center; min-height: 68px; padding: 11px 12px; border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  background: var(--color-surface); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06);
}
:host-context(html[data-style='bento']) .command:hover {
  border-color: color-mix(in srgb, var(--color-accent) 42%, var(--color-border));
  box-shadow: 0 7px 20px rgba(0, 0, 0, 0.1); background: var(--color-surface);
}
:host-context(html[data-style='bento']) .cmd-icon {
  grid-row: 1 / 3; width: 30px; height: 30px; border-radius: 9px; justify-content: center;
  background: color-mix(in srgb, var(--color-accent) 12%, transparent); color: var(--color-accent);
}
:host-context(html[data-style='bento']) .key { grid-column: 2; text-align: left; font-size: 0.66rem; color: var(--color-text-subtle); min-width: 0; }
:host-context(html[data-style='bento']) .name { grid-column: 2; font-weight: 650; font-size: 0.92rem; text-align: left; }

:host-context(html[data-style='bauhaus']) .commands { gap: 10px; }
:host-context(html[data-style='bauhaus']) .command {
  border: 2px solid var(--color-text); border-radius: 0; background: transparent; min-height: 50px; padding: 9px 10px; gap: 10px;
}
:host-context(html[data-style='bauhaus']) .command:hover { background: var(--color-surface); }
:host-context(html[data-style='bauhaus']) .cmd-icon { display: none; }
:host-context(html[data-style='bauhaus']) .key {
  width: 26px; height: 26px; min-width: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
  background: var(--color-accent); color: var(--color-accent-text); font-weight: 800; font-size: 0.72rem; border: 2px solid var(--color-text);
}
:host-context(html[data-style='bauhaus']) .name { font-weight: 650; letter-spacing: 0.005em; }

:host-context(html[data-style='monochrome']) .command {
  border-radius: 3px; border-color: transparent; color: var(--color-text);
}
:host-context(html[data-style='monochrome']) .command:hover { background: color-mix(in srgb, var(--color-text) 8%, transparent); border-color: color-mix(in srgb, var(--color-text) 55%, transparent); }
:host-context(html[data-style='monochrome']) .key { color: var(--color-text); font-weight: 800; }
:host-context(html[data-style='monochrome']) .name { font-weight: 600; }
`;

export class CommandGrid extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    /** @type {any} */
    this.store = null;
    /** @type {any} */
    this.browser = null;
    this.unsubscribe = null;
    this.lastSignature = '';
    const style = document.createElement('style');
    style.textContent = STYLES;
    this.root = h('div');
    this.root.addEventListener('click', (event) => this.onClick(event));
    this.shadowRoot.append(style, this.root);
  }

  setStore(store, browser) {
    this.store = store;
    this.browser = browser;
    this.render(store.getConfig());
    this.unsubscribe = store.subscribe((state) => {
      const signature = JSON.stringify({
        commands: state.config.commands,
        workspaces: state.config.workspaces,
        columns: state.config.appearance.layoutConfig.columns,
        showIcons: state.config.appearance.layoutConfig.showIcons,
        showCommands: state.config.appearance.layoutConfig.showCommands,
        openInNewTab: state.config.search.openInNewTab
      });
      if (signature !== this.lastSignature) {
        this.lastSignature = signature;
        this.render(state.config);
      }
    });
  }

  disconnectedCallback() {
    if (this.unsubscribe) this.unsubscribe();
  }

  render(config) {
    this.lastSignature = JSON.stringify({
      commands: config.commands,
      workspaces: config.workspaces,
      columns: config.appearance.layoutConfig.columns,
      showIcons: config.appearance.layoutConfig.showIcons,
      showCommands: config.appearance.layoutConfig.showCommands,
      openInNewTab: config.search.openInNewTab
    });
    const layout = config.appearance.layout;
    const lc = config.appearance.layoutConfig;
    this.dataset.icons = lc.showIcons === false ? 'false' : 'true';
    this.dataset.layout = layout;
    if (lc.showCommands === false) {
      replaceChildren(this.root);
      return;
    }
    const registry = createRegistry(config);
    const commands = registry.visible();
    if (!commands.length) {
      replaceChildren(this.root, h('p', { class: 'empty', text: 'No commands' }));
      return;
    }
    if (layout === 'columns') {
      const groups = new Map();
      for (const cmd of commands) {
        const category = cmd.category || 'Links';
        if (!groups.has(category)) groups.set(category, []);
        groups.get(category).push(cmd);
      }
      const columns = h('div', { class: 'columns' });
      for (const [category, list] of groups) {
        const ul = h('ul', { class: 'column-list' });
        for (const cmd of list) ul.append(this.renderLink(cmd, config));
        columns.append(h('section', { class: 'command-column' }, h('h3', { class: 'column-title', text: category }), ul));
      }
      replaceChildren(this.root, columns);
      return;
    }
    const list = h('ul', { class: 'commands', attrs: { 'aria-label': 'Commands' } });
    for (const cmd of commands) list.append(this.renderLink(cmd, config));
    replaceChildren(this.root, list);
  }

  renderLink(command, config) {
    const iconName = command.searchTemplate ? 'search' : command.localhost ? 'clock' : 'link';
    const link = h(
      'a',
      {
        class: 'command',
        href: command.url,
        rel: 'noopener noreferrer',
        dataset: { key: command.key }
      },
      config.appearance.layoutConfig.showIcons === false ? null : h('span', { class: 'cmd-icon' }, icon(iconName, 14)),
      h('span', { class: 'key', text: command.key }),
      h('span', { class: 'name', text: command.name })
    );
    if (config.search.openInNewTab) link.target = '_blank';
    return h('li', {}, link);
  }

  async onClick(event) {
    const anchor = event.target.closest('a.command');
    if (!anchor) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const config = this.store.getConfig();
    // Same-tab links inside an embedded iframe must navigate the top window.
    if (!config.search.openInNewTab) {
      event.preventDefault();
      await openUrl(anchor.href, { mode: 'current', browser: this.browser, win: window });
    } else if (window.top !== window.self) {
      // _blank from iframe opens a new top-level tab; add noopener via rel already.
    }
  }
}

if (!customElements.get('command-grid')) customElements.define('command-grid', CommandGrid);
