// The private list, called Individual on the page: a to-do list kept in this browser.
// Nothing here is ever sent to the server.
import { createEditor, richText } from './rich.js';
import { createPopover, createSelect, h, onPressOutside } from './ui.js';

const STATUSES = { todo: 'To-Do', 'in-progress': 'In-Progress', 'on-hold': 'On-Hold', completed: 'Completed' };
// What the menu offers in each status: where each choice leads, and what it is called.
const MOVES = {
  todo: { 'in-progress': 'Start', 'on-hold': 'On-Hold', completed: 'Completed' },
  'in-progress': { todo: 'Stop', 'on-hold': 'On-Hold', completed: 'Completed' },
  'on-hold': { 'in-progress': 'Resume', todo: 'Stop', completed: 'Completed' },
  completed: { todo: 'Move to To-Do', 'in-progress': 'Start', 'on-hold': 'On-Hold' },
};
const NOT_SAVED = 'That couldn’t be saved in this browser.';

// Tasks used to have only a text and a completed time.
const upgrade = ({ text, ...task }) => ({
  title: text,
  description: '',
  descriptionHtml: '',
  status: task.completedAt ? 'completed' : 'todo',
  ...task,
});

// Tasks are { id, title, description, descriptionHtml, status, createdAt, completedAt }.
// key is where they are saved. toast(message, undo) shows a message, with an Undo button if undo is given.
export function createPrivateList({ list, dialog, createButton, key, toast }) {
  const expanded = new Set();
  let showCompleted = false;

  const read = () => JSON.parse(localStorage.getItem(key) ?? '[]').map(upgrade);

  // Starts from what is saved, not what is shown, so two tabs don't overwrite each other.
  // Returns whether it was saved, as the browser can be full or block storage.
  function update(apply) {
    let saved = true;
    try {
      localStorage.setItem(key, JSON.stringify(apply(read())));
    } catch {
      saved = false;
    }
    render(); // also resets a checkbox if its change wasn't saved
    return saved;
  }

  const withStatus = (task, status) => ({
    ...task,
    status,
    completedAt: status === 'completed' ? task.completedAt ?? new Date().toISOString() : null,
  });

  function move(task, status) {
    const set = (change) => update((tasks) => tasks.map((item) => (item.id === task.id ? change(item) : item)));
    if (!set((item) => withStatus(item, status))) return toast(NOT_SAVED);
    toast(`${status === 'completed' ? 'Completed' : `Moved to ${STATUSES[status]}:`} “${task.title}”`, () => {
      if (!set((item) => ({ ...item, status: task.status, completedAt: task.completedAt }))) toast(NOT_SAVED);
    });
  }

  function remove(task) {
    const without = (tasks) => tasks.filter(({ id }) => id !== task.id);
    if (!update(without)) return toast(NOT_SAVED);
    toast(`Deleted “${task.title}”`, () => {
      if (!update((tasks) => [...without(tasks), task])) toast(NOT_SAVED);
    });
  }

  /* ---------- form ---------- */

  const $ = (id) => document.getElementById(`private-${id}`);
  const form = $('form');
  const [title, status, error] = [$('title'), $('status'), $('error')];
  const description = createEditor({ label: 'Description' });
  $('description').replaceWith(description.element);
  createSelect(status);

  let editing = null; // the task in the form, or null for a new one
  let openedWith = '';
  const formState = () => JSON.stringify([title.value, status.value, description.html()]);

  function openForm(task = null) {
    editing = task;
    $('dialog-title').textContent = task ? 'Edit Task' : 'Create New Task';
    $('submit').textContent = task ? 'Save changes' : 'Add task';
    error.textContent = '';
    title.value = task?.title ?? '';
    status.value = task?.status ?? 'todo';
    description.set({ html: task?.descriptionHtml, text: task?.description });
    openedWith = formState();
    dialog.showModal();
    title.focus();
  }

  // Only Cancel throws away what was typed, not a stray click or key.
  function closeUnchanged() {
    if (formState() === openedWith) return dialog.close();
    error.textContent = 'You have unsaved changes. Save them, or choose Cancel to discard them.';
  }
  onPressOutside(dialog, closeUnchanged);
  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) return;
    event.preventDefault();
    closeUnchanged();
  });
  $('cancel').addEventListener('click', () => dialog.close());
  createButton.addEventListener('click', () => openForm());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const content = { title: title.value.trim(), description: description.text(), descriptionHtml: description.html() };
    if (!content.title) {
      error.textContent = 'Add a task title.';
      return title.focus();
    }
    const blank = {
      // Not crypto.randomUUID(), which browsers only offer on https and localhost.
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    const saved = update((tasks) => {
      // The latest copy, or the one that was opened if another tab has deleted it since.
      const current = editing ? tasks.find(({ id }) => id === editing.id) ?? editing : blank;
      const task = withStatus({ ...current, ...content }, status.value);
      return tasks.some(({ id }) => id === task.id) ? tasks.map((item) => (item.id === task.id ? task : item)) : [...tasks, task];
    });
    if (!saved) {
      error.textContent = NOT_SAVED;
      return;
    }
    dialog.close();
    // The list was redrawn, so the Edit button that had focus is a new one.
    if (editing) list.querySelector(`[data-focus="edit-${editing.id}"]`)?.focus({ preventScroll: true });
  });

  /* ---------- list ---------- */

  const menu = h('div', { className: 'popover menu', popover: 'auto', role: 'menu' });
  document.body.append(menu);
  const statusMenu = createPopover(menu);
  addEventListener('hashchange', statusMenu.close);

  const menuToggle = (task) => statusMenu.toggleButton(`private-menu-${task.id}`, {
    className: 'icon more',
    title: 'Change status',
    'aria-label': `Change status: ${task.title}`,
  }, () => menu.replaceChildren(...Object.entries(MOVES[task.status]).map(([id, label]) => h('button', {
    type: 'button',
    role: 'menuitem',
    onclick: () => { statusMenu.close(); move(task, id); },
  }, label))));

  function toggle(id) {
    if (!expanded.delete(id)) expanded.add(id);
    render();
  }

  const details = (task) => h('div', { className: 'details private-details' },
    task.description ? h('div', { className: 'boxed' }, task.descriptionHtml
      ? h('div', { className: 'rich' }, richText(task.descriptionHtml))
      : h('p', {}, task.description)) : null,
    h('div', { className: 'actions' },
      h('button', { type: 'button', 'data-focus': `edit-${task.id}`, onclick: () => openForm(task) }, 'Edit'),
      h('button', { type: 'button', 'data-focus': `delete-${task.id}`, onclick: () => remove(task) }, 'Delete')));

  function row(task) {
    const open = expanded.has(task.id);
    const completed = task.status === 'completed';
    return h('li', { className: ['task', 'checkable', open && 'open', completed && 'done'].filter(Boolean).join(' ') },
      h('div', { className: 'main' },
        h('label', { className: 'check' }, h('input', {
          type: 'checkbox',
          checked: completed,
          'aria-label': `Completed: ${task.title}`,
          'data-focus': `check-${task.id}`,
          onchange: (event) => move(task, event.target.checked ? 'completed' : 'todo'),
        })),
        h('div', { className: 'row', onclick: (event) => { if (!event.target.closest('button:not(.title)')) toggle(task.id); } },
          h('button', { type: 'button', className: 'title', 'aria-expanded': String(open), 'data-focus': `title-${task.id}` },
            h('b', {}, task.title),
            task.description && !open ? h('span', { className: 'summary' }, task.description) : null),
          h('div', { className: 'controls' }, h('span', { className: `pill ${task.status}` }, STATUSES[task.status]), menuToggle(task))),
        open ? details(task) : null));
  }

  const rows = (tasks) => h('ul', {}, ...tasks.map(row));
  const heading = (label, tasks) => [label, h('span', {}, `(${tasks.length})`)];
  const empty = (title, hint) => h('div', { className: 'empty' }, h('b', {}, title), hint);

  function render() {
    let tasks;
    try {
      tasks = read();
    } catch {
      return list.replaceChildren(empty('Your tasks can’t be shown', 'This browser is blocking saved data for this page.'));
    }
    const focused = list.contains(document.activeElement) && document.activeElement.dataset.focus;
    const newest = (a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt);
    const unfinished = tasks.filter(({ status }) => status !== 'completed').sort(newest);
    const completed = tasks.filter(({ status }) => status === 'completed').sort(newest);

    list.replaceChildren(
      h('section', {},
        h('h2', {}, ...heading('Tasks', unfinished)),
        unfinished.length ? rows(unfinished) : empty('Nothing to do', 'Choose Create Task to add one.')),
      h('section', {},
        h('h2', {}, h('button', {
          type: 'button',
          className: 'fold',
          'aria-expanded': String(showCompleted),
          'data-focus': 'fold-private',
          onclick: () => { showCompleted = !showCompleted; render(); },
        }, ...heading('Completed', completed))),
        ...(!showCompleted ? [] : [completed.length ? rows(completed) : empty('Nothing completed yet', 'Tasks you check off will appear here.')])));

    // What had focus may be gone, or folded away with the completed tasks.
    if (focused) {
      const target = list.querySelector(`[data-focus="${CSS.escape(focused)}"]`) ?? list.querySelector('.fold');
      target.focus({ preventScroll: true });
    }
  }

  // Another tab in this browser changed the list. The key is null when everything was cleared.
  addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    statusMenu.close(); // its task may have moved
    render();
  });

  return { render };
}
