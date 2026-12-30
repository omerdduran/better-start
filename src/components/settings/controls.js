// @ts-check
import { h, icon, uid } from '../dom.js';
import { t, translateError } from '../../locales/index.js';

export { h, icon, uid, t, translateError };

/**
 * @param {string} label
 * @param {string} [hint]
 */
export function settingLabel(label, hint) {
  return h(
    'span',
    { class: 'setting-label' },
    h('span', { class: 'label', text: label }),
    hint ? h('span', { class: 'hint', text: hint }) : null
  );
}

/**
 * @param {string} tag
 * @param {Record<string, any>} props
 */
export function field(tag, props = {}) {
  const el = h(tag, { class: props.class ?? (tag === 'textarea' ? 'textarea' : tag === 'select' ? 'select' : 'text'), ...props });
  return el;
}

/**
 * @param {{ label: string, hint?: string, control: Node, vertical?: boolean }} options
 */
export function row(options) {
  return h(
    'div',
    { class: `setting-row${options.vertical ? ' vertical' : ''}` },
    settingLabel(options.label, options.hint),
    h('div', { class: 'setting-control' }, options.control)
  );
}

/**
 * @param {{ label: string, hint?: string, checked: boolean, onChange: (checked: boolean) => any, disabled?: boolean, id?: string }} options
 */
export function toggleRow(options) {
  const id = options.id ?? uid('toggle');
  const input = /** @type {HTMLInputElement} */ (
    h('input', { id, type: 'checkbox', checked: options.checked, disabled: options.disabled })
  );
  input.addEventListener('change', () => options.onChange(input.checked));
  const control = h('label', { class: 'switch', attrs: { for: id } }, input, h('span', { class: 'track' }));
  const label = h(
    'label',
    { class: 'setting-label', htmlFor: id },
    h('span', { class: 'label', text: options.label }),
    options.hint ? h('span', { class: 'hint', text: options.hint }) : null
  );
  return h('div', { class: 'setting-row' }, label, h('div', { class: 'setting-control' }, control));
}

/**
 * @param {{ label: string, hint?: string, value: string, options: Array<{value: string, label: string}>, onChange: (value: string) => any, disabled?: boolean, wide?: boolean, id?: string }} opts
 */
export function selectRow(opts) {
  const id = opts.id ?? uid('select');
  const select = h('select', { id, class: opts.wide ? 'select wide' : 'select', disabled: opts.disabled });
  for (const option of opts.options) {
    const el = h('option', { value: option.value, text: option.label, selected: option.value === opts.value });
    select.append(el);
  }
  select.value = opts.value;
  select.addEventListener('change', () => opts.onChange(select.value));
  if (opts.hint || opts.label) {
    return h(
      'div',
      { class: 'setting-row' },
      h(
        'label',
        { class: 'setting-label', htmlFor: id },
        h('span', { class: 'label', text: opts.label }),
        opts.hint ? h('span', { class: 'hint', text: opts.hint }) : null
      ),
      h('div', { class: 'setting-control' }, select)
    );
  }
  return select;
}

/**
 * @param {{ label: string, hint?: string, value: string, type?: string, placeholder?: string, maxLength?: number, onChange: (value: string) => any, disabled?: boolean, inputMode?: string, min?: number, max?: number, step?: number, wide?: boolean }} opts
 */
export function inputRow(opts) {
  const id = uid('input');
  const input = h('input', {
    id,
    type: opts.type ?? 'text',
    value: opts.value ?? '',
    placeholder: opts.placeholder ?? '',
    disabled: opts.disabled,
    class: opts.wide ? 'text wide' : 'text',
    attrs: {
      ...(opts.maxLength ? { maxlength: String(opts.maxLength) } : {}),
      ...(opts.inputMode ? { inputmode: opts.inputMode } : {}),
      ...(opts.min !== undefined ? { min: String(opts.min) } : {}),
      ...(opts.max !== undefined ? { max: String(opts.max) } : {}),
      ...(opts.step !== undefined ? { step: String(opts.step) } : {})
    }
  });
  input.value = opts.value ?? '';
  input.addEventListener('change', () => opts.onChange(input.value));
  return h(
    'div',
    { class: 'setting-row' },
    h(
      'label',
      { class: 'setting-label', htmlFor: id },
      h('span', { class: 'label', text: opts.label }),
      opts.hint ? h('span', { class: 'hint', text: opts.hint }) : null
    ),
    h('div', { class: 'setting-control' }, input)
  );
}

/**
 * @param {{ label: string, hint?: string, value: number, min: number, max: number, step?: number, unit?: string, onChange: (value: number) => any, disabled?: boolean }} opts
 */
