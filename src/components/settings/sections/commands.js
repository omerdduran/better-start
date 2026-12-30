// @ts-check
import { BUILTIN_COMMANDS, DEFAULT_CONFIG } from '../../../core/defaults.js';
import { createRegistry } from '../../../core/commands/registry.js';
import { resolveQuery } from '../../../core/commands/parser.js';
import { validateConfig } from '../../../core/validation.js';
import { deepClone } from '../../../core/utils.js';
import { h, icon, t, translateError } from '../controls.js';
import { disabledIfReadonly, sectionHeader, updateConfig } from '../helpers.js';

const BUILTIN_KEYS = new Set(BUILTIN_COMMANDS.map((c) => c.key));

/**
 * @param {any} ctx
 */
export function renderCommands(ctx) {
  const config = ctx.store.getConfig();
  const activeWorkspace =
    config.workspaces.items.find((/** @type {any} */ w) => w.id === config.workspaces.activeId) ?? config.workspaces.items[0];
  let state = ctx.panel.sectionState.get('commands');
  if (!state) {
    state = { scope: 'global', editing: null, query: '' };
    ctx.panel.sectionState.set('commands', state);
  }
  const options = ctx.sectionOptions ?? {};
  if (options.editKey) {
    state.scope = 'global';
    state.editing = { key: options.editKey, originalKey: options.editKey, isNew: false };
  } else if (options.newCommand) {
    state.scope = options.workspaceId ?? 'global';
    state.editing = { key: '', originalKey: '', isNew: true };
  }
  if (state.scope === 'workspace' && !activeWorkspace) state.scope = 'global';

  const root = h('div');
  root.append(sectionHeader(t('settings.commands.title')));

  // Scope selector
  const scopeSelect = h('select', { class: 'select', attrs: { 'aria-label': t('settings.commands.scope') } });
  scopeSelect.append(h('option', { value: 'global', text: t('settings.commands.scopeGlobal'), selected: state.scope === 'global' }));
  scopeSelect.append(
    h('option', {
      value: 'workspace',
      text: t('settings.commands.scopeWorkspace', { name: activeWorkspace?.name ?? '' }),
      selected: state.scope === 'workspace'
    })
  );
  scopeSelect.value = state.scope;
  scopeSelect.addEventListener('change', () => {
    state.scope = scopeSelect.value;
    state.editing = null;
    ctx.panel.showSection('commands');
  });
  root.append(
    h(
      'div',
      { class: 'setting-row' },
      h(
        'span',
        { class: 'setting-label' },
        h('span', { class: 'label', text: t('settings.commands.scope') }),
        h('span', { class: 'hint', text: t('settings.commands.editWorkspaceHint') })
      ),
      h('div', { class: 'setting-control' }, scopeSelect)
    )
  );

  const globalConfig = deepClone(config);
  globalConfig.workspaces.items = [{ id: 'global', name: 'Global', commands: { extra: {}, hidden: [], order: [], overrides: {} } }];
  globalConfig.workspaces.activeId = 'global';
  const globalRegistry = createRegistry(globalConfig);
  const registry = state.scope === 'global' ? globalRegistry : createRegistry(config, { workspaceId: activeWorkspace.id });
  const commands = registry.list();

  // Toolbar
  const addBtn = h('button', { type: 'button', class: 'btn primary', text: t('settings.commands.add'), disabled: ctx.readonly });
  addBtn.addEventListener('click', () => {
    state.editing = { key: '', originalKey: '', isNew: true };
    ctx.panel.showSection('commands');
  });
  const restoreBtn = h('button', {
    type: 'button',
    class: 'btn',
    text: t('settings.commands.restoreDefaults'),
    disabled: ctx.readonly || state.scope !== 'global'
  });
  restoreBtn.addEventListener('click', async () => {
    const ok = await ctx.confirm({
      title: t('settings.commands.restoreDefaults'),
      body: t('settings.commands.restoreDefaultsConfirm'),
      confirmLabel: t('common.restoreDefaults')
    });
    if (!ok) return;
    try {
      await updateConfig(ctx, (draft) => {
        draft.commands.custom = {};
        draft.commands.deleted = [];
        draft.commands.order = [];
      });
      state.editing = null;
      ctx.toast(t('settings.commands.restored'), 'success');
      ctx.panel.showSection('commands');
    } catch (error) {
      ctx.toast(translateError(error), 'error');
    }
  });
  const resetOverridesBtn = h('button', {
    type: 'button',
    class: 'btn',
    text: t('settings.commands.resetOverrides'),
    disabled: ctx.readonly || state.scope !== 'workspace'
  });
  resetOverridesBtn.addEventListener('click', async () => {
    const ok = await ctx.confirm({
      title: t('settings.commands.resetOverrides'),
      body: t('settings.commands.confirmResetOverrides'),
      confirmLabel: t('common.reset')
    });
    if (!ok) return;
    try {
      await updateConfig(ctx, (draft) => {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === activeWorkspace.id);
        if (ws) ws.commands = { extra: {}, hidden: [], order: [], overrides: {} };
      });
      state.editing = null;
      ctx.panel.showSection('commands');
    } catch (error) {
      ctx.toast(translateError(error), 'error');
    }
  });
  const filterInput = h('input', {
    type: 'search',
    placeholder: t('settings.commands.searchPlaceholder'),
    attrs: { 'aria-label': t('settings.commands.searchPlaceholder') }
  });
  filterInput.value = state.query ?? '';
  root.append(h('div', { class: 'form-actions' }, addBtn, restoreBtn, resetOverridesBtn, filterInput));

  // Command editor form
  if (state.editing) {
    root.append(
      buildEditor(ctx, {
        state,
        config,
        activeWorkspace,
        scope: state.scope,
        name: activeWorkspace?.name ?? ''
      })
    );
  }

  // Lists
  const visible = commands.filter((cmd) => !cmd.hidden && !cmd.hiddenInWorkspace);
  const hidden = commands.filter((cmd) => cmd.hidden || cmd.hiddenInWorkspace);
  const listHost = h('div');
  listHost.append(
    renderCommandGroup(ctx, {
      title: t('settings.commands.visible'),
      commands: visible,
      allCommands: commands,
      state,
      config,
      activeWorkspace,
      registry,
      globalRegistry,
      panel: ctx.panel
    })
  );
  if (hidden.length) {
    listHost.append(
      renderCommandGroup(ctx, {
        title: t('settings.commands.hidden'),
        commands: hidden,
        allCommands: commands,
        state,
        config,
        activeWorkspace,
        registry,
        globalRegistry,
        panel: ctx.panel
      })
    );
  }
  if (!commands.length) listHost.append(h('p', { class: 'inline-note', text: t('settings.commands.empty') }));
  root.append(listHost);

  const filter = () => {
    const q = filterInput.value.trim().toLowerCase();
    state.query = filterInput.value;
    let shown = 0;
    for (const item of listHost.querySelectorAll('.cmd-row')) {
      const hay =
        `${item.dataset.key ?? ''} ${item.dataset.name ?? ''} ${item.dataset.url ?? ''} ${item.dataset.aliases ?? ''}`.toLowerCase();
      const match = !q || hay.includes(q);
      item.hidden = !match;
      if (match) shown += 1;
    }
    let noMatch = listHost.querySelector('.no-match');
    if (!noMatch) {
      noMatch = h('p', { class: 'inline-note no-match', hidden: true, text: t('settings.commands.noCommands') });
      listHost.append(noMatch);
    }
    noMatch.hidden = shown > 0 || commands.length === 0;
  };
  filterInput.addEventListener('input', filter);
  if (state.query) queueMicrotask(filter);

  return disabledIfReadonly(ctx, root);
}

