// @ts-check
import { exportConfiguration, parseImportText, prepareImport } from '../../../core/config-io.js';
import { cleanupUnusedAssets } from '../../../platform/assets.js';
import { downloadText, pickTextFile } from '../../../platform/download.js';
import { h, t, translateError } from '../controls.js';
import { banner, sectionHeader } from '../helpers.js';
import { collectUsedAssetIds } from './layout.js';

/**
 * @param {any} ctx
 */
export function renderData(ctx) {
  const config = ctx.store.getConfig();
  const status = ctx.store.getStatus();
  const root = h('div');
  root.append(sectionHeader(t('settings.data.title')));
  if (config.privacy.sync) {
    root.append(banner(t('settings.privacy.syncExplain')));
  }
  if (ctx.readonly) root.append(banner(t('settings.managedConfigHint'), 'warn'));

  // Export
  const exportGroup = h('div', { class: 'setting-group' });
  const localCheck = h('input', { type: 'checkbox', id: 'export-local-data' });
  const exportMessage = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const exportBtn = h('button', { type: 'button', class: 'btn primary', text: t('settings.data.exportButton') });
  exportBtn.addEventListener('click', () => {
    exportMessage.textContent = '';
    try {
      const json = exportConfiguration(ctx.store.getConfig(), ctx.store.getLocalData(), {
        includeLocal: localCheck.checked
      });
      downloadText('better-start-config.json', json);
      ctx.toast(t('settings.data.exported'), 'success');
    } catch (error) {
      exportMessage.textContent = translateError(error);
    }
  });
  exportGroup.append(
    h('h4', { text: t('settings.data.exportTitle') }),
    h('p', { class: 'inline-note', text: t('settings.data.exportIntro') }),
    h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.data.includeConfig') })),
      h('span', { class: 'setting-control' }, h('span', { class: 'badge', text: t('common.on') }))
    ),
    h(
      'label',
      { class: 'row', style: { fontSize: '0.8rem', margin: '6px 0' } },
      localCheck,
      h('span', { text: t('settings.data.includeLocal') })
    ),
    h('p', { class: 'inline-note', text: t('settings.data.localWarning') }),
    h('div', { class: 'form-actions' }, exportBtn),
    exportMessage
  );
  root.append(exportGroup);

  // Import
  const importGroup = h('div', { class: 'setting-group' });
  const importError = h('div', { attrs: { role: 'alert' } });
  const importBtn = h('button', { type: 'button', class: 'btn', text: t('settings.data.importButton'), disabled: ctx.readonly });
  importBtn.addEventListener('click', async () => {
    importError.replaceChildren();
    const file = await pickTextFile({ accept: '.json,application/json', maxBytes: 1024 * 1024 });
    if (!file) return;
    if (file.tooLarge) {
      importError.append(h('p', { class: 'inline-error', text: t('settings.data.importFileTooLarge') }));
      return;
    }
    if (file.error) {
      importError.append(h('p', { class: 'inline-error', text: t('common.error') }));
      return;
    }
    let parsed;
    try {
      parsed = parseImportText(file.text);
    } catch (error) {
      importError.append(
        h('p', {
          class: 'inline-error',
          text: error?.code === 'import.file_too_large' ? t('settings.data.importFileTooLarge') : t('settings.data.importInvalidJson')
        })
      );
      return;
    }
    const prepared = /** @type {any} */ (prepareImport(parsed));
    if (!prepared.ok) {
      const box = h(
        'div',
        { class: 'banner error' },
        h('div', { text: t('settings.data.importValidationFailed') }),
        h(
          'ul',
          { style: { margin: '6px 0 0', paddingLeft: '18px' } },
          prepared.errors.slice(0, 12).map((err) => h('li', { text: `${err.path ? `${err.path}: ` : ''}${translateError(err)}` }))
        )
      );
      importError.append(box);
      return;
    }
    const confirmed = await ctx.confirm({
      title: t('settings.data.importConfirmTitle'),
      body: `${t('settings.data.importConfirmBody')}${prepared.migrated ? `\n\n${t('settings.data.importLegacy')}` : ''}`,
      confirmLabel: t('settings.data.importConfirmAction')
    });
    if (!confirmed) return;
    try {
      const result = await ctx.store.replaceConfig(prepared.config, prepared.localData ?? undefined);
      ctx.toast(t('settings.data.importSuccess'), 'success');
      if (result.warnings?.length) ctx.toast(t('settings.data.importSanitized'), 'info');
      ctx.panel.refreshLanguage?.();
    } catch (error) {
      importError.append(h('p', { class: 'inline-error', text: translateError(error) }));
    }
  });
  importGroup.append(
    h('h4', { text: t('settings.data.importTitle') }),
    h('p', { class: 'inline-note', text: t('settings.data.importIntro') }),
    h('div', { class: 'form-actions' }, importBtn),
    importError
  );
  root.append(importGroup);

  // Reset
  const resetGroup = h('div', { class: 'setting-group' });
  const resetLocalCheck = h('input', { type: 'checkbox', id: 'reset-local-data' });
  const resetBtn = h('button', { type: 'button', class: 'btn danger', text: t('settings.data.resetButton'), disabled: ctx.readonly });
  resetBtn.addEventListener('click', async () => {
    const confirmed = await ctx.confirm({
      title: t('settings.data.resetConfirmTitle'),
      body: t('settings.data.resetConfirmBody'),
      confirmLabel: t('settings.data.resetConfirmAction'),
      danger: true
    });
    if (!confirmed) return;
    try {
      await ctx.store.resetConfig({ includeLocal: resetLocalCheck.checked });
      if (resetLocalCheck.checked) {
        await cleanupUnusedAssets(new Set()).catch(() => {});
      }
      ctx.toast(t('settings.data.resetDone'), 'success');
      ctx.panel.refreshLanguage?.();
    } catch (error) {
      ctx.toast(translateError(error), 'error');
    }
  });
  resetGroup.append(
    h('h4', { text: t('settings.data.resetTitle') }),
    h('p', { class: 'inline-note', text: t('settings.data.resetIntro') }),
    h(
      'label',
      { class: 'row', style: { fontSize: '0.8rem', margin: '6px 0' } },
      resetLocalCheck,
      h('span', { text: t('settings.data.includeLocalReset') })
    ),
    h('div', { class: 'form-actions' }, resetBtn)
  );
  root.append(resetGroup);

  // Migration & maintenance
  const maintGroup = h('div', { class: 'setting-group' });
  const cleanupMsg = h('p', { class: 'inline-note', attrs: { role: 'status' } });
  const cleanupBtn = h('button', { type: 'button', class: 'btn', text: t('settings.data.cleanupAssets') });
  cleanupBtn.addEventListener('click', async () => {
    try {
      const used = collectUsedAssetIds(ctx.store.getConfig());
      const removed = await cleanupUnusedAssets(used);
      cleanupMsg.textContent = t('settings.data.cleanupAssetsDone', { count: removed });
    } catch {
      cleanupMsg.textContent = t('common.error');
    }
  });
  maintGroup.append(
    h('h4', { text: t('settings.data.migrationTitle') }),
    h('p', { class: 'inline-note', text: t('settings.data.migrationInfo') }),
    status.migrated ? banner(t('settings.data.importLegacy')) : '',
    status.recovery ? banner(`${translateError({ code: status.recovery.code })}`, 'error') : '',
    h('div', { class: 'form-actions' }, cleanupBtn),
    cleanupMsg
  );
  root.append(maintGroup);
  void getUsedAssetIds;
  return root;
}

function getUsedAssetIds() {
  return new Set();
}
