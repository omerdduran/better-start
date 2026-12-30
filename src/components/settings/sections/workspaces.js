// @ts-check
import { LAYOUTS, PALETTES } from '../../../core/appearance.js';
import { createRegistry } from '../../../core/commands/registry.js';
import { deepClone } from '../../../core/utils.js';
import { validateConfig } from '../../../core/validation.js';
import {
  addWorkspace,
  deleteWorkspace,
  duplicateWorkspace,
  renameWorkspace,
  reorderWorkspace,
  restoreDefaultWorkspace
} from '../../../core/workspaces.js';
import { openLaunchGroup } from '../../../platform/tabs.js';
import { h, icon, inputRow, t, translateError } from '../controls.js';
import { banner, disabledIfReadonly, sectionHeader, updateConfig } from '../helpers.js';

const WIDGET_IDS = [
  'clock',
  'weather',
  'calendar',
  'countdown',
  'notes',
  'pomodoro',
  'todo',
  'stopwatch',
  'timer',
  'yearProgress',
  'weekNumber',
  'readingList',
  'sunrise'
];

/**
 * @param {any} ctx
 */
export function renderWorkspaces(ctx) {
  const config = ctx.store.getConfig();
  const root = h('div');
  root.append(sectionHeader(t('settings.workspaces.title'), t('settings.workspaces.intro')));

  const active = config.workspaces.items.find((/** @type {any} */ w) => w.id === config.workspaces.activeId) ?? config.workspaces.items[0];

  // Workspace list
  const listGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.workspaces.list') }));
  const list = h('div', { class: 'workspace-list' });
  config.workspaces.items.forEach((ws, index) => {
    const selectBtn = h(
      'button',
      { type: 'button', class: 'select', attrs: { 'aria-current': ws.id === config.workspaces.activeId ? 'true' : 'false' } },
      ws.icon ? h('span', { class: 'badge', text: ws.icon }) : null,
      h('span', { text: ws.name }),
      ws.id === config.workspaces.activeId ? h('span', { class: 'badge accent', text: t('settings.workspaces.active') }) : null
    );
    selectBtn.addEventListener('click', async () => {
      if (ws.id === config.workspaces.activeId) return;
      await updateConfig(ctx, (draft) => {
        draft.workspaces.activeId = ws.id;
      });
      ctx.panel.showSection('workspaces');
    });
    const row = h('div', { class: 'workspace-item' }, selectBtn);
    const up = h(
      'button',
      {
        type: 'button',
        class: 'btn icon ghost',
        title: t('common.moveUp'),
        attrs: { 'aria-label': `${t('common.moveUp')}: ${ws.name}`, disabled: ctx.readonly || index === 0 }
      },
      icon('up', 14)
    );
    up.addEventListener('click', async () => {
      const ok = await updateConfig(ctx, (draft) => {
        reorderWorkspace(draft, ws.id, -1);
      });
      if (ok) ctx.panel.showSection('workspaces');
    });
    const down = h(
      'button',
      {
        type: 'button',
        class: 'btn icon ghost',
        title: t('common.moveDown'),
        attrs: {
          'aria-label': `${t('common.moveDown')}: ${ws.name}`,
          disabled: ctx.readonly || index === config.workspaces.items.length - 1
        }
      },
      icon('down', 14)
    );
    down.addEventListener('click', async () => {
      const ok = await updateConfig(ctx, (draft) => {
        reorderWorkspace(draft, ws.id, 1);
      });
      if (ok) ctx.panel.showSection('workspaces');
    });
    row.append(up, down);
    list.append(row);
  });
  listGroup.append(list);

  const actionsRow = h('div', { class: 'form-actions' });
  const addBtn = h('button', { type: 'button', class: 'btn primary', text: t('settings.workspaces.add'), disabled: ctx.readonly });
  addBtn.addEventListener('click', async () => {
    if (ctx.readonly) return;
    if (ctx.store.getConfig().workspaces.items.length >= 50) {
      ctx.toast(t('validation.workspace.id'), 'error');
      return;
    }
    const ok = await updateConfig(ctx, (draft) => {
      const id = addWorkspace(draft, { name: t('settings.workspaces.addName') });
      draft.workspaces.activeId = id;
    });
    if (ok) {
      ctx.toast(t('settings.workspaces.created'), 'success');
      ctx.panel.showSection('workspaces');
    }
  });
  const dupBtn = h('button', { type: 'button', class: 'btn', text: t('settings.workspaces.duplicate'), disabled: ctx.readonly });
  dupBtn.addEventListener('click', async () => {
    if (ctx.readonly) return;
    let created = false;
    const ok = await updateConfig(ctx, (draft) => {
      const id = duplicateWorkspace(draft, active.id);
      if (!id) return;
      draft.workspaces.activeId = id;
      created = true;
    });
    if (ok && created) {
      ctx.toast(t('settings.workspaces.created'), 'success');
      ctx.panel.showSection('workspaces');
    }
  });
  const delBtn = h('button', {
    type: 'button',
    class: 'btn danger',
    text: t('settings.workspaces.delete'),
    disabled: ctx.readonly || config.workspaces.items.length <= 1
  });
  delBtn.addEventListener('click', async () => {
    if (config.workspaces.items.length <= 1) {
      ctx.toast(t('settings.workspaces.lastWorkspace'), 'error');
      return;
    }
    const ok = await ctx.confirm({
      title: t('settings.workspaces.delete'),
      body: t('settings.workspaces.confirmDelete', { name: active.name }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    let failure = null;
    const deleted = await updateConfig(ctx, (draft) => {
      const result = deleteWorkspace(draft, active.id);
      if (!result.ok) {
        failure = result.code;
        throw Object.assign(new Error('workspace delete'), { code: result.code });
      }
    });
    if (deleted) {
      ctx.toast(t('settings.workspaces.deleted'), 'success');
      ctx.panel.showSection('workspaces');
    } else if (failure === 'workspace.last') {
      ctx.toast(t('settings.workspaces.lastWorkspace'), 'error');
    }
  });
  const restoreBtn = h('button', {
    type: 'button',
    class: 'btn ghost',
    text: t('settings.workspaces.restoreDefault'),
    disabled: ctx.readonly
  });
  restoreBtn.addEventListener('click', async () => {
    const done = await updateConfig(ctx, (draft) => {
      const existing = draft.workspaces.items.find((/** @type {any} */ w) => w.id === 'default');
      if (existing) {
        existing.name = 'Default';
        existing.icon = '';
        existing.palette = '';
        existing.themeMode = '';
        existing.layout = '';
        existing.background = null;
        existing.layoutConfig = {};
        existing.widgets = {};
        existing.commands = { extra: {}, hidden: [], order: [], overrides: {} };
      } else {
        restoreDefaultWorkspace(draft);
      }
      draft.workspaces.activeId = 'default';
    });
    if (done) {
      ctx.toast(t('settings.workspaces.defaultRestored'), 'success');
      ctx.panel.showSection('workspaces');
    }
  });
  actionsRow.append(addBtn, dupBtn, delBtn, restoreBtn);
  listGroup.append(actionsRow);
  root.append(listGroup);

  // Workspace editor
  const editor = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.workspaces.editor') }));
  const editorForm = h('div', { class: 'workspace-editor' });
  editorForm.append(
    inputRow({
      label: t('settings.workspaces.name'),
      value: active.name,
      disabled: ctx.readonly,
      onChange: async (value) => {
        const name = value.trim();
        if (!name) {
          ctx.toast(t('validation.workspace.name'), 'error');
          ctx.panel.showSection('workspaces');
          return;
        }
        const ok = await updateConfig(ctx, (draft) => {
          renameWorkspace(draft, active.id, name);
        });
        if (ok) {
          ctx.toast(t('settings.workspaces.saved'), 'success');
          ctx.panel.showSection('workspaces');
        }
      }
    })
  );
  editorForm.append(
    inputRow({
      label: t('settings.workspaces.icon'),
      hint: t('settings.workspaces.iconHint'),
      value: active.icon,
      maxLength: 8,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
          if (ws) ws.icon = value.trim().slice(0, 8);
        })
    })
  );
  const paletteSelect = h('select', { class: 'select', disabled: ctx.readonly, attrs: { 'aria-label': t('settings.workspaces.palette') } });
  paletteSelect.append(h('option', { value: '', text: t('settings.workspaces.inherit') }));
  for (const p of PALETTES) paletteSelect.append(h('option', { value: p.id, text: t(`theme.palette.${p.id}`) }));
  paletteSelect.value = active.palette || '';
  paletteSelect.addEventListener('change', () =>
    updateConfig(ctx, (draft) => {
      const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
      if (ws) ws.palette = paletteSelect.value;
    })
  );
  editorForm.append(
    h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.workspaces.palette') })),
      h('div', { class: 'setting-control' }, paletteSelect)
    )
  );

  const modeSelect = h('select', { class: 'select', disabled: ctx.readonly, attrs: { 'aria-label': t('settings.workspaces.themeMode') } });
  modeSelect.append(h('option', { value: '', text: t('settings.workspaces.inherit') }));
  for (const mode of ['system', 'light', 'dark', 'custom']) modeSelect.append(h('option', { value: mode, text: t(`theme.mode.${mode}`) }));
  modeSelect.value = active.themeMode || '';
  modeSelect.addEventListener('change', () =>
    updateConfig(ctx, (draft) => {
      const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
      if (ws) ws.themeMode = modeSelect.value;
    })
  );
  editorForm.append(
    h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.workspaces.themeMode') })),
      h('div', { class: 'setting-control' }, modeSelect)
    )
  );

  const layoutSelect = h('select', { class: 'select', disabled: ctx.readonly, attrs: { 'aria-label': t('settings.workspaces.layout') } });
  layoutSelect.append(h('option', { value: '', text: t('settings.workspaces.inherit') }));
  for (const layout of LAYOUTS) layoutSelect.append(h('option', { value: layout, text: t(`theme.layout.${layout}`) }));
  layoutSelect.value = active.layout || '';
  layoutSelect.addEventListener('change', () =>
    updateConfig(ctx, (draft) => {
      const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
      if (ws) ws.layout = layoutSelect.value;
    })
  );
  editorForm.append(
    h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.workspaces.layout') })),
      h('div', { class: 'setting-control' }, layoutSelect)
    )
  );

  // Widget overrides
  editorForm.append(h('h4', { text: t('settings.workspaces.widgets') }));
  const widgetGrid = h('div', { class: 'grid-2' });
  for (const id of WIDGET_IDS) {
    const current = active.widgets?.[id]?.enabled;
    const select = h('select', { class: 'select', disabled: ctx.readonly });
    select.append(h('option', { value: 'inherit', text: t('settings.workspaces.inherit') }));
    select.append(h('option', { value: 'on', text: t('settings.workspaces.on') }));
    select.append(h('option', { value: 'off', text: t('settings.workspaces.off') }));
    select.value = current === undefined ? 'inherit' : current ? 'on' : 'off';
    select.addEventListener('change', async () => {
      await updateConfig(ctx, (draft) => {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
        if (!ws) return;
        if (!ws.widgets) ws.widgets = {};
        if (select.value === 'inherit') delete ws.widgets[id];
        else ws.widgets[id] = { enabled: select.value === 'on' };
      });
    });
    widgetGrid.append(h('label', { class: 'form-field' }, h('span', { text: t(`settings.widgets.${id}`) || id }), select));
  }
  editorForm.append(widgetGrid);

  // Hidden commands
  editorForm.append(
    h('h4', { text: t('settings.workspaces.hiddenCommands') }),
    h('p', { class: 'inline-note', text: t('settings.workspaces.hiddenCommandsHint') })
  );
  const hiddenGrid = h('div', { class: 'grid-2' });
  const globalConfig = deepClone(config);
  globalConfig.workspaces.items = [{ id: 'global', name: 'Global', commands: { extra: {}, hidden: [], order: [], overrides: {} } }];
  globalConfig.workspaces.activeId = 'global';
  const globalRegistry = createRegistry(globalConfig);
  for (const cmd of globalRegistry.list()) {
    const checkbox = h('input', { type: 'checkbox', checked: active.commands?.hidden?.includes(cmd.key) === true, disabled: ctx.readonly });
    checkbox.addEventListener('change', async () => {
      await updateConfig(ctx, (draft) => {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
        if (!ws) return;
        ws.commands.hidden = checkbox.checked
          ? [...new Set([...ws.commands.hidden, cmd.key])]
          : ws.commands.hidden.filter((/** @type {string} */ k) => k !== cmd.key);
      });
    });
    hiddenGrid.append(
      h(
        'label',
        { class: 'row', style: { fontSize: '0.78rem' } },
        checkbox,
        h('span', { text: `${cmd.key} — ${cmd.name || t('settings.commands.hidden')}` })
      )
    );
  }
  editorForm.append(hiddenGrid);

  // Background override JSON
  editorForm.append(
    h('h4', { text: t('settings.workspaces.background') }),
    h('p', { class: 'inline-note', text: t('settings.workspaces.noCustomBackground') })
  );
  const bgTextarea = h('textarea', {
    class: 'textarea',
    attrs: {
      rows: '3',
      'aria-label': t('settings.workspaces.backgroundJson'),
      placeholder: '{"type":"gradient","gradient":"linear-gradient(135deg, #111827, #1f2937)"}'
    },
    disabled: ctx.readonly
  });
  bgTextarea.value = active.background ? JSON.stringify(active.background, null, 2) : '';
  const bgError = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const bgApply = h('button', { type: 'button', class: 'btn', text: t('settings.workspaces.saveJson'), disabled: ctx.readonly });
  bgApply.addEventListener('click', async () => {
    bgError.textContent = '';
    const text = bgTextarea.value.trim();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        bgError.textContent = t('settings.workspaces.backgroundInvalid');
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        bgError.textContent = t('settings.workspaces.backgroundInvalid');
        return;
      }
    }
    let validationError = null;
    try {
      await ctx.store.updateConfig((draft) => {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === active.id);
        if (!ws) return;
        ws.background = parsed;
        const check = validateConfig(draft);
        if (!check.ok) {
          validationError = check.errors[0];
          throw new Error('invalid');
        }
      });
      ctx.toast(t('settings.workspaces.saved'), 'success');
      ctx.panel.showSection('workspaces');
    } catch (error) {
      bgError.textContent = validationError ? translateError(validationError) : translateError(error);
    }
  });
  editorForm.append(
    h(
      'label',
      { class: 'form-field' },
      h('span', { text: t('settings.workspaces.backgroundJson') }),
      bgTextarea,
      h('span', { class: 'inline-note', text: t('settings.workspaces.backgroundJsonHint') })
    ),
    h('div', { class: 'form-actions' }, bgApply),
    bgError
  );
  editor.append(editorForm);
  root.append(editor);

  // Launch groups
  root.append(renderLaunchGroups(ctx, config));

  return disabledIfReadonly(ctx, root);
}