/**
 * @param {any} ctx
 * @param {{ state: any, config: any, activeWorkspace: any, scope: 'global'|'workspace', name: string }} opts
 */
function buildEditor(ctx, opts) {
  const { state, config, activeWorkspace, scope } = opts;
  const editing = state.editing;
  const existing = editing.originalKey
    ? createRegistry(config, scope === 'workspace' ? { workspaceId: activeWorkspace.id } : undefined).getExact(editing.originalKey)
    : null;
  const form = h('form', { class: 'form-grid' });
  form.append(h('h4', { text: editing.isNew ? t('settings.commands.add') : t('settings.commands.edit') }));
  if (!editing.isNew && existing?.isBuiltin) {
    form.append(h('p', { class: 'inline-note', text: t('settings.commands.editBuiltinHint') }));
  }

  const keyInput = h('input', {
    type: 'text',
    value: editing.key ?? existing?.key ?? '',
    placeholder: t('settings.commands.key'),
    attrs: { 'aria-label': t('settings.commands.key'), maxlength: '32', required: '' }
  });
  const nameInput = h('input', {
    type: 'text',
    value: existing?.name ?? '',
    placeholder: t('settings.commands.name'),
    attrs: { 'aria-label': t('settings.commands.name'), maxlength: '80' }
  });
  const urlInput = h('input', {
    type: 'url',
    value: existing?.url ?? '',
    placeholder: t('settings.commands.url'),
    attrs: { 'aria-label': t('settings.commands.url') }
  });
  const templateInput = h('input', {
    type: 'text',
    value: existing?.searchTemplate ?? '',
    placeholder: t('settings.commands.searchTemplate'),
    attrs: { 'aria-label': t('settings.commands.searchTemplate') }
  });
  const aliasesInput = h('input', {
    type: 'text',
    value: (existing?.aliases ?? []).join(', '),
    placeholder: t('settings.commands.aliases'),
    attrs: { 'aria-label': t('settings.commands.aliases') }
  });
  const suggestionsInput = h('input', {
    type: 'text',
    value: (existing?.suggestions ?? []).join(', '),
    placeholder: t('settings.commands.suggestions'),
    attrs: { 'aria-label': t('settings.commands.suggestions') }
  });
  const parentInput = h('input', {
    type: 'text',
    value: existing?.parent ?? '',
    placeholder: t('settings.commands.parent'),
    attrs: { 'aria-label': t('settings.commands.parent'), maxlength: '32' }
  });
  const categoryInput = h('input', {
    type: 'text',
    value: existing?.category ?? '',
    placeholder: t('settings.commands.category'),
    attrs: { 'aria-label': t('settings.commands.category'), maxlength: '40' }
  });
  const hiddenCheck = h('input', { type: 'checkbox', checked: existing?.hidden === true, id: 'cmd-hidden-flag' });

  const fieldWrap = (/** @type {string} */ label, /** @type {HTMLElement} */ control, /** @type {string} */ hint = '') =>
    h('label', { class: 'form-field' }, h('span', { text: label }), control, hint ? h('span', { class: 'inline-note', text: hint }) : null);

  form.append(
    h('div', { class: 'form-row' }, fieldWrap(t('settings.commands.key'), keyInput), fieldWrap(t('settings.commands.name'), nameInput)),
    fieldWrap(t('settings.commands.url'), urlInput),
    fieldWrap(t('settings.commands.searchTemplate'), templateInput, t('settings.commands.searchTemplateHint')),
    h(
      'div',
      { class: 'form-row' },
      fieldWrap(t('settings.commands.aliases'), aliasesInput, t('settings.commands.aliasesHint')),
      fieldWrap(t('settings.commands.suggestions'), suggestionsInput, t('settings.commands.suggestionsHint'))
    ),
    h(
      'div',
      { class: 'form-row' },
      fieldWrap(t('settings.commands.parent'), parentInput, t('settings.commands.parentHint')),
      fieldWrap(t('settings.commands.category'), categoryInput)
    ),
    h('label', { class: 'row', style: { fontSize: '0.8rem' } }, hiddenCheck, h('span', { text: t('settings.commands.hiddenFlag') }))
  );

  // Preview / test
  const testInput = h('input', {
    type: 'text',
    placeholder: t('settings.commands.testPlaceholder'),
    attrs: { 'aria-label': t('settings.commands.testPlaceholder') }
  });
  const previewBox = h('div', { class: 'preview-box', text: t('settings.commands.previewEmpty') });
  form.append(fieldWrap(t('settings.commands.test'), testInput), previewBox);
  const errorBox = h('div', { class: 'inline-error', attrs: { role: 'alert' } });

  const parseList = (/** @type {string} */ value) =>
    value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

  const readForm = () => {
    const name = nameInput.value.trim();
    const hidden = hiddenCheck.checked || !name;
    return {
      key: keyInput.value.trim(),
      raw: {
        ...(name ? { name } : {}),
        url: urlInput.value.trim(),
        ...(templateInput.value.trim() ? { searchTemplate: templateInput.value.trim() } : {}),
        ...(parseList(aliasesInput.value).length ? { aliases: parseList(aliasesInput.value) } : {}),
        ...(parseList(suggestionsInput.value).length ? { suggestions: parseList(suggestionsInput.value) } : {}),
        ...(parentInput.value.trim() ? { parent: parentInput.value.trim() } : {}),
        ...(categoryInput.value.trim() ? { category: categoryInput.value.trim() } : {}),
        ...(hidden ? { hidden: true } : {})
      }
    };
  };

  /**
   * Build a candidate draft config applying the editor fields. Returns error string when invalid.
   * @param {{ checkCollision?: boolean, base?: any }} [opt]
   */
  const buildDraft = (opt = {}) => {
    const { key, raw } = readForm();
    const draft = deepClone(opt.base ?? ctx.store.getConfig());
    const scriptScope = scope;
    const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === activeWorkspace.id) ?? draft.workspaces.items[0];
    const originalKey = editing.originalKey;
    const isNew = editing.isNew;
    const globalKeys = createRegistry(draft)
      .list()
      .map((/** @type {any} */ c) => c.key);

    if (!/^[^\s]{1,32}$/.test(key)) return { error: t('validation.command.key') };
    if (scriptScope === 'global') {
      if (opt.checkCollision !== false && draft.commands.custom[key] && (isNew || originalKey !== key)) {
        // Allow deliberate override of a built-in, but not silent overwrite of an existing custom command.
        if (!BUILTIN_KEYS.has(key) || draft.commands.custom[key]) {
          if (!(originalKey === key && draft.commands.custom[originalKey])) return { error: t('settings.commands.keyTaken') };
        }
      }
      if (originalKey && originalKey !== key) {
        if (draft.commands.custom[originalKey]) delete draft.commands.custom[originalKey];
        else if (BUILTIN_KEYS.has(originalKey) && !draft.commands.deleted.includes(originalKey)) draft.commands.deleted.push(originalKey);
      }
      draft.commands.custom[key] = raw;
      draft.commands.deleted = draft.commands.deleted.filter((/** @type {string} */ k) => k !== key);
    } else {
      if (!ws) return { error: t('validation.workspace.missing') };
      const globalEffective = createRegistry(draft);
      const isGlobalKey = Boolean(globalEffective.getExact(key));
      if (originalKey && originalKey !== key) {
        if (ws.commands.extra[originalKey]) delete ws.commands.extra[originalKey];
        else if (ws.commands.overrides[originalKey]) delete ws.commands.overrides[originalKey];
        else if (globalKeys.includes(originalKey)) ws.commands.hidden = [...new Set([...ws.commands.hidden, originalKey])];
      }
      if (ws.commands.extra[originalKey] && !isGlobalKey && originalKey === key) {
        ws.commands.extra[key] = raw;
      } else if (isGlobalKey || (ws.commands.overrides[originalKey] && originalKey === key)) {
        ws.commands.overrides[key] = raw;
      } else {
        if (ws.commands.extra[key] && (isNew || originalKey !== key)) {
          return { error: t('settings.commands.keyTaken') };
        }
        ws.commands.extra[key] = raw;
      }
      ws.commands.hidden = ws.commands.hidden.filter((/** @type {string} */ k) => k !== key);
    }
    const check = validateConfig(draft);
    if (!check.ok) {
      const err = check.errors[0];
      return { error: translateError(err), issues: check.errors };
    }
    return { draft, key, raw };
  };

  const updatePreview = () => {
    const keyValue = keyInput.value.trim();
    const urlValue = urlInput.value.trim();
    if (editing.isNew && !keyValue && !urlValue && !nameInput.value.trim() && !templateInput.value.trim()) {
      errorBox.textContent = '';
      previewBox.textContent = t('settings.commands.previewEmpty');
      return;
    }
    const built = buildDraft({ checkCollision: false });
    if (built.error) {
      errorBox.textContent = built.error;
      return;
    }
    errorBox.textContent = '';
    const { key } = built;
    const testValue = testInput.value.trim();
    const query = testValue || key;
    try {
      const draftRegistry = createRegistry(built.draft, scope === 'workspace' ? { workspaceId: activeWorkspace.id } : undefined);
      const resolution = /** @type {any} */ (resolveQuery(query, { config: built.draft, registry: draftRegistry }));
      if (resolution.type === 'error') {
        previewBox.replaceChildren(
          h('strong', { text: translateError(resolution) }),
          resolution.command?.url ? h('div', {}, resolution.command.url) : null
        );
      } else if (resolution.url) {
        previewBox.replaceChildren(h('strong', { text: resolution.type }), h('br'), h('span', { text: resolution.url }));
      } else {
        previewBox.textContent = t('settings.commands.previewEmpty');
      }
    } catch {
      previewBox.textContent = t('settings.commands.previewEmpty');
    }
  };
  for (const input of [
    keyInput,
    nameInput,
    urlInput,
    templateInput,
    aliasesInput,
    suggestionsInput,
    parentInput,
    categoryInput,
    testInput
  ]) {
    input.addEventListener('input', updatePreview);
  }
  hiddenCheck.addEventListener('change', updatePreview);

  const saveBtn = h('button', {
    type: 'submit',
    class: 'btn primary',
    text: scope === 'workspace' ? t('settings.commands.saveOverride') : t('settings.commands.save')
  });
  const cancelBtn = h('button', { type: 'button', class: 'btn', text: t('common.cancel') });
  cancelBtn.addEventListener('click', () => {
    state.editing = null;
    ctx.panel.showSection('commands');
  });
  form.append(errorBox, h('div', { class: 'form-actions' }, saveBtn, cancelBtn));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    let validationMessage = '';
    try {
      await ctx.store.updateConfig((draft) => {
        const built = buildDraft({ base: draft });
        if (built.error) {
          validationMessage = built.error;
          throw new Error(built.error);
        }
        for (const key of Object.keys(draft)) delete draft[key];
        Object.assign(draft, built.draft);
      });
      state.editing = null;
      ctx.toast(t('settings.commands.saved'), 'success');
      ctx.panel.showSection('commands');
    } catch (error) {
      errorBox.textContent = validationMessage || translateError(error);
    }
  });

  queueMicrotask(() => {
    updatePreview();
    if (editing.isNew) keyInput.focus();
  });
  return form;
}

