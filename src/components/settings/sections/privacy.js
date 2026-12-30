// @ts-check
import { removeOptionalPermission, requestOptionalPermission } from '../../../platform/tabs.js';
import { h, t } from '../controls.js';
import { banner, sectionHeader, updateConfig, setSyncEnabled } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderPrivacy(ctx) {
  const config = ctx.store.getConfig();
  const status = ctx.store.getStatus();
  const root = h('div');
  let alive = true;
  ctx.addCleanup?.(() => {
    alive = false;
  });
  root.append(
    sectionHeader(t('settings.privacy.title')),
    banner(t('settings.privacy.localFirst'), ''),
    h('div', { class: 'banner' }, t('settings.privacy.localFirstBody'))
  );

  // Network features status
  root.append(
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.privacy.networkTitle') }),
      h(
        'div',
        { class: 'setting-row' },
        h(
          'span',
          { class: 'setting-label' },
          h('span', { class: 'label', text: t('settings.privacy.weatherToggle') }),
          h('span', { class: 'hint', text: t('settings.privacy.weatherToggleHint') })
        ),
        h(
          'span',
          { class: 'setting-control' },
          h('span', { class: 'badge', text: config.privacy.weather ? t('common.on') : t('common.off') }),
          h('button', {
            type: 'button',
            class: 'btn',
            text: t('settings.widgets.weather'),
            onclick: () => ctx.panel.showSection('widgets')
          })
        )
      ),
      h(
        'div',
        { class: 'setting-row' },
        h(
          'span',
          { class: 'setting-label' },
          h('span', { class: 'label', text: t('settings.privacy.geocodingToggle') }),
          h('span', { class: 'hint', text: t('settings.privacy.geocodingToggleHint') })
        ),
        h(
          'span',
          { class: 'setting-control' },
          h('span', { class: 'badge', text: config.privacy.geocoding ? t('common.on') : t('common.off') }),
          h('button', {
            type: 'button',
            class: 'btn',
            text: t('settings.widgets.weather'),
            onclick: () => ctx.panel.showSection('widgets')
          })
        )
      ),
      h(
        'div',
        { class: 'setting-row' },
        h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.privacy.remoteSuggestions') })),
        h('span', { class: 'setting-control' }, h('span', { class: 'inline-note', text: t('settings.privacy.remoteSuggestionsOff') }))
      ),
      h(
        'div',
        { class: 'setting-row' },
        h('span', { class: 'setting-label' }, h('span', { class: 'label', text: t('settings.privacy.remoteFavicons') })),
        h('span', { class: 'setting-control' }, h('span', { class: 'inline-note', text: t('settings.privacy.remoteFaviconsOff') }))
      )
    )
  );

  // Browser synchronization
  const syncGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.privacy.syncTitle') }));
  const syncStatusText = status.backend === 'sync' ? t('settings.privacy.syncEnabled') : t('settings.privacy.syncDisabled');
  syncGroup.append(
    h('p', { class: 'inline-note', text: t('settings.privacy.syncExplain') }),
    !status.syncAvailable ? banner(t('settings.privacy.syncUnavailable'), 'warn') : '',
    h(
      'div',
      { class: 'setting-row' },
      h(
        'span',
        { class: 'setting-label' },
        h('span', { class: 'label', text: t('settings.privacy.sync') }),
        h('span', { class: 'hint', text: syncStatusText })
      ),
      h(
        'span',
        { class: 'setting-control' },
        h('span', {
          class: 'badge',
          text:
            status.backend === 'sync'
              ? t('settings.privacy.backendSync')
              : status.fallback
                ? t('settings.privacy.backendFallback')
                : t('settings.privacy.backendLocal')
        }),
        (() => {
          const btn = h('button', {
            type: 'button',
            class: 'btn',
            text: config.privacy.sync ? t('common.disable') : t('common.enable'),
            disabled: ctx.readonly || (!status.syncAvailable && !config.privacy.sync)
          });
          btn.addEventListener('click', async () => {
            if (config.privacy.sync) {
              const ok = await setSyncEnabled(ctx, false);
              if (ok) ctx.panel.showSection('privacy');
              return;
            }
            const confirmed = await ctx.confirm({
              title: t('settings.privacy.syncTitle'),
              body: `${t('settings.privacy.syncExplain')}\n\n${t('settings.privacy.syncEnableWarning')}`,
              confirmLabel: t('common.enable')
            });
            if (!confirmed) return;
            const ok = await setSyncEnabled(ctx, true);
            if (ok) ctx.panel.showSection('privacy');
          });
          return btn;
        })()
      )
    )
  );
  root.append(syncGroup);

  // Optional permissions
  const permGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.privacy.permissionsTitle') }));
  const isExtension = Boolean(ctx.browser?.isExtension);
  if (!isExtension) {
    permGroup.append(h('p', { class: 'inline-note', text: t('settings.about.standalone') }));
  } else {
    permGroup.append(
      h('p', { class: 'inline-note', text: t('settings.privacy.requiredNote') }),
      ctx.browser?.platform === 'firefox' ? h('p', { class: 'inline-note', text: t('settings.privacy.firefoxDataNote') }) : ''
    );
  }
  const tabRow = buildPermissionRow(ctx, {
    settingKey: 'tabSearch',
    permission: 'tabs',
    label: t('settings.privacy.tabSearch'),
    hint: t('settings.privacy.tabSearchHint'),
    enabled: config.privacy.tabSearch,
    isExtension
  });
  const bookmarkRow = buildPermissionRow(ctx, {
    settingKey: 'bookmarkSearch',
    permission: 'bookmarks',
    label: t('settings.privacy.bookmarkSearch'),
    hint: t('settings.privacy.bookmarkSearchHint'),
    enabled: config.privacy.bookmarkSearch,
    isExtension
  });
  permGroup.append(tabRow.row, bookmarkRow.row);
  root.append(permGroup);

  // Storage summary
  root.append(
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.privacy.storageTitle') }),
      h('p', { class: 'inline-note', text: t('settings.privacy.storageLocal') }),
      h('p', { class: 'inline-note', text: t('settings.privacy.storageSync') }),
      h('p', { class: 'inline-note', text: t('settings.privacy.storageMedia') }),
      h('p', { class: 'inline-note', text: t('settings.privacy.storageWeather') }),
      h('p', { class: 'inline-note', text: t('settings.privacy.noTelemetry') })
    )
  );

  // Check actual permission states asynchronously (permission may have been revoked).
  const refreshPermissions = async () => {
    if (!isExtension) return;
    for (const row of [tabRow, bookmarkRow]) {
      if (!row.permission) continue;
      const granted = await ctx.browser.permissions.contains({ permissions: [row.permission] });
      if (!alive) return;
      row.granted = granted;
      row.update(granted);
    }
  };
  refreshPermissions();
  return root;
}

