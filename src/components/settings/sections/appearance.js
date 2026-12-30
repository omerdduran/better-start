// @ts-check
import { FONT_PRESETS, PALETTES, VISUAL_STYLES, LAYOUTS } from '../../../core/appearance.js';
import { DEFAULT_CONFIG } from '../../../core/defaults.js';
import { exportTheme, importTheme } from '../../../core/config-io.js';
import { validateConfig } from '../../../core/validation.js';
import { deepClone } from '../../../core/utils.js';
import { downloadText, pickTextFile } from '../../../platform/download.js';
import { colorRow, h, rangeRow, selectRow, t } from '../controls.js';
import { disabledIfReadonly, sectionHeader, updateConfig } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderAppearance(ctx) {
  const savedAppearance = deepClone(ctx.store.getConfig().appearance);
  let state = ctx.panel.sectionState.get('appearance');
  if (!state || JSON.stringify(state.savedAppearance) !== JSON.stringify(savedAppearance)) {
    state = {
      savedAppearance,
      draft: deepClone(savedAppearance),
      history: [deepClone(savedAppearance)],
      historyIndex: 0,
      pending: false
    };
    ctx.panel.sectionState.set('appearance', state);
  }
  const root = h('div');
  root.append(sectionHeader(t('settings.appearance.title')));

  const statusBanner = h('div', { class: 'banner warn', hidden: !state.pending, text: t('settings.appearance.unsaved') });
  root.append(statusBanner);

  const syncPreview = () => {
    statusBanner.hidden = !state.pending;
    if (ctx.previewAppearance) {
      if (state.pending) ctx.previewAppearance(state.draft, true);
      else ctx.previewAppearance(null);
    }
  };

  const commitDraft = () => {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(deepClone(state.draft));
    state.historyIndex = state.history.length - 1;
    state.pending = true;
    syncPreview();
    updateUndoButtons();
  };

  const mutate = (/** @type {(draft: any) => void} */ mutator) => {
    mutator(state.draft);
    commitDraft();
  };

  const undoBtn = h('button', { type: 'button', class: 'btn', text: t('common.undo') });
  const redoBtn = h('button', { type: 'button', class: 'btn', text: t('common.redo') });
  const updateUndoButtons = () => {
    undoBtn.disabled = state.historyIndex <= 0;
    redoBtn.disabled = state.historyIndex >= state.history.length - 1;
  };
  updateUndoButtons();

  const draft = state.draft;

  // Core appearance
  const coreGroup = h('div', { class: 'setting-group' });
  coreGroup.append(
    h('h4', { text: t('settings.appearance.colorsAndType') }),
    selectRow({
      label: t('settings.appearance.palette'),
      value: draft.palette,
      options: PALETTES.map((p) => ({ value: p.id, label: t(`theme.palette.${p.id}`) })),
      onChange: (value) =>
        mutate((d) => {
          d.palette = value;
        })
    }),
    selectRow({
      label: t('settings.appearance.themeMode'),
      value: draft.themeMode,
      options: ['system', 'light', 'dark', 'custom'].map((value) => ({ value, label: t(`theme.mode.${value}`) })),
      onChange: (value) =>
        mutate((d) => {
          d.themeMode = value;
        })
    }),
    selectRow({
      label: t('settings.appearance.visualStyle'),
      value: draft.visualStyle,
      options: VISUAL_STYLES.map((value) => ({ value, label: t(`theme.style.${value}`) })),
      onChange: (value) =>
        mutate((d) => {
          d.visualStyle = value;
        })
    }),
    selectRow({
      label: t('settings.appearance.layout'),
      value: draft.layout,
      options: LAYOUTS.map((value) => ({ value, label: t(`theme.layout.${value}`) })),
      onChange: (value) =>
        mutate((d) => {
          d.layout = value;
        })
    })
  );

  // Typography
  const typographyGroup = h('div', { class: 'setting-group' });
  typographyGroup.append(
    h('h4', { text: t('settings.appearance.fontFamily') }),
    selectRow({
      label: t('settings.appearance.fontFamily'),
      value: draft.fontFamily,
      options: Object.keys(FONT_PRESETS).map((value) => ({ value, label: t(`theme.font.${value}`) })),
      onChange: (value) =>
        mutate((d) => {
          d.fontFamily = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.fontSize'),
      value: draft.fontSize,
      min: 12,
      max: 28,
      step: 1,
      unit: 'px',
      onChange: (value) =>
        mutate((d) => {
          d.fontSize = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.fontWeight'),
      value: draft.fontWeight,
      min: 300,
      max: 800,
      step: 50,
      onChange: (value) =>
        mutate((d) => {
          d.fontWeight = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.letterSpacing'),
      value: draft.letterSpacing,
      min: -1,
      max: 4,
      step: 0.1,
      unit: 'px',
      onChange: (value) =>
        mutate((d) => {
          d.letterSpacing = Math.round(value * 10) / 10;
        })
    })
  );
  const resetTypography = h('button', { type: 'button', class: 'btn ghost', text: t('settings.appearance.resetTypography') });
  resetTypography.addEventListener('click', () => {
    mutate((d) => {
      for (const key of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing']) {
        d[key] = DEFAULT_CONFIG.appearance[key];
      }
    });
    ctx.panel.showSection('appearance');
  });
  typographyGroup.append(resetTypography);

  // Shape & spacing
  const shapeGroup = h('div', { class: 'setting-group' });
  shapeGroup.append(
    h('h4', { text: t('settings.appearance.density') }),
    selectRow({
      label: t('settings.appearance.density'),
      value: draft.density,
      options: [
        { value: 'comfortable', label: t('settings.appearance.comfortable') },
        { value: 'compact', label: t('settings.appearance.compact') }
      ],
      onChange: (value) =>
        mutate((d) => {
          d.density = value;
        })
    }),
    selectRow({
      label: t('settings.appearance.motion'),
      value: draft.motion,
      options: [
        { value: 'system', label: t('settings.appearance.motionSystem') },
        { value: 'reduce', label: t('settings.appearance.motionReduce') },
        { value: 'full', label: t('settings.appearance.motionFull') }
      ],
      onChange: (value) =>
        mutate((d) => {
          d.motion = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.borderRadius'),
      value: draft.borderRadius,
      min: 0,
      max: 32,
      unit: 'px',
      onChange: (value) =>
        mutate((d) => {
          d.borderRadius = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.borderWidth'),
      value: draft.borderWidth,
      min: 0,
      max: 4,
      step: 0.5,
      unit: 'px',
      onChange: (value) =>
        mutate((d) => {
          d.borderWidth = value;
        })
    }),
    selectRow({
      label: t('settings.appearance.commandSize'),
      value: draft.commandSize,
      options: [
        { value: 'small', label: t('settings.appearance.small') },
        { value: 'medium', label: t('settings.appearance.medium') },
        { value: 'large', label: t('settings.appearance.large') }
      ],
      onChange: (value) =>
        mutate((d) => {
          d.commandSize = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.iconSize'),
      value: draft.iconSize,
      min: 12,
      max: 32,
      unit: 'px',
      onChange: (value) =>
        mutate((d) => {
          d.iconSize = value;
        })
    }),
    rangeRow({
      label: t('settings.appearance.spacing'),
      value: draft.spacing,
      min: 0.5,
      max: 3,
      step: 0.1,
      onChange: (value) =>
        mutate((d) => {
          d.spacing = Math.round(value * 10) / 10;
        })
    })
  );
  const resetShape = h('button', { type: 'button', class: 'btn ghost', text: t('settings.appearance.resetShape') });
  resetShape.addEventListener('click', () => {
    mutate((d) => {
      for (const key of ['borderRadius', 'borderWidth', 'commandSize', 'iconSize', 'spacing', 'density', 'motion']) {
        d[key] = DEFAULT_CONFIG.appearance[key];
      }
    });
    ctx.panel.showSection('appearance');
  });
  shapeGroup.append(resetShape);

  // Custom colors
  const colorsGroup = h('div', { class: 'setting-group' });
  colorsGroup.append(
    h('h4', { text: t('settings.appearance.customColors') }),
    h('p', { class: 'inline-note', text: t('settings.appearance.customColorHint') })
  );
  const colorGrid = h('div', { class: 'color-grid' });
  const COLOR_FIELDS = [
    ['background', 'settings.appearance.colorBackground'],
    ['surface', 'settings.appearance.colorSurface'],
    ['text', 'settings.appearance.colorText'],
    ['textSubtle', 'settings.appearance.colorTextSubtle'],
    ['accent', 'settings.appearance.colorAccent'],
    ['border', 'settings.appearance.colorBorder'],
    ['focus', 'settings.appearance.colorFocus']
  ];
  for (const [key, labelKey] of COLOR_FIELDS) {
    colorGrid.append(
      colorRow({
        label: t(labelKey),
        value: draft.custom?.[key] ?? '',
        onChange: (value) =>
          mutate((d) => {
            if (!d.custom) d.custom = {};
            d.custom[key] = value;
          })
      })
    );
  }
  colorsGroup.append(colorGrid);
  const resetColors = h('button', { type: 'button', class: 'btn ghost', text: t('settings.appearance.resetColors') });
  resetColors.addEventListener('click', () => {
    mutate((d) => {
      d.custom = deepClone(DEFAULT_CONFIG.appearance.custom);
    });
    ctx.panel.showSection('appearance');
  });
  colorsGroup.append(resetColors);

  // Editor actions
  const applyBtn = h('button', { type: 'button', class: 'btn primary', text: t('settings.appearance.applyTheme') });
  const cancelBtn = h('button', { type: 'button', class: 'btn', text: t('settings.appearance.cancelTheme') });
  const resetThemeBtn = h('button', { type: 'button', class: 'btn ghost', text: t('settings.appearance.resetTheme') });
  const exportThemeBtn = h('button', { type: 'button', class: 'btn', text: t('settings.appearance.exportTheme') });
  const importThemeBtn = h('button', { type: 'button', class: 'btn', text: t('settings.appearance.importTheme') });
  const themeMessage = h('p', { class: 'inline-error', attrs: { role: 'alert' } });

  undoBtn.addEventListener('click', () => {
    if (state.historyIndex <= 0) return;
    state.historyIndex -= 1;
    state.draft = deepClone(state.history[state.historyIndex]);
    state.pending = true;
    syncPreview();
    ctx.panel.showSection('appearance');
  });
  redoBtn.addEventListener('click', () => {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex += 1;
    state.draft = deepClone(state.history[state.historyIndex]);
    state.pending = true;
    syncPreview();
    ctx.panel.showSection('appearance');
  });
  applyBtn.addEventListener('click', async () => {
    const candidate = deepClone(ctx.store.getConfig());
    candidate.appearance = deepClone(state.draft);
    const check = validateConfig(candidate);
    if (!check.ok) {
      themeMessage.textContent = t('settings.appearance.themeInvalid');
      return;
    }
    const ok = await updateConfig(ctx, (d) => {
      d.appearance = deepClone(state.draft);
    });
    if (ok) {
      state.savedAppearance = deepClone(state.draft);
      state.pending = false;
      state.history = [deepClone(state.draft)];
      state.historyIndex = 0;
      if (ctx.previewAppearance) ctx.previewAppearance(null);
      statusBanner.hidden = true;
      updateUndoButtons();
      ctx.toast(t('common.saved'), 'success');
    }
  });
  cancelBtn.addEventListener('click', () => {
    state.draft = deepClone(state.savedAppearance);
    state.history = [deepClone(state.savedAppearance)];
    state.historyIndex = 0;
    state.pending = false;
    if (ctx.previewAppearance) ctx.previewAppearance(null);
    ctx.panel.showSection('appearance');
  });
  resetThemeBtn.addEventListener('click', () => {
    state.draft = deepClone(DEFAULT_CONFIG.appearance);
    state.history = [deepClone(state.savedAppearance), deepClone(state.draft)];
    state.historyIndex = 1;
    state.pending = true;
    syncPreview();
    ctx.panel.showSection('appearance');
  });
  exportThemeBtn.addEventListener('click', () => {
    const candidate = deepClone(ctx.store.getConfig());
    candidate.appearance = deepClone(state.draft);
    downloadText('better-start-theme.json', exportTheme(candidate));
  });
  importThemeBtn.addEventListener('click', async () => {
    const file = await pickTextFile({ accept: '.json,application/json', maxBytes: 200 * 1024 });
    if (!file) return;
    if (file.tooLarge || file.error) {
      themeMessage.textContent = t('settings.appearance.themeInvalid');
      return;
    }
    const candidate = deepClone(ctx.store.getConfig());
    candidate.appearance = deepClone(state.draft);
    const result = importTheme(file.text, candidate);
    if (!result.ok) {
      themeMessage.textContent = t('settings.appearance.themeInvalid');
      return;
    }
    state.draft = deepClone(result.appearance);
    commitDraft();
    ctx.toast(t('settings.appearance.themeImported'), 'success');
    ctx.panel.showSection('appearance');
  });

  const actions = h(
    'div',
    { class: 'setting-group' },
    h('div', { class: 'form-actions' }, applyBtn, cancelBtn, undoBtn, redoBtn, resetThemeBtn, exportThemeBtn, importThemeBtn),
    themeMessage
  );
  root.append(coreGroup, typographyGroup, shapeGroup, colorsGroup, actions);

  ctx.addCleanup?.(() => {
    if (state.pending && ctx.previewAppearance) ctx.previewAppearance(null);
  });

  syncPreview();
  return disabledIfReadonly(ctx, root);
}