/**
 * @param {any} ctx
 * @param {any} config
 */
function renderLaunchGroups(ctx, config) {
  let state = ctx.panel.sectionState.get('launchGroups');
  if (!state) {
    state = { editingId: null, isNew: false };
    ctx.panel.sectionState.set('launchGroups', state);
  }
  const group = h(
    'div',
    { class: 'setting-group' },
    h('h4', { text: t('settings.launchGroups.title') }),
    h('p', { class: 'inline-note', text: t('settings.launchGroups.intro') })
  );
  const groups = config.launchGroups ?? [];
  const list = h('div', { class: 'item-list' });
  groups.forEach((g, index) => {
    const row = h(
      'div',
      { class: 'list-item' },
      h(
        'span',
        { class: 'grow' },
        h('div', { class: 'name', text: g.name }),
        h('div', {
          class: 'sub',
          text: `${g.items.length} item${g.items.length === 1 ? '' : 's'} · ${g.openIn === 'window' ? t('settings.launchGroups.window') : t('settings.launchGroups.tabs')}`
        })
      )
    );
    const actions = h('span', { class: 'setting-control' });
    const up = h('button', {
      type: 'button',
      class: 'btn icon ghost',
      text: '↑',
      attrs: { 'aria-label': `${t('common.moveUp')}: ${g.name}`, disabled: ctx.readonly || index === 0 }
    });
    up.addEventListener('click', () => moveGroup(ctx, g.id, -1));
    const down = h('button', {
      type: 'button',
      class: 'btn icon ghost',
      text: '↓',
      attrs: { 'aria-label': `${t('common.moveDown')}: ${g.name}`, disabled: ctx.readonly || index === groups.length - 1 }
    });
    down.addEventListener('click', () => moveGroup(ctx, g.id, 1));
    const edit = h('button', { type: 'button', class: 'btn', text: t('common.edit'), attrs: { disabled: ctx.readonly } });
    edit.addEventListener('click', () => {
      state.editingId = g.id;
      state.isNew = false;
      ctx.panel.showSection('workspaces');
    });
    const open = h('button', {
      type: 'button',
      class: 'btn',
      text: t('settings.launchGroups.openNow'),
      attrs: { disabled: ctx.readonly || g.items.length === 0 }
    });
    open.addEventListener('click', async () => {
      if (g.items.length > 8) {
        const ok = await ctx.confirm({
          title: t('settings.launchGroups.openNow'),
          body: t('palette.groupTooLarge', { count: g.items.length }),
          confirmLabel: t('settings.launchGroups.openNow')
        });
        if (!ok) return;
      }
      const result = await openLaunchGroup(g, { browser: ctx.browser, win: window });
      ctx.toast(
        result.opened === result.total
          ? t('settings.launchGroups.opened', { count: result.opened, total: result.total })
          : t('settings.launchGroups.partialFailure', { count: result.opened, total: result.total }),
        result.opened === result.total ? 'success' : 'error'
      );
    });
    const del = h('button', {
      type: 'button',
      class: 'btn danger icon',
      text: t('settings.launchGroups.delete'),
      attrs: { 'aria-label': `${t('settings.launchGroups.delete')}: ${g.name}`, disabled: ctx.readonly }
    });
    del.addEventListener('click', async () => {
      const ok = await ctx.confirm({
        title: t('settings.launchGroups.delete'),
        body: t('settings.launchGroups.confirmDelete', { name: g.name }),
        confirmLabel: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      const deleted = await updateConfig(ctx, (draft) => {
        draft.launchGroups = draft.launchGroups.filter((/** @type {any} */ item) => item.id !== g.id);
      });
      if (deleted) {
        if (state.editingId === g.id) state.editingId = null;
        ctx.panel.showSection('workspaces');
      }
    });
    actions.append(up, down, edit, open, del);
    row.append(actions);
    list.append(row);
  });
  if (!groups.length) list.append(h('p', { class: 'inline-note', text: t('settings.launchGroups.empty') }));
  group.append(list);

  const add = h('button', { type: 'button', class: 'btn primary', text: t('settings.launchGroups.add'), disabled: ctx.readonly });
  add.addEventListener('click', () => {
    state.editingId = null;
    state.isNew = true;
    ctx.panel.showSection('workspaces');
  });
  group.append(h('div', { class: 'form-actions' }, add), h('p', { class: 'inline-note', text: t('settings.launchGroups.largeWarning') }));

  if (state.isNew || state.editingId) {
    const editing = groups.find((/** @type {any} */ g) => g.id === state.editingId) ?? null;
    group.append(buildGroupEditor(ctx, { state, editing }));
  }
  return group;
}

/**
 * @param {any} ctx
 * @param {{ state: any, editing: any }} opts
 */
function buildGroupEditor(ctx, opts) {
  const { state, editing } = opts;
  const form = h('form', { class: 'form-grid' });
  form.append(h('h4', { text: state.isNew ? t('settings.launchGroups.add') : t('common.edit') }));
  const nameInput = h('input', {
    type: 'text',
    value: editing?.name ?? '',
    placeholder: t('settings.launchGroups.name'),
    attrs: { 'aria-label': t('settings.launchGroups.name'), maxlength: '80' }
  });
  const openSelect = h('select', { class: 'select' });
  openSelect.append(h('option', { value: 'tabs', text: t('settings.launchGroups.tabs') }));
  openSelect.append(h('option', { value: 'window', text: t('settings.launchGroups.window') }));
  openSelect.value = editing?.openIn === 'window' ? 'window' : 'tabs';
  const backgroundCheck = h('input', { type: 'checkbox', checked: editing?.background === true });
  const pinnedCheck = h('input', { type: 'checkbox', checked: editing?.pinned === true });
  form.append(h('label', { class: 'form-field' }, h('span', { text: t('settings.launchGroups.name') }), nameInput));
  form.append(
    h(
      'div',
      { class: 'form-row' },
      h('label', { class: 'form-field' }, h('span', { text: t('settings.launchGroups.openIn') }), openSelect),
      h(
        'label',
        { class: 'row', style: { fontSize: '0.78rem' } },
        backgroundCheck,
        h('span', { text: t('settings.launchGroups.background') })
      ),
      h('label', { class: 'row', style: { fontSize: '0.78rem' } }, pinnedCheck, h('span', { text: t('settings.launchGroups.pinned') }))
    )
  );

  const itemsHost = h('div', { class: 'item-list' });
  /** @type {Array<{ label: string, url: string }>} */
  let items = editing ? deepClone(editing.items) : [{ label: '', url: '' }];

  const renderItems = () => {
    itemsHost.replaceChildren();
    items.forEach((item, index) => {
      const labelInput = h('input', {
        type: 'text',
        value: item.label,
        placeholder: t('settings.launchGroups.itemLabel'),
        attrs: { 'aria-label': t('settings.launchGroups.itemLabel') }
      });
      const urlInput = h('input', {
        type: 'url',
        value: item.url,
        placeholder: t('settings.launchGroups.itemUrl'),
        attrs: { 'aria-label': t('settings.launchGroups.itemUrl') }
      });
      labelInput.addEventListener('input', () => {
        items[index].label = labelInput.value;
      });
      urlInput.addEventListener('input', () => {
        items[index].url = urlInput.value;
      });
      const remove = h('button', {
        type: 'button',
        class: 'btn icon danger',
        text: '×',
        attrs: { 'aria-label': t('settings.launchGroups.removeItem') }
      });
      remove.addEventListener('click', () => {
        items.splice(index, 1);
        if (!items.length) items.push({ label: '', url: '' });
        renderItems();
      });
      itemsHost.append(h('div', { class: 'list-item' }, labelInput, urlInput, remove));
    });
  };
  renderItems();
  const addItem = h('button', { type: 'button', class: 'btn', text: t('settings.launchGroups.addItem') });
  addItem.addEventListener('click', () => {
    items.push({ label: '', url: '' });
    renderItems();
  });
  const previewBox = h('div', { class: 'preview-box' });
  const errorEl = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const save = h('button', { type: 'submit', class: 'btn primary', text: t('common.save') });
  const cancel = h('button', { type: 'button', class: 'btn', text: t('common.cancel') });
  cancel.addEventListener('click', () => {
    state.editingId = null;
    state.isNew = false;
    ctx.panel.showSection('workspaces');
  });
  form.append(
    h('h4', { text: t('settings.launchGroups.items') }),
    itemsHost,
    h('div', { class: 'form-actions' }, addItem),
    previewBox,
    errorEl,
    h('div', { class: 'form-actions' }, save, cancel)
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    const name = nameInput.value.trim();
    if (!name) {
      errorEl.textContent = t('settings.launchGroups.invalid');
      return;
    }
    const cleaned = items
      .map((item) => ({ label: item.label.trim().slice(0, 80), url: item.url.trim() }))
      .filter((item) => item.url || item.label);
    if (!cleaned.length || cleaned.some((item) => !item.url)) {
      errorEl.textContent = t('settings.launchGroups.invalid');
      return;
    }
    const id = editing?.id ?? `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const nextGroup = {
      id,
      name: name.slice(0, 80),
      items: cleaned,
      openIn: openSelect.value,
      background: backgroundCheck.checked,
      pinned: pinnedCheck.checked
    };
    let validationError = null;
    try {
      await ctx.store.updateConfig((draft) => {
        if (editing) {
          const index = draft.launchGroups.findIndex((/** @type {any} */ g) => g.id === editing.id);
          if (index !== -1) draft.launchGroups[index] = nextGroup;
        } else {
          draft.launchGroups.push(nextGroup);
        }
        const check = validateConfig(draft);
        if (!check.ok) {
          validationError = check.errors[0];
          throw new Error('invalid');
        }
      });
      state.editingId = null;
      state.isNew = false;
      ctx.toast(t('settings.launchGroups.saved'), 'success');
      ctx.panel.showSection('workspaces');
    } catch (error) {
      errorEl.textContent = validationError ? translateError(validationError) : translateError(error);
    }
  });
  return form;
}

/**
 * @param {any} ctx
 * @param {string} id
 * @param {number} delta
 */
async function moveGroup(ctx, id, delta) {
  const ok = await updateConfig(ctx, (draft) => {
    const index = draft.launchGroups.findIndex((/** @type {any} */ g) => g.id === id);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= draft.launchGroups.length) return;
    const [item] = draft.launchGroups.splice(index, 1);
    draft.launchGroups.splice(target, 0, item);
  });
  if (ok) ctx.panel.showSection('workspaces');
}

export { inputRow, banner };