/**
 * @param {any} ctx
 * @param {{ title: string, commands: any[], allCommands: any[], state: any, config: any, activeWorkspace: any, registry: any, globalRegistry: any, panel: any }} opts
 */
function renderCommandGroup(ctx, opts) {
  const { title, commands, allCommands, state, config, activeWorkspace, registry, globalRegistry } = opts;
  const group = h('div', { class: 'setting-group' }, h('h4', { text: `${title} (${commands.length})` }));
  const list = h('div', { class: 'item-list' });
  const allKeys = allCommands.map((c) => c.key);
  commands.forEach((cmd) => {
    const idx = allKeys.indexOf(cmd.key);
    const row = h('div', {
      class: `list-item cmd-row${cmd.hiddenInWorkspace ? ' hidden-in-workspace' : ''}`,
      dataset: {
        key: cmd.key,
        name: cmd.name || '',
        url: cmd.url || '',
        aliases: (cmd.aliases || []).join(',')
      }
    });
    const badges = h('span', { class: 'setting-control' });
    if (cmd.isBuiltin) badges.append(h('span', { class: 'badge', text: t('settings.commands.builtinBadge') }));
    if (state.scope === 'workspace') {
      if (activeWorkspace.commands.extra[cmd.key])
        badges.append(h('span', { class: 'badge accent', text: t('settings.commands.extraBadge') }));
      else if (activeWorkspace.commands.overrides[cmd.key])
        badges.append(h('span', { class: 'badge accent', text: t('settings.commands.overrideBadge') }));
    } else if (config.commands.custom[cmd.key]) {
      badges.append(h('span', { class: 'badge accent', text: t('settings.commands.customBadge') }));
    }
    if (cmd.hiddenInWorkspace) badges.append(h('span', { class: 'badge', text: t('settings.commands.workspaceHiddenBadge') }));

    const titleBlock = h(
      'span',
      { class: 'grow' },
      h(
        'div',
        {},
        h('span', { class: 'key', text: cmd.key }),
        ' ',
        h('span', { class: 'name', text: cmd.name || t('settings.commands.hidden') })
      ),
      h('div', { class: 'sub', text: cmd.searchTemplate ? `${cmd.url} ${cmd.searchTemplate}` : cmd.url })
    );
    const actions = h('span', { class: 'setting-control' });
    const iconAction = (/** @type {string} */ label, /** @type {string} */ iconName, /** @type {string} */ extraClass = 'ghost') => {
      const button = h(
        'button',
        {
          type: 'button',
          class: `btn icon ${extraClass}`.trim(),
          title: label,
          attrs: { 'aria-label': `${label}: ${cmd.key}`, disabled: ctx.readonly }
        },
        icon(/** @type {any} */ (iconName), 14)
      );
      return button;
    };
    const upBtn = iconAction(t('common.moveUp'), 'up');
    upBtn.disabled = idx <= 0 || ctx.readonly;
    const downBtn = iconAction(t('common.moveDown'), 'down');
    downBtn.disabled = idx < 0 || idx >= allKeys.length - 1 || ctx.readonly;
    upBtn.addEventListener('click', () => moveCommand(ctx, { state, activeWorkspace, allKeys, key: cmd.key, delta: -1 }));
    downBtn.addEventListener('click', () => moveCommand(ctx, { state, activeWorkspace, allKeys, key: cmd.key, delta: 1 }));
    const editBtn = iconAction(t('common.edit'), 'edit');
    editBtn.addEventListener('click', () => {
      state.editing = { key: cmd.key, originalKey: cmd.key, isNew: false };
      ctx.panel.showSection('commands');
      queueMicrotask(() => ctx.panel.scrollContentTop?.());
    });
    const dupBtn = iconAction(t('common.duplicate'), 'copy');
    dupBtn.addEventListener('click', () => duplicateCommand(ctx, { state, config, activeWorkspace, cmd }));
    const delBtn = iconAction(t('common.delete'), 'trash', 'danger');
    delBtn.addEventListener('click', () => deleteCommand(ctx, { state, config, activeWorkspace, cmd }));
    actions.append(upBtn, downBtn, editBtn, dupBtn);
    if (state.scope === 'workspace') {
      const hideBtn = iconAction(t('settings.commands.hideInWorkspace'), cmd.hiddenInWorkspace ? 'eyeOff' : 'eye');
      hideBtn.addEventListener('click', () => toggleWorkspaceHidden(ctx, { state, config, activeWorkspace, key: cmd.key }));
      actions.append(hideBtn);
    }
    actions.append(delBtn);
    row.append(titleBlock, badges, actions);
    list.append(row);
  });
  if (!commands.length) list.append(h('p', { class: 'inline-note', text: t('settings.commands.noCommands') }));
  group.append(list, h('p', { class: 'inline-note', text: t('settings.commands.orderHint') }));
  void registry;
  void globalRegistry;
  return group;
}