/**
 * @param {any} ctx
 * @param {{ settingKey: 'tabSearch'|'bookmarkSearch', permission: 'tabs'|'bookmarks', label: string, hint: string, enabled: boolean, isExtension: boolean }} opts
 */
function buildPermissionRow(ctx, opts) {
  let granted = false;
  const statusBadge = h('span', { class: 'badge', text: '…' });
  const button = h('button', { type: 'button', class: 'btn', text: t('common.enable'), disabled: !opts.isExtension || ctx.readonly });
  const update = (/** @type {boolean} */ grantedNow) => {
    statusBadge.textContent = grantedNow ? t('settings.privacy.permissionGranted') : t('settings.privacy.permissionNotGranted');
    if (ctx.store.getConfig().privacy[opts.settingKey] && grantedNow) {
      button.textContent = t('settings.privacy.disablePermission');
      button.dataset.action = 'disable';
    } else {
      button.textContent = t('settings.privacy.enablePermission');
      button.dataset.action = 'enable';
    }
    button.disabled = !opts.isExtension || ctx.readonly;
  };
  button.addEventListener('click', async () => {
    if (ctx.readonly) return;
    const current = ctx.store.getConfig().privacy[opts.settingKey];
    if (current) {
      await updateConfig(ctx, (draft) => {
        draft.privacy[opts.settingKey] = false;
      });
      await removeOptionalPermission(ctx.browser, opts.permission).catch(() => {});
      ctx.panel.showSection('privacy');
      return;
    }
    const result = await requestOptionalPermission(ctx.browser, opts.permission);
    if (!result.granted) {
      ctx.toast(result.unavailable ? t('common.extensionOnly') : t('settings.privacy.requestFailed'), 'error');
      return;
    }
    const ok = await updateConfig(ctx, (draft) => {
      draft.privacy[opts.settingKey] = true;
    });
    if (ok) ctx.panel.showSection('privacy');
  });
  const row = h(
    'div',
    { class: 'setting-row' },
    h('span', { class: 'setting-label' }, h('span', { class: 'label', text: opts.label }), h('span', { class: 'hint', text: opts.hint })),
    h('span', { class: 'setting-control' }, statusBadge, button)
  );
  update(false);
  return {
    row,
    permission: opts.permission,
    granted,
    update
  };
}
