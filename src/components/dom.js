// @ts-check
/**
 * Safe DOM construction helpers. Untrusted/user values always go through
 * textContent or explicit property assignment, never HTML interpolation.
 */

/**
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...(Node | string | number | null | undefined | false | Array<Node | string | number | null | undefined | false>)} children
 * @returns {any}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv !== undefined && dv !== null) el.dataset[dk] = String(dv);
      }
    } else if (key === 'style' && typeof value === 'object') {
      for (const [sk, sv] of Object.entries(value)) {
        if (sv !== undefined && sv !== null) {
          if (sk.startsWith('--')) el.style.setProperty(sk, String(sv));
          else el.style[/** @type {any} */ (sk)] = String(sv);
        }
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (
      key === 'value' ||
      key === 'checked' ||
      key === 'disabled' ||
      key === 'selected' ||
      key === 'readOnly' ||
      key === 'htmlFor' ||
      key === 'tabIndex'
    ) {
      el[/** @type {any} */ (key)] = value;
    } else if (key === 'attrs' && typeof value === 'object') {
      for (const [ak, av] of Object.entries(value)) {
        if (av === undefined || av === null || av === false) continue;
        el.setAttribute(ak, av === true ? '' : String(av));
      }
    } else if (key === 'aria' && typeof value === 'object') {
      for (const [ak, av] of Object.entries(value)) {
        if (av === undefined || av === null) continue;
        el.setAttribute(`aria-${ak}`, String(av));
      }
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      el.setAttribute(key, String(value));
    }
  }
  appendChildren(el, children);
  return el;
}

/**
 * @param {Node} parent
 * @param {any[]} children
 */
export function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendChildren(parent, child);
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

/**
 * @param {Node} parent
 * @param {...(Node | string | number | null | undefined | false)} children
 */
