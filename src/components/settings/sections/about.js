// @ts-check
import { APP_VERSION } from '../../../core/defaults.js';
import { h, t } from '../controls.js';
import { sectionHeader } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderAbout(ctx) {
  const root = h('div');
  root.append(
    sectionHeader(t('settings.about.title')),
    h(
      'div',
      { class: 'setting-group' },
      h('p', { class: 'section-desc', text: t('settings.about.description') }),
      h(
        'p',
        {},
        h('strong', { text: t('settings.about.madeBy') }),
        ' · ',
        h('span', { class: 'code', text: t('settings.about.version', { version: APP_VERSION }) })
      )
    ),
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.about.permissions') }),
      h('p', { class: 'inline-note', text: t('settings.about.permissionsBody') })
    ),
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.about.providers') }),
      h('p', { class: 'inline-note', text: t('settings.about.providersBody') })
    ),
    h(
      'div',
      { class: 'setting-group' },
      h('h4', { text: t('settings.about.license') }),
      h('p', { class: 'inline-note', text: t('settings.about.standalone') })
    ),
    h(
      'div',
      { class: 'setting-group' },
      h(
        'div',
        { class: 'about-links' },
        h('a', {
          href: 'https://github.com/omerdduran/better-start',
          target: '_blank',
          rel: 'noopener noreferrer',
          text: t('settings.about.repository')
        }),
        h('a', {
          href: 'https://github.com/omerdduran/better-start/blob/main/PRIVACY.md',
          target: '_blank',
          rel: 'noopener noreferrer',
          text: t('settings.about.privacy')
        })
      )
    )
  );
  void ctx;
  return root;
}
