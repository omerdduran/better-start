// @ts-check
import { t } from '../../locales/index.js';
import { h, replaceChildren } from '../dom.js';
import { WidgetBase } from './common.js';

function makeId() {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export class TodoWidget extends WidgetBase {
  constructor() {
    super();
    this.signature = '';
    this.editingId = '';
  }

  extraCss() {
    return `
      .add-form { display: flex; gap: 4px; margin-bottom: 8px; }
      .add-form input { flex: 1; }
      ul.todos { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
      li.todo { display: flex; align-items: center; gap: 6px; padding: 3px 0; }
      li.todo label { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; font-size: 0.82rem; }
      li.todo input[type="checkbox"] { accent-color: var(--color-accent); width: 15px; height: 15px; flex: none; }
      .text { overflow-wrap: anywhere; }
      li.todo.done .text { text-decoration: line-through; color: var(--color-text-subtle); }
      .actions { display: flex; gap: 2px; flex: none; }
      .actions button { padding: 2px 5px; min-height: 22px; font-size: 0.7rem; }
      .empty { margin: 4px 0 0; }
      input.edit-input { flex: 1; min-width: 0; }
      .error { color: var(--color-error); font-size: 0.7rem; margin-top: 3px; }
    `;
  }

  onMount() {
    this.input = h('input', {
      type: 'text',
      placeholder: t('widget.todo.placeholder'),
      attrs: { 'aria-label': t('widget.todo.placeholder'), maxlength: '500' }
    });
    this.errorEl = h('div', { class: 'error', attrs: { role: 'alert' } });
    const submit = h('button', { type: 'submit', class: 'primary', text: t('widget.todo.add') });
    this.form = h('form', { class: 'add-form' }, this.input, submit);
    this.form.addEventListener('submit', (event) => this.addTodo(event));
    this.input.addEventListener('input', () => {
      this.input.removeAttribute('aria-invalid');
      this.errorEl.textContent = '';
    });
    this.list = h('ul', { class: 'todos' });
    this.empty = h('p', { class: 'empty', text: t('widget.todo.empty') });
    const card = h(
      'section',
      { class: 'card', attrs: { 'aria-label': t('widget.todo.title') } },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title', text: t('widget.todo.title') })),
      this.form,
      this.errorEl,
      this.empty,
      this.list
    );
    this.setContent(card);
    this.renderList();
  }

  onState(state) {
    const todos = state.localData?.todos ?? [];
    const sig = JSON.stringify(todos);
    if (sig !== this.signature) this.renderList();
  }

  async addTodo(event) {
    event.preventDefault();
    const text = this.input.value.trim();
    if (!text) {
      this.input.setAttribute('aria-invalid', 'true');
      this.errorEl.textContent = t('validation.local.todo_text');
      return;
    }
    const item = { id: makeId(), text: text.slice(0, 500), done: false, createdAt: Date.now() };
    try {
      await this.store.updateLocal((draft) => {
        draft.todos = [...(draft.todos ?? []), item];
      });
      this.input.value = '';
      this.errorEl.textContent = '';
    } catch {
      this.errorEl.textContent = t('common.error');
    }
  }

  async mutate(fn) {
    try {
      await this.store.updateLocal(fn);
    } catch {
      // Storage failures are announced globally; local error UI not needed here.
    }
  }

  toggle(id, done) {
    return this.mutate((draft) => {
      const todo = draft.todos.find((item) => item.id === id);
      if (todo) todo.done = done;
    });
  }

  remove(id) {
    return this.mutate((draft) => {
      draft.todos = draft.todos.filter((item) => item.id !== id);
    });
  }

  move(id, delta) {
    return this.mutate((draft) => {
      const index = draft.todos.findIndex((item) => item.id === id);
      const target = index + delta;
      if (index === -1 || target < 0 || target >= draft.todos.length) return;
      const [item] = draft.todos.splice(index, 1);
      draft.todos.splice(target, 0, item);
    });
  }

  async saveEdit(id, value) {
    const text = value.trim();
    if (!text) return;
    await this.mutate((draft) => {
      const todo = draft.todos.find((item) => item.id === id);
      if (todo) todo.text = text.slice(0, 500);
    });
    this.editingId = '';
    this.renderList();
  }

  renderList() {
    if (!this.mounted || !this.list) return;
    const todos = this.store?.getLocalData()?.todos ?? [];
    this.signature = JSON.stringify(todos);
    replaceChildren(this.list);
    this.empty.hidden = todos.length > 0;
    this.list.hidden = todos.length === 0;
    if (this.editingId && !todos.some((t2) => t2.id === this.editingId)) this.editingId = '';

    todos.forEach((todo, index) => {
      const actions = h('div', { class: 'actions' });
      let main;
      if (this.editingId === todo.id) {
        const editInput = h('input', {
          type: 'text',
          class: 'edit-input',
          value: todo.text,
          attrs: { 'aria-label': t('widget.todo.edit'), maxlength: '500' }
        });
        const save = h('button', { type: 'button', class: 'primary', text: t('common.save') });
        const cancel = h('button', { type: 'button', text: t('common.cancel') });
        save.addEventListener('click', () => this.saveEdit(todo.id, editInput.value));
        cancel.addEventListener('click', () => {
          this.editingId = '';
          this.renderList();
        });
        editInput.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            this.saveEdit(todo.id, editInput.value);
          } else if (event.key === 'Escape') {
            this.editingId = '';
            this.renderList();
          }
        });
        main = h('div', { class: 'row', style: { flex: '1', minWidth: '0' } }, editInput, save, cancel);
        queueMicrotask(() => editInput.focus());
      } else {
        const checkbox = h('input', {
          type: 'checkbox',
          checked: todo.done,
          attrs: { 'aria-label': `${todo.text} — ${todo.done ? t('widget.todo.done') : t('widget.todo.pending')}` }
        });
        checkbox.addEventListener('change', () => this.toggle(todo.id, checkbox.checked));
        main = h('label', { class: 'row' }, checkbox, h('span', { class: 'text', text: todo.text }));
        actions.append(
          h('button', {
            type: 'button',
            class: 'icon-btn',
            text: '↑',
            title: t('common.moveUp'),
            attrs: { 'aria-label': `${t('common.moveUp')}: ${todo.text}`, disabled: index === 0 ? true : undefined },
            onclick: () => this.move(todo.id, -1)
          }),
          h('button', {
            type: 'button',
            class: 'icon-btn',
            text: '↓',
            title: t('common.moveDown'),
            attrs: { 'aria-label': `${t('common.moveDown')}: ${todo.text}`, disabled: index === todos.length - 1 ? true : undefined },
            onclick: () => this.move(todo.id, 1)
          }),
          h('button', {
            type: 'button',
            class: 'icon-btn',
            text: '✎',
            title: t('widget.todo.edit'),
            attrs: { 'aria-label': `${t('widget.todo.edit')}: ${todo.text}` },
            onclick: () => {
              this.editingId = todo.id;
              this.renderList();
            }
          }),
          h('button', {
            type: 'button',
            class: 'icon-btn',
            text: '×',
            title: t('widget.todo.delete'),
            attrs: { 'aria-label': `${t('widget.todo.delete')}: ${todo.text}` },
            onclick: () => this.remove(todo.id)
          })
        );
      }
      const li = h('li', { class: `todo${todo.done ? ' done' : ''}` }, main, actions);
      this.list.append(li);
    });
  }
}

if (!customElements.get('todo-widget')) customElements.define('todo-widget', TodoWidget);