export function rangeRow(opts) {
  const id = uid('range');
  const output = h('span', { class: 'hint', text: `${opts.value}${opts.unit ?? ''}` });
  const input = h('input', {
    id,
    type: 'range',
    min: String(opts.min),
    max: String(opts.max),
    step: String(opts.step ?? 1),
    value: String(opts.value),
    disabled: opts.disabled
  });
  input.value = String(opts.value);
  input.addEventListener('input', () => {
    output.textContent = `${input.value}${opts.unit ?? ''}`;
  });
  input.addEventListener('change', () => opts.onChange(Number(input.value)));
  return h(
    'div',
    { class: 'setting-row' },
    h(
      'label',
      { class: 'setting-label', htmlFor: id },
      h('span', { class: 'label', text: opts.label }),
      opts.hint ? h('span', { class: 'hint', text: opts.hint }) : null
    ),
    h('div', { class: 'setting-control' }, input, output)
  );
}

/**
 * @param {{ label: string, value: string, onChange: (value: string) => any, disabled?: boolean, allowEmpty?: boolean }} opts
 */
export function colorRow(opts) {
  const id = uid('color');
  const fallback = '#000000';
  const input = h('input', { id, type: 'color', value: opts.value || fallback, disabled: opts.disabled });
  input.value = opts.value || fallback;
  const text = h('span', { class: 'code', text: opts.value || '—' });
  const reset = h('button', { type: 'button', class: 'btn ghost', text: t('common.reset'), disabled: opts.disabled || !opts.value });
  input.addEventListener('input', () => {
    text.textContent = input.value;
  });
  input.addEventListener('change', () => {
    reset.disabled = false;
    opts.onChange(input.value);
  });
  reset.addEventListener('click', () => {
    input.value = fallback;
    text.textContent = '—';
    reset.disabled = true;
    opts.onChange('');
  });
  return h(
    'div',
    { class: 'setting-row' },
    h('label', { class: 'setting-label', htmlFor: id }, h('span', { class: 'label', text: opts.label })),
    h('div', { class: 'setting-control' }, input, text, opts.allowEmpty === false ? null : reset)
  );
}

/**
 * @param {{ label: string, hint?: string, options: Array<{value: string, label: string}>, value: string, onChange: (value: string) => any, disabled?: boolean, vertical?: boolean }} opts
 */
export function segmentedRow(opts) {
  const group = h('div', { class: 'setting-control', attrs: { role: 'group', 'aria-label': opts.label } });
  const buttons = [];
  for (const option of opts.options) {
    const button = h('button', {
      type: 'button',
      class: 'btn',
      text: option.label,
      attrs: { 'aria-pressed': option.value === opts.value ? 'true' : 'false' },
      disabled: opts.disabled
    });
    button.addEventListener('click', async () => {
      for (const b of buttons) b.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      await opts.onChange(option.value);
    });
    buttons.push(button);
    group.append(button);
  }
  if (opts.vertical) {
    return h('div', { class: 'setting-row vertical' }, settingLabel(opts.label, opts.hint), group);
  }
  return h('div', { class: 'setting-row' }, settingLabel(opts.label, opts.hint), group);
}

/**
 * @param {{ label: string, hint?: string, value: string, placeholder?: string, rows?: number, onChange: (value: string) => any, disabled?: boolean, maxLength?: number }} opts
 */
export function textareaRow(opts) {
  const id = uid('textarea');
  const textarea = h('textarea', {
    id,
    placeholder: opts.placeholder ?? '',
    disabled: opts.disabled,
    attrs: { rows: String(opts.rows ?? 3), ...(opts.maxLength ? { maxlength: String(opts.maxLength) } : {}) }
  });
  textarea.value = opts.value ?? '';
  textarea.addEventListener('change', () => opts.onChange(textarea.value));
  return h(
    'div',
    { class: 'setting-row vertical' },
    h(
      'label',
      { class: 'setting-label', htmlFor: id },
      h('span', { class: 'label', text: opts.label }),
      opts.hint ? h('span', { class: 'hint', text: opts.hint }) : null
    ),
    textarea
  );
}

/**
 * @param {string} message
 */
export function errorNode(message) {
  return h('p', { class: 'inline-error', text: message, attrs: { role: 'alert' } });
}

/**
 * @param {string} message
 */
export function noteNode(message) {
  return h('p', { class: 'inline-note', text: message });
}

/**
 * @param {any} error
 */
export function errorText(error) {
  if (error?.code && error.code.startsWith('storage.')) return translateError({ code: error.code, params: error.params });
  return translateError(error);
}

export { settingLabel as label };