export function replaceChildren(parent, ...children) {
  while (parent.firstChild) parent.removeChild(parent.firstChild);
  appendChildren(parent, children);
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function uid(prefix = 'bs') {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// Static local icon geometry (no HTML strings / innerHTML).
/** @type {Record<string, Array<[string, Record<string, string>]>>} */
const ICONS = {
  settings: [
    [
      'path',
      {
        d: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm6.2 3.3-.8-.4a5.6 5.6 0 0 0-.3-.8l.4-.8a.4.4 0 0 0-.1-.5l-1-1a.4.4 0 0 0-.5-.1l-.8.4a5.6 5.6 0 0 0-.8-.3l-.4-.8a.4.4 0 0 0-.4-.2H8.3a.4.4 0 0 0-.4.2l-.4.8-.8.3-.8-.4a.4.4 0 0 0-.5.1l-1 1a.4.4 0 0 0-.1.5l.4.8-.3.8-.8.4a.4.4 0 0 0-.2.4v1.4c0 .2.1.4.2.4l.8.4.3.8-.4.8c-.1.2 0 .4.1.5l1 1c.1.1.4.2.5.1l.8-.4.8.3.4.8c.1.2.2.2.4.2h1.4c.2 0 .4-.1.4-.2l.4-.8.8-.3.8.4c.2.1.4 0 .5-.1l1-1a.4.4 0 0 0 .1-.5l-.4-.8.3-.8.8-.4c.2-.1.2-.2.2-.4V9c0-.2 0-.4-.2-.4Z',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.1',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  close: [['path', { d: 'M4 4l8 8M12 4l-8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' }]],
  search: [
    ['circle', { cx: '7', cy: '7', r: '4', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' }],
    ['path', { d: 'M10 10l3.5 3.5', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }]
  ],
  link: [
    [
      'path',
      {
        d: 'M6.5 9.5l3-3M7 4.5l1-1a2.4 2.4 0 0 1 3.4 3.4l-1 1M9 11.5l-1 1a2.4 2.4 0 0 1-3.4-3.4l1-1',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round'
      }
    ]
  ],
  copy: [
    ['rect', { x: '5', y: '5', width: '7', height: '8', rx: '1.2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2' }],
    [
      'path',
      { d: 'M3.5 10.5V4.2c0-.7.5-1.2 1.2-1.2h5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round' }
    ]
  ],
  plus: [['path', { d: 'M8 3.5v9M3.5 8h9', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' }]],
  trash: [
    [
      'path',
      {
        d: 'M3.5 4.5h9M6 4.5V3.2h4v1.3M5 4.5l.5 8h5l.5-8M6.8 7v3.5M9.2 7v3.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.1',
        'stroke-linecap': 'round'
      }
    ]
  ],
  edit: [
    [
      'path',
      {
        d: 'M3.5 12.5l.7-2.8 6.4-6.4 2.1 2.1-6.4 6.4-2.8.7ZM9.6 4.4l2.1 2.1',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  up: [
    [
      'path',
      {
        d: 'M8 12V4M4.5 7.5L8 4l3.5 3.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  down: [
    [
      'path',
      {
        d: 'M8 4v8M4.5 8.5L8 12l3.5-3.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  check: [
    [
      'path',
      {
        d: 'M3.5 8.5l3 3 6-6.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.4',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  download: [
    [
      'path',
      {
        d: 'M8 3v7M5 7.5L8 10.5l3-3M3.5 12.5h9',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  upload: [
    [
      'path',
      {
        d: 'M8 10.5V3.5M5 6.5L8 3.5l3 3M3.5 12.5h9',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  external: [
    [
      'path',
      {
        d: 'M9 3.5h3.5V7M12 4L7 9M11 9.5v2.2c0 .7-.6 1.3-1.3 1.3H4.8c-.7 0-1.3-.6-1.3-1.3V6.8c0-.7.6-1.3 1.3-1.3h2.2',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round'
      }
    ]
  ],
  globe: [
    ['circle', { cx: '8', cy: '8', r: '5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.1' }],
    ['path', { d: 'M3.2 8h9.6M8 3a9 9 0 0 1 0 10M8 3a9 9 0 0 0 0 10', fill: 'none', stroke: 'currentColor', 'stroke-width': '1' }]
  ],
  clock: [
    ['circle', { cx: '8', cy: '8', r: '5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2' }],
    ['path', { d: 'M8 5v3.2l2 1.2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round' }]
  ],
  eye: [
    [
      'path',
      {
        d: 'M1.8 8s2.2-4 6.2-4 6.2 4 6.2 4-2.2 4-6.2 4-6.2-4-6.2-4Z',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linejoin': 'round'
      }
    ],
    ['circle', { cx: '8', cy: '8', r: '1.9', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2' }]
  ],
  eyeOff: [
    [
      'path',
      {
        d: 'M2.2 2.2l11.6 11.6M4.2 4.9C2.8 6.1 1.8 8 1.8 8s2.2 4 6.2 4c1.1 0 2.1-.3 3-.8M6.6 4.2c.5-.1 1-.2 1.4-.2 4 0 6.2 4 6.2 4s-.7 1.3-1.9 2.4',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ],
  refresh: [
    [
      'path',
      {
        d: 'M12.5 8a4.5 4.5 0 1 1-1.4-3.3M12.5 3v2.5H10',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }
    ]
  ]
};

/**
 * Static local SVG icon built with DOM APIs (no HTML strings).
 * @param {keyof typeof ICONS} name
 * @param {number} [size]
 */
export function icon(name, size = 16) {
  const span = document.createElement('span');
  span.className = 'bs-icon';
  span.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('focusable', 'false');
  for (const [tag, attrs] of ICONS[name] ?? []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  span.append(svg);
  return span;
}

/**
 * Dispatch a composed custom event that bubbles through shadow DOM.
 * @param {EventTarget} target
 * @param {string} name
 * @param {any} [detail]
 */
export function emit(target, name, detail) {
  target.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}
