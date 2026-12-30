// @ts-check
import { LAYOUTS, PATTERNS } from '../../../core/appearance.js';
import { isSafeGradient } from '../../../core/url.js';
import { deleteAsset, listAssets, putAsset, validateAssetFile } from '../../../platform/assets.js';
import { colorRow, h, inputRow, rangeRow, selectRow, t, toggleRow } from '../controls.js';
import { disabledIfReadonly, sectionHeader, updateConfig } from '../helpers.js';

/**
 * @param {any} config
 */
export function collectUsedAssetIds(config) {
  const ids = new Set();
  const addBg = (/** @type {any} */ bg) => {
    if (!bg) return;
    for (const key of ['assetId', 'lightAssetId', 'darkAssetId']) {
      if (typeof bg[key] === 'string' && bg[key]) ids.add(bg[key]);
    }
  };
  addBg(config.appearance.background);
  for (const workspace of config.workspaces?.items ?? []) addBg(workspace.background);
  for (const value of Object.values(config.workspaces?.items ?? [])) {
    // Background overrides live in workspace.background; nested not expected.
    void value;
  }
  return ids;
}

/**
 * @param {any} ctx
 */
export function renderLayout(ctx) {
  const config = ctx.store.getConfig();
  const lc = config.appearance.layoutConfig;
  const bg = config.appearance.background;
  const root = h('div');
  root.append(
    sectionHeader(t('settings.layout.title')),
    h(
      'div',
      { class: 'setting-group' },
      selectRow({
        label: t('settings.appearance.layout'),
        value: config.appearance.layout,
        options: LAYOUTS.map((id) => ({ value: id, label: t(`theme.layout.${id}`) })),
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layout = value;
          })
      }),
      selectRow({
        label: t('settings.layout.alignment'),
        value: lc.align,
        options: [
          { value: 'left', label: t('settings.layout.left') },
          { value: 'center', label: t('settings.layout.center') },
          { value: 'right', label: t('settings.layout.right') }
        ],
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.align = value;
          })
      }),
      rangeRow({
        label: t('settings.layout.columns'),
        value: lc.columns,
        min: 1,
        max: 12,
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.columns = Math.round(value);
          })
      }),
      rangeRow({
        label: t('settings.layout.maxWidth'),
        value: lc.maxWidth,
        min: 320,
        max: 2400,
        step: 20,
        unit: 'px',
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.maxWidth = value;
          })
      }),
      rangeRow({
        label: t('settings.layout.spacing'),
        value: lc.spacing,
        min: 0,
        max: 64,
        unit: 'px',
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.spacing = value;
          })
      }),
      rangeRow({
        label: t('settings.layout.positionX'),
        value: lc.positionX,
        min: 0,
        max: 100,
        unit: '%',
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.positionX = value;
          })
      }),
      rangeRow({
        label: t('settings.layout.positionY'),
        value: lc.positionY,
        min: 0,
        max: 100,
        unit: '%',
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.positionY = value;
          })
      }),
      toggleRow({
        label: t('settings.layout.showCommands'),
        checked: lc.showCommands,
        disabled: ctx.readonly,
        onChange: (checked) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.showCommands = checked;
          })
      }),
      toggleRow({
        label: t('settings.layout.showIcons'),
        checked: lc.showIcons,
        disabled: ctx.readonly,
        onChange: (checked) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.showIcons = checked;
          })
      }),
      selectRow({
        label: t('settings.layout.widgetsPlacement'),
        value: lc.widgetsPlacement,
        options: [
          { value: 'auto', label: t('settings.layout.widgetsAuto') },
          { value: 'top', label: t('settings.layout.widgetsTop') },
          { value: 'bottom', label: t('settings.layout.widgetsBottom') },
          { value: 'side', label: t('settings.layout.widgetsSide') },
          { value: 'hidden', label: t('settings.layout.widgetsHidden') }
        ],
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.widgetsPlacement = value;
          })
      }),
      selectRow({
        label: t('settings.layout.searchPlacement'),
        value: lc.searchPlacement,
        options: [
          { value: 'center', label: t('settings.layout.searchCenter') },
          { value: 'top', label: t('settings.layout.searchTop') },
          { value: 'bottom', label: t('settings.layout.searchBottom') }
        ],
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.layoutConfig.searchPlacement = value;
          })
      })
    )
  );

  // Background section
  const bgGroup = h('div', { class: 'setting-group' });
  bgGroup.append(h('h4', { text: t('settings.layout.backgroundTitle') }));
  bgGroup.append(
    selectRow({
      label: t('settings.layout.backgroundType'),
      value: bg.type,
      options: [
        { value: 'solid', label: t('settings.layout.bgSolid') },
        { value: 'gradient', label: t('settings.layout.bgGradient') },
        { value: 'pattern', label: t('settings.layout.bgPattern') },
        { value: 'image', label: t('settings.layout.bgImage') },
        { value: 'video', label: t('settings.layout.bgVideo') }
      ],
      disabled: ctx.readonly,
      onChange: async (value) => {
        const ok = await updateConfig(ctx, (draft) => {
          draft.appearance.background.type = value;
        });
        if (ok) ctx.panel.showSection('layout');
      }
    })
  );
  if (bg.type !== 'pattern' || bg.type === 'pattern') {
    bgGroup.append(
      colorRow({
        label: t('settings.layout.bgColor'),
        value: bg.color,
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.background.color = value;
          })
      })
    );
  }
  if (bg.type === 'gradient') {
    const errorEl = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
    const gradientRow = inputRow({
      label: t('settings.layout.bgGradientLabel'),
      hint: t('settings.layout.bgGradientHint'),
      value: bg.gradient,
      wide: true,
      disabled: ctx.readonly,
      onChange: async (value) => {
        errorEl.textContent = '';
        if (value && !isSafeGradient(value)) {
          errorEl.textContent = t('validation.gradient.invalid');
          return;
        }
        await updateConfig(ctx, (draft) => {
          draft.appearance.background.gradient = value;
        });
      }
    });
    bgGroup.append(gradientRow, errorEl);
  }
  if (bg.type === 'pattern') {
    bgGroup.append(
      selectRow({
        label: t('settings.layout.bgPattern'),
        value: bg.pattern,
        options: PATTERNS.map((id) => ({ value: id, label: t(`settings.layout.pattern.${id}`) })),
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.background.pattern = value;
          })
      }),
      rangeRow({
        label: t('settings.layout.patternOpacity'),
        value: bg.patternOpacity,
        min: 0.01,
        max: 0.6,
        step: 0.01,
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.background.patternOpacity = value;
          })
      })
    );
  }
  if (bg.type === 'image' || bg.type === 'video') {
    const kind = bg.type === 'video' ? 'video' : 'image';
    bgGroup.append(
      assetRow(ctx, config, {
        label: t(bg.type === 'video' ? 'settings.layout.bgVideo' : 'settings.layout.bgImage'),
        field: 'assetId',
        kind,
        currentId: bg.assetId
      })
    );
    if (bg.type === 'image') {
      bgGroup.append(
        assetRow(ctx, config, {
          label: t('settings.layout.bgLightImage'),
          field: 'lightAssetId',
          kind: 'image',
          currentId: bg.lightAssetId
        }),
        assetRow(ctx, config, {
          label: t('settings.layout.bgDarkImage'),
          field: 'darkAssetId',
          kind: 'image',
          currentId: bg.darkAssetId
        })
      );
    }
    bgGroup.append(
      selectRow({
        label: t('settings.layout.size'),
        value: bg.size,
        options: [
          { value: 'cover', label: t('settings.layout.sizeCover') },
          { value: 'contain', label: t('settings.layout.sizeContain') },
          { value: 'auto', label: t('settings.layout.sizeAuto') }
        ],
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.background.size = value;
          })
      }),
      selectRow({
        label: t('settings.layout.position'),
        value: bg.position,
        options: [
          { value: 'center', label: t('settings.layout.posCenter') },
          { value: 'top', label: t('settings.layout.posTop') },
          { value: 'bottom', label: t('settings.layout.posBottom') },
          { value: 'left', label: t('settings.layout.posLeft') },
          { value: 'right', label: t('settings.layout.posRight') },
          { value: 'top left', label: t('settings.layout.posTopLeft') },
          { value: 'top right', label: t('settings.layout.posTopRight') },
          { value: 'bottom left', label: t('settings.layout.posBottomLeft') },
          { value: 'bottom right', label: t('settings.layout.posBottomRight') }
        ],
        disabled: ctx.readonly,
        onChange: (value) =>
          updateConfig(ctx, (draft) => {
            draft.appearance.background.position = value;
          })
      })
    );
    if (bg.type === 'video') {
      bgGroup.append(
        h('p', { class: 'inline-note', text: t('settings.layout.videoMuted') }),
        h('p', { class: 'inline-note', text: t('settings.layout.videoReduceMotion') })
      );
    }
  }

  bgGroup.append(
    rangeRow({
      label: t('settings.layout.blur'),
      value: bg.blur,
      min: 0,
      max: 24,
      unit: 'px',
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.blur = value;
        })
    }),
    rangeRow({
      label: t('settings.layout.grain'),
      value: bg.grain,
      min: 0,
      max: 1,
      step: 0.05,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.grain = value;
        })
    }),
    rangeRow({
      label: t('settings.layout.overlay'),
      value: bg.overlay,
      min: 0,
      max: 0.9,
      step: 0.05,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.overlay = value;
        })
    }),
    colorRow({
      label: t('settings.layout.overlayColor'),
      value: bg.overlayColor,
      disabled: ctx.readonly,
      allowEmpty: false,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.overlayColor = value || '#000000';
        })
    }),
    rangeRow({
      label: t('settings.layout.brightness'),
      value: bg.brightness,
      min: 0.5,
      max: 2,
      step: 0.05,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.brightness = value;
        })
    }),
    rangeRow({
      label: t('settings.layout.contrast'),
      value: bg.contrast,
      min: 0.5,
      max: 2,
      step: 0.05,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.contrast = value;
        })
    }),
    toggleRow({
      label: t('settings.layout.vignette'),
      checked: bg.vignette,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.appearance.background.vignette = checked;
        })
    })
  );
  root.append(bgGroup);
  return disabledIfReadonly(ctx, root);
}

