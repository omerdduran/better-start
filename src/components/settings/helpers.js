// @ts-check
import { errorText, h, t } from './controls.js';

/**
 * @param {any} ctx
 * @param {(draft: any) => void | Promise<void>} mutator
 * @param {{ successMessage?: string }} [opts]
 */
export async function updateConfig(ctx, mutator, opts = {}) {
  if (ctx.readonly) {
    ctx.toast(t('settings.managedConfig'), 'error');
    return false;
  }
  try {
    await ctx.store.updateConfig(mutator);
    if (opts.successMessage) ctx.toast(opts.successMessage, 'success');
    return true;
  } catch (error) {
    ctx.toast(errorText(error), 'error');
    return false;
  }
}

/**
 * Explicitly enable or disable browser synchronization.
 * @param {any} ctx
 * @param {boolean} enabled
 */
export async function setSyncEnabled(ctx, enabled) {
  if (ctx.readonly) {
    ctx.toast(t('settings.managedConfig'), 'error');
    return false;
  }
  try {
    await ctx.store.setSyncEnabled(enabled);
    return true;
  } catch (error) {
    ctx.toast(errorText(error), 'error');
    return false;
  }
}

/**
 * @param {any} ctx
 * @param {(draft: any) => void | Promise<void>} mutator
 */
export async function updateLocal(ctx, mutator) {
  try {
    await ctx.store.updateLocal(mutator);
    return true;
  } catch (error) {
    ctx.toast(errorText(error), 'error');
    return false;
  }
}

/**
 * @param {string} title
 * @param {string} [description]
 */
export function sectionHeader(title, description) {
  return h(
    'div',
    {},
    h('h3', { class: 'section-title', text: title }),
    description ? h('p', { class: 'section-desc', text: description }) : null
  );
}

/**
 * @param {string} text
 * @param {string} [tone]
 */
export function banner(text, tone = '') {
  return h('div', { class: `banner${tone ? ` ${tone}` : ''}`, text });
}

/**
 * @param {any} ctx
 * @param {any} node
 */
export function disabledIfReadonly(ctx, node) {
  if (!ctx.readonly) return node;
  const walk = (/** @type {any} */ el) => {
    if (el.matches && el.matches('input, select, textarea, button')) el.disabled = true;
    for (const child of el.children ?? []) walk(child);
  };
  walk(node);
  return node;
}

export { h, t, errorText };
