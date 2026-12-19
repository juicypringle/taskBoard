// The private list, called Individual on the page: a plain to-do list kept in this browser. Nothing here is ever sent to the server.
import { h } from './ui.js';

const MAX_LENGTH = 500;
const tidy = (text) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH);

// Items are { id, text, createdAt, completedAt }, with completedAt null until they are checked off.
// key is where they are saved. toast(message, undo) shows a message, with an Undo button if undo is given.
export function createPrivateList({ form, list, key, toast }) {
  const input = form.querySelector('input');
  let showCompleted = false;
  let editing = false;
  let outdated = false; // another tab changed the list during an edit

  const read = () => JSON.parse(localStorage.getItem(key) ?? '[]');

  // Starts from what is saved, not what is shown, so two tabs don't overwrite each other.
  // Returns whether it was saved, as the browser can be full or block storage.
  function update(apply) {
    try {
      localStorage.setItem(key, JSON.stringify(apply(read())));
      return true;
    } catch {
      toast('That couldn’t be saved in this browser.');
      return false;
    }
  }

  const change = (id, changes) => update((items) => items.map((item) => (item.id === id ? { ...item, ...changes } : item)));

  function check(item, done) {
    const set = (completedAt) => {
      const saved = change(item.id, { completedAt });
      render(); // also resets the checkbox if it wasn't saved
      return saved;
    };
    if (set(done ? new Date().toISOString() : null)) toast(`${done ? 'Completed' : 'Moved to To-Do:'} “${item.text}”`, () => set(item.completedAt));
  }

  function remove(item) {
    if (!update((items) => items.filter(({ id }) => id !== item.id))) return;
    render();
    toast(`Deleted “${item.text}”`, () => {
      update((items) => [...items.filter(({ id }) => id !== item.id), item]);
      render();
    });
  }

  // Only the text is swapped for a box and back. Redrawing the list when the box loses focus
  // would take away whatever was being clicked.
  function edit(item, title) {
    const box = h('textarea', { rows: 1, maxLength: MAX_LENGTH, value: item.text, 'aria-label': 'Edit task' });
    const fit = () => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; };
    let finished = false;
    const finish = (keep, refocus) => {
      if (finished) return;
      finished = true;
      editing = false;
      const text = tidy(box.value);
      const saved = keep && text && text !== item.text && change(item.id, { text });
      const next = titleButton(saved ? Object.assign(item, { text }) : item);
      box.replaceWith(next);
      if (outdated) render();
      else if (refocus) next.focus();
    };
    box.addEventListener('input', fit);
    box.addEventListener('blur', () => finish(true));
    box.addEventListener('keydown', (event) => {
      if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
      event.preventDefault();
      finish(event.key === 'Enter', true);
    });
    editing = true;
    title.replaceWith(box);
    fit();
    box.focus();
  }

  const titleButton = (item) => h('button', {
    type: 'button',
    className: 'title',
    title: 'Edit',
    'data-focus': `title-${item.id}`,
    onclick: (event) => edit(item, event.currentTarget),
  }, h('b', {}, item.text));

  const row = (item) => h('li', { className: `task checkable ${item.completedAt ? 'done' : ''}` },
    h('div', { className: 'main item' },
      h('label', { className: 'check' }, h('input', {
        type: 'checkbox',
        checked: Boolean(item.completedAt),
        'aria-label': `Completed: ${item.text}`,
        'data-focus': `check-${item.id}`,
        onchange: (event) => check(item, event.target.checked),
      })),
      titleButton(item),
      h('button', {
        type: 'button',
        className: 'icon delete',
        title: 'Delete',
        'aria-label': `Delete: ${item.text}`,
        'data-focus': `delete-${item.id}`,
        onclick: () => remove(item),
      })));

  const rows = (items) => h('ul', {}, ...items.map(row));
  const heading = (label, items) => [label, h('span', {}, `(${items.length})`)];
  const empty = (title, hint) => h('div', { className: 'empty' }, h('b', {}, title), hint);

  function render() {
    if (editing) { outdated = true; return; }
    outdated = false;
    let items;
    try {
      items = read();
    } catch {
      return list.replaceChildren(empty('Your tasks can’t be shown', 'This browser is blocking saved data for this page.'));
    }
    const focused = list.contains(document.activeElement) && document.activeElement.dataset.focus;
    const newest = (field) => (a, b) => b[field].localeCompare(a[field]);
    const todo = items.filter((item) => !item.completedAt).sort(newest('createdAt'));
    const completed = items.filter((item) => item.completedAt).sort(newest('completedAt'));

    list.replaceChildren(
      h('section', {},
        h('h2', {}, ...heading('To-Do', todo)),
        todo.length ? rows(todo) : empty('Nothing to do', 'Type above to add a task.')),
      h('section', {},
        h('h2', {}, h('button', {
          type: 'button',
          className: 'fold',
          'aria-expanded': String(showCompleted),
          'data-focus': 'fold-private',
          onclick: () => { showCompleted = !showCompleted; render(); },
        }, ...heading('Completed', completed))),
        !showCompleted ? null : completed.length ? rows(completed) : empty('Nothing completed yet', 'Tasks you check off will appear here.')));

    // What had focus may be gone, or folded away with the completed tasks.
    if (focused) {
      const target = list.querySelector(`[data-focus="${CSS.escape(focused)}"]`) ?? list.querySelector('.fold');
      target.focus({ preventScroll: true });
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = tidy(input.value);
    if (!text) return input.focus();
    // Not crypto.randomUUID(), which browsers only offer on https and localhost.
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (!update((items) => [...items, { id, text, createdAt: new Date().toISOString(), completedAt: null }])) return;
    input.value = '';
    render();
  });
  input.maxLength = MAX_LENGTH;

  // Another tab in this browser changed the list. The key is null when everything was cleared.
  addEventListener('storage', (event) => { if (event.key === key || event.key === null) render(); });

  return { render };
}