/**
 * @param {any} ctx
 * @param {any} config
 * @param {{ label: string, field: 'assetId'|'lightAssetId'|'darkAssetId', kind: 'image'|'video', currentId: string }} opts
 */
function assetRow(ctx, config, opts) {
  const fileInput = h('input', {
    type: 'file',
    attrs: { accept: opts.kind === 'video' ? 'video/mp4,video/webm' : 'image/png,image/jpeg,image/webp,image/gif,image/avif' },
    style: { display: 'none' }
  });
  const status = h('span', { class: 'inline-note', text: opts.currentId ? opts.currentId : t('settings.layout.noAsset') });
  const chooseBtn = h('button', {
    type: 'button',
    class: 'btn',
    text: t(opts.kind === 'video' ? 'settings.layout.chooseVideo' : 'settings.layout.chooseImage'),
    disabled: ctx.readonly
  });
  const removeBtn = h('button', {
    type: 'button',
    class: 'btn danger',
    text: t('settings.layout.removeAsset'),
    disabled: ctx.readonly || !opts.currentId
  });
  const errorEl = h('p', { class: 'inline-error', attrs: { role: 'alert' } });

  chooseBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    errorEl.textContent = '';
    const validation = validateAssetFile(file, opts.kind);
    if (!validation.ok) {
      errorEl.textContent = t(validation.code === 'asset.too_large' ? 'settings.layout.assetTooLarge' : 'settings.layout.assetUnsupported');
      return;
    }
    try {
      const meta = await putAsset(file, { name: file.name });
      const oldId = opts.currentId;
      const ok = await updateConfig(ctx, (draft) => {
        draft.appearance.background[opts.field] = meta.id;
      });
      if (!ok) {
        await deleteAsset(meta.id).catch(() => {});
        return;
      }
      if (oldId) {
        const used = collectUsedAssetIds(ctx.store.getConfig());
        if (!used.has(oldId)) await deleteAsset(oldId).catch(() => {});
      }
      ctx.toast(t('settings.layout.assetSaved'), 'success');
      ctx.panel.showSection('layout');
    } catch (error) {
      const code = error?.code;
      errorEl.textContent =
        code === 'asset.too_large'
          ? t('settings.layout.assetTooLarge')
          : code === 'asset.unsupported'
            ? t('settings.layout.assetUnsupported')
            : code === 'asset.quota'
              ? t('validation.storage.quota')
              : t('settings.layout.assetError');
    }
  });
  removeBtn.addEventListener('click', async () => {
    const oldId = opts.currentId;
    const ok = await updateConfig(ctx, (draft) => {
      draft.appearance.background[opts.field] = '';
    });
    if (!ok) return;
    if (oldId) {
      const used = collectUsedAssetIds(ctx.store.getConfig());
      if (!used.has(oldId)) await deleteAsset(oldId).catch(() => {});
    }
    ctx.toast(t('settings.layout.assetRemoved'), 'success');
    ctx.panel.showSection('layout');
  });

  return h(
    'div',
    {},
    h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label' }, h('span', { class: 'label', text: opts.label }), status),
      h('span', { class: 'setting-control' }, chooseBtn, removeBtn, fileInput)
    ),
    errorEl
  );
}

export { listAssets };
