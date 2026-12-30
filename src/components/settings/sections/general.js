// @ts-check
import { inputRow, selectRow, toggleRow, h, t } from '../controls.js';
import { updateConfig, sectionHeader, banner, disabledIfReadonly } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderGeneral(ctx) {
  const config = ctx.store.getConfig();
  const isExtension = Boolean(ctx.browser?.isExtension);
  const root = h('div');
  root.append(
    sectionHeader(t('settings.general.title')),
    ctx.readonly ? banner(`${t('settings.managedConfig')} — ${t('settings.managedConfigHint')}`, 'warn') : '',
    inputRow({
      label: t('settings.general.pageTitle'),
      hint: t('settings.general.pageTitleHint'),
      value: config.general.pageTitle,
      maxLength: 100,
      disabled: ctx.readonly,
      onChange: async (value) => {
        const title = value.trim();
        if (!title) return;
        await updateConfig(ctx, (draft) => {
          draft.general.pageTitle = title.slice(0, 100);
        });
      }
    }),
    selectRow({
      label: t('settings.general.language'),
      value: config.general.language,
      disabled: ctx.readonly,
      options: [
        { value: 'auto', label: t('settings.general.languageAuto') },
        { value: 'en', label: 'English' },
        { value: 'tr', label: 'Türkçe' },
        { value: 'de', label: 'Deutsch' }
      ],
      onChange: async (value) => {
        const ok = await updateConfig(ctx, (draft) => {
          draft.general.language = value;
        });
        if (ok) ctx.panel?.refreshLanguage?.();
      }
    }),
    toggleRow({
      label: t('settings.general.focusPage'),
      hint: isExtension ? t('settings.general.focusPageHint') : t('common.extensionOnly'),
      checked: config.general.focusPage,
      disabled: ctx.readonly || !isExtension,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.general.focusPage = checked;
        })
    }),
    toggleRow({
      label: t('settings.general.hoverOnly'),
      hint: t('settings.general.hoverOnlyHint'),
      checked: config.general.settingsIconHoverOnly,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.general.settingsIconHoverOnly = checked;
        })
    })
  );
  return disabledIfReadonly(ctx, root);
}
