// @ts-check
import { validateConfig } from '../../../core/validation.js';
import { eventToShortcut, isValidShortcut } from '../../../core/shortcuts.js';
import { h, t } from '../controls.js';
import { updateConfig, sectionHeader, banner, disabledIfReadonly } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderKeyboard(ctx) {
  const config = ctx.store.getConfig();
  const root = h('div');
  root.append(
    sectionHeader(t('settings.keyboard.title')),
    ctx.readonly ? banner(t('settings.managedConfigHint'), 'warn') : '',
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.keyboard.shortcuts') }),
      renderShortcutRow(ctx, config, 'openPalette', t('settings.keyboard.openPalette')),
      renderShortcutRow(ctx, config, 'openSettings', t('settings.keyboard.openSettings'))
    ),
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.keyboard.fixedTitle') }),
      h(
        'ul',
        { class: 'help-list' },
        h('li', { text: t('settings.keyboard.fixed.typing') }),
        h('li', { text: t('settings.keyboard.fixed.escape') }),
        h('li', { text: t('settings.keyboard.fixed.arrows') }),
        h('li', { text: t('settings.keyboard.fixed.tab') }),
        h('li', { text: t('settings.keyboard.fixed.enter') }),
        h('li', { text: t('settings.keyboard.fixed.copy') }),
        h('li', { text: t('settings.keyboard.fixed.slash') })
      ),
      h('p', { class: 'inline-note', text: t('settings.keyboard.reserved') })
    )
  );
  return disabledIfReadonly(ctx, root);
}

/**
 * @param {any} ctx
 * @param {any} config
 * @param {'openPalette'|'openSettings'} key
 * @param {string} labelText
 */
function renderShortcutRow(ctx, config, key, labelText) {
  const button = h('button', { type: 'button', class: 'btn shortcut-capture', text: config.shortcuts[key], disabled: ctx.readonly });
  const errorEl = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  let recording = false;
  const finish = () => {
    recording = false;
    button.textContent = ctx.store.getConfig().shortcuts[key];
    document.removeEventListener('keydown', onKey, true);
  };
  /** @param {KeyboardEvent} event */
  const onKey = async (event) => {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      finish();
      return;
    }
    const shortcut = eventToShortcut(event);
    if (!shortcut || !isValidShortcut(shortcut)) {
      errorEl.textContent = t('settings.keyboard.invalid');
      return;
    }
    const otherKey = key === 'openPalette' ? 'openSettings' : 'openPalette';
    if (ctx.store.getConfig().shortcuts[otherKey] === shortcut) {
      errorEl.textContent = t('settings.keyboard.conflict');
      return;
    }
    finish();
    const ok = await updateConfig(ctx, (draft) => {
      draft.shortcuts[key] = shortcut;
    });
    if (ok) {
      button.textContent = shortcut;
      errorEl.textContent = '';
      // Validate full config to ensure shortcut parser accepts it.
      const check = validateConfig(ctx.store.getConfig());
      if (!check.ok) errorEl.textContent = t('settings.keyboard.invalid');
    }
  };
  button.addEventListener('click', () => {
    if (recording) {
      finish();
      return;
    }
    recording = true;
    errorEl.textContent = '';
    button.textContent = t('settings.keyboard.recording');
    document.addEventListener('keydown', onKey, true);
    ctx.addCleanup?.(() => {
      if (recording) {
        recording = false;
        document.removeEventListener('keydown', onKey, true);
      }
    });
  });
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'setting-row' },
      h(
        'span',
        { class: 'setting-label' },
        h('span', { class: 'label', text: labelText }),
        h('span', { class: 'hint', text: t('settings.keyboard.pressKeys') })
      ),
      h('div', { class: 'setting-control' }, button)
    ),
    errorEl
  );
}
