// @ts-check
import { SEARCH_ENGINES } from '../../../core/defaults.js';
import { validateTemplate } from '../../../core/url.js';
import { selectRow, toggleRow, rangeRow, h, t } from '../controls.js';
import { updateConfig, sectionHeader, banner, disabledIfReadonly, errorText } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderSearch(ctx) {
  const config = ctx.store.getConfig();
  const browserDefault = Boolean(ctx.browser?.isExtension);
  const root = h('div');
  root.append(sectionHeader(t('settings.search.title')), ctx.readonly ? banner(t('settings.managedConfigHint'), 'warn') : '');
  if (browserDefault) {
    root.append(
      banner(t('settings.search.browserDefaultExplain')),
      h('p', { class: 'inline-note', text: t('settings.search.browserDefaultLegacyNote') })
    );
  }

  const engineOptions = [
    ...Object.entries(SEARCH_ENGINES).map(([value, entry]) => ({ value, label: entry.name })),
    ...Object.entries(config.search.customEngines).map(([value, entry]) => ({ value, label: entry.name || value }))
  ];
  if (!browserDefault) {
    root.append(
      selectRow({
        label: t('settings.search.engine'),
        value: config.search.engine,
        options: engineOptions,
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.search.engine = value;
          })
      })
    );
  }
  root.append(
    toggleRow({
      label: t('settings.search.openInNewTab'),
      hint: t('settings.search.openInNewTabHint'),
      checked: config.search.openInNewTab,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.search.openInNewTab = checked;
        })
    }),
    toggleRow({
      label: t('settings.search.suggestions'),
      hint: t('settings.search.suggestionsHint'),
      checked: config.search.suggestions,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.search.suggestions = checked;
        })
    }),
    rangeRow({
      label: t('settings.search.suggestionDelay'),
      value: config.search.suggestionDelay,
      min: 0,
      max: 1000,
      step: 50,
      unit: 'ms',
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.search.suggestionDelay = Math.max(0, Math.min(5000, value));
        })
    }),
    toggleRow({
      label: t('settings.search.showPreview'),
      checked: config.search.showPreview,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.search.showPreview = checked;
        })
    }),
    toggleRow({
      label: t('settings.search.fuzzySearch'),
      checked: config.search.fuzzySearch,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.search.fuzzySearch = checked;
        })
    })
  );

  // Custom search engines
  const enginesGroup = h('div', { class: 'setting-group' });
  enginesGroup.append(h('h4', { text: t('settings.search.customEngines') }));
  const enginesList = h('div', { class: 'item-list' });
  for (const [key, engine] of Object.entries(config.search.customEngines)) {
    const remove = h('button', {
      type: 'button',
      class: 'btn danger icon',
      text: t('settings.search.removeEngine'),
      attrs: { 'aria-label': `${t('settings.search.removeEngine')}: ${engine.name}` },
      disabled: ctx.readonly
    });
    remove.addEventListener('click', async () => {
      const ok = await updateConfig(ctx, (draft) => {
        delete draft.search.customEngines[key];
        if (draft.search.engine === key) draft.search.engine = 'duckduckgo';
      });
      if (ok) ctx.panel.showSection('search');
    });
    enginesList.append(
      h(
        'div',
        { class: 'list-item' },
        h('span', { class: 'key', text: key }),
        h('span', { class: 'grow' }, h('div', { class: 'name', text: engine.name }), h('div', { class: 'sub', text: engine.template })),
        remove
      )
    );
  }
  if (!Object.keys(config.search.customEngines).length) {
    enginesList.append(h('p', { class: 'inline-note', text: t('common.none') }));
  }
  enginesGroup.append(enginesList);

  const keyInput = h('input', {
    type: 'text',
    placeholder: t('settings.search.engineKey'),
    attrs: { 'aria-label': t('settings.search.engineKey') }
  });
  const nameInput = h('input', {
    type: 'text',
    placeholder: t('settings.search.engineName'),
    attrs: { 'aria-label': t('settings.search.engineName') }
  });
  const templateInput = h('input', {
    type: 'url',
    class: 'wide',
    placeholder: t('settings.search.engineTemplate'),
    attrs: { 'aria-label': t('settings.search.engineTemplate') }
  });
  const errorEl = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const addBtn = h('button', { type: 'submit', class: 'btn primary', text: t('settings.search.addEngine'), disabled: ctx.readonly });
  const form = h(
    'form',
    { class: 'form-grid' },
    h('h4', { text: t('settings.search.addEngine') }),
    h('div', { class: 'form-row' }, keyInput, nameInput),
    templateInput,
    h('div', { class: 'form-actions' }, addBtn),
    errorEl
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    const key = keyInput.value.trim().toLowerCase();
    const name = nameInput.value.trim();
    const template = templateInput.value.trim();
    const check = validateTemplate(template);
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(key) || !name || !check.ok || !/^https?:\/\//i.test(template) || !template.includes('{}')) {
      errorEl.textContent = t('settings.search.engineInvalid');
      return;
    }
    if (SEARCH_ENGINES[key] || config.search.customEngines[key]) {
      errorEl.textContent = errorText({ code: 'command.duplicate' });
      return;
    }
    const ok = await updateConfig(ctx, (draft) => {
      draft.search.customEngines[key] = { name: name.slice(0, 60), template };
    });
    if (ok) ctx.panel.showSection('search');
  });
  enginesGroup.append(form);
  if (!browserDefault) root.append(enginesGroup);

  // Bangs
  const bangGroup = h('div', { class: 'setting-group' });
  bangGroup.append(h('h4', { text: t('settings.search.bangs') }), h('p', { class: 'inline-note', text: t('settings.search.bangKeyHint') }));
  const bangList = h('div', { class: 'item-list' });
  for (const [key, bang] of Object.entries(config.search.bangs)) {
    const remove = h('button', {
      type: 'button',
      class: 'btn danger icon',
      text: t('settings.search.removeBang'),
      attrs: { 'aria-label': `${t('settings.search.removeBang')}: ${key}` },
      disabled: ctx.readonly
    });
    remove.addEventListener('click', async () => {
      const ok = await updateConfig(ctx, (draft) => {
        delete draft.search.bangs[key];
      });
      if (ok) ctx.panel.showSection('search');
    });
    bangList.append(
      h(
        'div',
        { class: 'list-item' },
        h('span', { class: 'key', text: `!${key}` }),
        h('span', { class: 'grow' }, h('div', { class: 'name', text: bang.name }), h('div', { class: 'sub', text: bang.template })),
        remove
      )
    );
  }
  if (!Object.keys(config.search.bangs).length) bangList.append(h('p', { class: 'inline-note', text: t('common.none') }));
  bangGroup.append(bangList);

  const bKey = h('input', {
    type: 'text',
    placeholder: t('settings.search.bangKey'),
    attrs: { 'aria-label': t('settings.search.bangKey') }
  });
  const bName = h('input', {
    type: 'text',
    placeholder: t('settings.search.bangName'),
    attrs: { 'aria-label': t('settings.search.bangName') }
  });
  const bTemplate = h('input', {
    type: 'url',
    class: 'wide',
    placeholder: t('settings.search.bangTemplate'),
    attrs: { 'aria-label': t('settings.search.bangTemplate') }
  });
  const bError = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const bAdd = h('button', { type: 'submit', class: 'btn primary', text: t('settings.search.addBang'), disabled: ctx.readonly });
  const bForm = h(
    'form',
    { class: 'form-grid' },
    h('h4', { text: t('settings.search.addBang') }),
    h('div', { class: 'form-row' }, bKey, bName),
    bTemplate,
    h('div', { class: 'form-actions' }, bAdd),
    bError
  );
  bForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    bError.textContent = '';
    const key = bKey.value.trim().replace(/^!+/, '');
    const name = bName.value.trim();
    const template = bTemplate.value.trim();
    const check = validateTemplate(template);
    if (!/^[a-zA-Z0-9_-]{1,16}$/.test(key) || !name || !check.ok || !/^https?:\/\//i.test(template) || !template.includes('{}')) {
      bError.textContent = t('settings.search.bangInvalid');
      return;
    }
    const ok = await updateConfig(ctx, (draft) => {
      draft.search.bangs[key] = { name: name.slice(0, 60), template };
    });
    if (ok) ctx.panel.showSection('search');
  });
  bangGroup.append(bForm);
  root.append(bangGroup);
  root.append(h('p', { class: 'inline-note', text: t('settings.search.extensionsNote') }));
  return disabledIfReadonly(ctx, root);
}