/**
 * @param {any} ctx
 * @param {{ state: any, activeWorkspace: any, allKeys: string[], key: string, delta: number }} opts
 */
async function moveCommand(ctx, opts) {
  const { state, activeWorkspace, allKeys, key, delta } = opts;
  const index = allKeys.indexOf(key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= allKeys.length) return;
  const order = [...allKeys];
  const [item] = order.splice(index, 1);
  order.splice(target, 0, item);
  try {
    await updateConfig(ctx, (draft) => {
      if (state.scope === 'global') {
        draft.commands.order = order;
      } else {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === activeWorkspace.id);
        if (ws) ws.commands.order = order;
      }
    });
    ctx.panel.showSection('commands');
  } catch (error) {
    ctx.toast(translateError(error), 'error');
  }
}

/**
 * @param {any} ctx
 * @param {{ state: any, config: any, activeWorkspace: any, cmd: any }} opts
 */
async function duplicateCommand(ctx, opts) {
  const { state, cmd } = opts;
  const copy = {};
  for (const field of ['name', 'url', 'searchTemplate', 'aliases', 'suggestions', 'hidden', 'parent', 'localhost', 'category']) {
    if (cmd[field] !== undefined && cmd[field] !== '' && cmd[field] !== false) {
      copy[field] = Array.isArray(cmd[field]) ? [...cmd[field]] : cmd[field];
    }
  }
  // Aliases are globally unique, so duplicates get none.
  delete copy.aliases;
  if (copy.name) copy.name = `${copy.name} copy`.slice(0, 80);
  try {
    await updateConfig(ctx, (draft) => {
      const existingKeys = new Set(
        createRegistry(draft, state.scope === 'workspace' ? { workspaceId: opts.activeWorkspace.id } : undefined)
          .list()
          .map((/** @type {any} */ c) => c.key)
      );
      let base = `${cmd.key}-copy`.slice(0, 32);
      let key = base;
      let n = 2;
      while (existingKeys.has(key) || !/^\S{1,32}$/.test(key)) {
        key = `${base.slice(0, 28)}-${n}`;
        n += 1;
      }
      if (state.scope === 'global') {
        draft.commands.custom[key] = copy;
        draft.commands.deleted = draft.commands.deleted.filter((/** @type {string} */ k) => k !== key);
      } else {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === opts.activeWorkspace.id);
        if (!ws) return;
        if (createRegistry(draft).getExact(key)) ws.commands.overrides[key] = copy;
        else ws.commands.extra[key] = copy;
      }
    });
    ctx.toast(t('settings.commands.duplicated'), 'success');
    ctx.panel.showSection('commands');
  } catch (error) {
    ctx.toast(translateError(error), 'error');
  }
}

/**
 * @param {any} ctx
 * @param {{ state: any, config: any, activeWorkspace: any, cmd: any }} opts
 */
async function deleteCommand(ctx, opts) {
  const { state, activeWorkspace, cmd } = opts;
  let confirmBody;
  if (state.scope === 'workspace') confirmBody = t('settings.commands.deleteWorkspaceConfirm', { key: cmd.key });
  else if (cmd.isBuiltin) confirmBody = t('settings.commands.deleteBuiltinConfirm', { key: cmd.key });
  else confirmBody = t('settings.commands.confirmDelete', { key: cmd.key });
  const ok = await ctx.confirm({
    title: t('settings.commands.delete'),
    body: confirmBody,
    confirmLabel: t('common.delete'),
    danger: true
  });
  if (!ok) return;
  try {
    await updateConfig(ctx, (draft) => {
      if (state.scope === 'global') {
        if (draft.commands.custom[cmd.key]) delete draft.commands.custom[cmd.key];
        else if (BUILTIN_KEYS.has(cmd.key) && !draft.commands.deleted.includes(cmd.key)) draft.commands.deleted.push(cmd.key);
        draft.commands.order = draft.commands.order.filter((/** @type {string} */ k) => k !== cmd.key);
      } else {
        const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === activeWorkspace.id);
        if (!ws) return;
        if (ws.commands.extra[cmd.key]) delete ws.commands.extra[cmd.key];
        else if (ws.commands.overrides[cmd.key]) delete ws.commands.overrides[cmd.key];
        else ws.commands.hidden = [...new Set([...ws.commands.hidden, cmd.key])];
        ws.commands.order = ws.commands.order.filter((/** @type {string} */ k) => k !== cmd.key);
      }
    });
    ctx.toast(t('settings.commands.deleted'), 'success');
    ctx.panel.showSection('commands');
  } catch (error) {
    ctx.toast(translateError(error), 'error');
  }
}

/**
 * @param {any} ctx
 * @param {{ state: any, config: any, activeWorkspace: any, key: string }} opts
 */
async function toggleWorkspaceHidden(ctx, opts) {
  const { activeWorkspace, key } = opts;
  try {
    await updateConfig(ctx, (draft) => {
      const ws = draft.workspaces.items.find((/** @type {any} */ w) => w.id === activeWorkspace.id);
      if (!ws) return;
      if (ws.commands.hidden.includes(key)) ws.commands.hidden = ws.commands.hidden.filter((/** @type {string} */ k) => k !== key);
      else ws.commands.hidden = [...ws.commands.hidden, key];
    });
    ctx.panel.showSection('commands');
  } catch (error) {
    ctx.toast(translateError(error), 'error');
  }
}

export { DEFAULT_CONFIG, icon };
