// The private list, called Individual on the page: a to-do list kept in this browser.
// Nothing here is ever sent to the server.
import { createEditor, richText } from './rich.js';
import { createPopover, createSelect, h, onPressOutside } from './ui.js';

const STATUSES = { todo: 'To-Do', 'in-progress': 'In-Progress', 'on-hold': 'On-Hold', completed: 'Completed' };
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' }; // most urgent first
// What the menu offers in each status: where each choice leads, and what it is called.
const MOVES = {
  todo: { 'in-progress': 'Start', 'on-hold': 'On-Hold', completed: 'Completed' },
  'in-progress': { todo: 'Stop', 'on-hold': 'On-Hold', completed: 'Completed' },
  'on-hold': { 'in-progress': 'Resume', todo: 'Stop', completed: 'Completed' },
  completed: { todo: 'Retask' },
};
const NOT_SAVED = 'That couldn’t be saved in this browser.';

// Tasks used to have only a text and a completed time.
const upgrade = ({ text, ...task }) => ({
  title: text,
  description: '',
  descriptionHtml: '',
  status: task.completedAt ? 'completed' : 'todo',
  priority: 'medium',
  repeat: null,
  ...task,
});

const plural = (count, word) => (count === 1 ? word : `${word}s`);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; // as Date counts them
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // weeks start on Monday
const LAST_DAY = 31; // in shorter months it means their last day
const ordinal = (day) => `${day}${(day < 11 || day > 13) && ['', 'st', 'nd', 'rd'][day % 10] || 'th'}`;

function frequency({ every, unit, on }) {
  const days = !on ? ''
    : unit === 'month' ? ` on the ${on === LAST_DAY ? 'last day' : ordinal(on)}`
    : ` on ${on.length === 1 ? WEEKDAYS[on[0]] : on.map((day) => WEEKDAYS[day].slice(0, 3)).join(', ')}`;
  return `Every ${every === 1 ? '' : `${every} `}${plural(every, unit)}${days}`;
}

const dayOf = (time) => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
// A day the month doesn't have becomes its last day, so January 31 is followed by the end of February.
function addMonths(date, months, day) {
  const [year, month] = [date.getFullYear(), date.getMonth() + months];
  return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
}

// When a completed recurring task returns: always at the start of a day.
function returnsAt({ completedAt, returnedAt, repeat: { every, unit, on } }) {
  const done = dayOf(completedAt);
  if (!on) {
    if (unit === 'day' || unit === 'week') return addDays(done, every * (unit === 'week' ? 7 : 1));
    return addMonths(done, every * (unit === 'year' ? 12 : 1), done.getDate());
  }
  // On fixed days, the weeks or months are counted from when it last returned, so completing
  // it late doesn't move the schedule. It skips any days that have passed.
  const from = dayOf(returnedAt ?? completedAt);
  const monday = addDays(from, -WEEK.indexOf(from.getDay()));
  for (let passed = 0; ; passed += every) {
    const days = unit === 'month' ? [addMonths(from, passed, on)] : on.map((day) => addDays(monday, passed * 7 + WEEK.indexOf(day)));
    const next = days.find((day) => day > done);
    if (next) return next;
  }
}

const isWaiting = (task) => task.status === 'completed' && Boolean(task.repeat);

// Nothing runs while the page is closed, so a task that is due is returned when it is read.
const returnIfDue = (task) => (isWaiting(task) && returnsAt(task) <= Date.now()
  ? { ...task, status: 'todo', completedAt: null, returnedAt: returnsAt(task).toISOString() }
  : task);

const formatDate = (date) => date.toLocaleDateString(undefined, {
  day: 'numeric', month: 'short', ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
});

// Tasks are { id, title, description, descriptionHtml, priority, status, repeat, createdAt, completedAt, returnedAt }.
// repeat is null, or { every, unit, on }, like { every: 2, unit: 'week', on: [1, 5] } for Monday and Friday. With months,
// on is a day, like 15. Without it, the wait is counted from completing the task. returnedAt is when it last came back.
// key is where they are saved. toast(message, undo) shows a message, with an Undo button if undo is given.
export function createPrivateList({ list, dialog, createButton, key, toast }) {
  const expanded = new Set();
  let showCompleted = false;
  let nextReturn = Infinity; // when the next completed recurring task is due

  const read = () => JSON.parse(localStorage.getItem(key) ?? '[]').map(upgrade).map(returnIfDue);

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
    const moved = withStatus(task, status);
    const what = status !== 'completed' ? `Moved to ${STATUSES[status]}:`
      : task.repeat ? `Completed until ${formatDate(returnsAt(moved))}:` : 'Completed';
    toast(`${what} “${task.title}”`, () => {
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
  const [title, priority, status, recurring, every, unit, monthday, error] =
    ['title', 'priority', 'status', 'recurring', 'every', 'unit', 'monthday', 'error'].map($);
  const weekdays = WEEK.map((day) => h('input', { type: 'checkbox', value: String(day), 'aria-label': WEEKDAYS[day] }));
  $('weekdays').append(...weekdays.map((box) => h('label', {}, box, WEEKDAYS[box.value].slice(0, 3))));
  monthday.append(
    h('option', { value: '' }, 'The day it was completed'),
    ...Array.from({ length: LAST_DAY }, (_, i) => h('option', { value: String(i + 1) }, i + 1 === LAST_DAY ? 'The last day' : `The ${ordinal(i + 1)}`)));
  const description = createEditor({ label: 'Description' });
  $('description').replaceWith(description.element);
  createSelect(priority);
  createSelect(status);
  createSelect(unit);
  createSelect(monthday);

  // The fixed days that were chosen, if any.
  const chosenDays = () => {
    if (unit.value === 'month') return Number(monthday.value) || null;
    const days = unit.value === 'week' ? weekdays.filter(({ checked }) => checked).map(({ value }) => Number(value)) : [];
    return days.length ? days : null;
  };

  function showFrequency() {
    $('frequency').hidden = !recurring.checked;
    for (const option of unit.options) {
      const word = option.value[0].toUpperCase() + option.value.slice(1);
      option.text = plural(Number(every.value), word);
    }
    unit.value = unit.value; // shows the new wording
    $('week').hidden = unit.value !== 'week';
    $('month').hidden = unit.value !== 'month';
    $('hint').textContent = `Once completed, it returns to To-Do ${chosenDays() ? 'on the next chosen day' : 'after this long'}.`;
  }
  for (const field of [recurring, unit, monthday, ...weekdays]) field.addEventListener('change', showFrequency);
  every.addEventListener('input', showFrequency);

  let editing = null; // the task in the form, or null for a new one
  let openedWith = '';
  const formState = () => JSON.stringify([title.value, priority.value, status.value, description.html(), recurring.checked, every.value, unit.value, chosenDays()]);

  function openForm(task = null) {
    editing = task;
    $('dialog-title').textContent = task ? 'Edit Task' : 'Create New Task';
    $('submit').textContent = task ? 'Save changes' : 'Add task';
    error.textContent = '';
    title.value = task?.title ?? '';
    priority.value = task?.priority ?? 'medium';
    status.value = task?.status ?? 'todo';
    recurring.checked = Boolean(task?.repeat);
    every.value = task?.repeat?.every ?? 1;
    unit.value = task?.repeat?.unit ?? 'week';
    const on = task?.repeat?.on;
    for (const box of weekdays) box.checked = Array.isArray(on) && on.includes(Number(box.value));
    monthday.value = Number.isInteger(on) ? String(on) : '';
    showFrequency();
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
    const content = {
      title: title.value.trim(),
      description: description.text(),
      descriptionHtml: description.html(),
      priority: priority.value,
    };
    if (!content.title) {
      error.textContent = 'Add a task title.';
      return title.focus();
    }
    const times = Number(every.value);
    if (recurring.checked && !(Number.isInteger(times) && times >= 1 && times <= 365)) {
      error.textContent = 'Repeat every 1 to 365, as a whole number.';
      return every.focus();
    }
    content.repeat = recurring.checked ? { every: times, unit: unit.value, on: chosenDays() } : null;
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
            h('div', {}, h('b', {}, task.title),
              h('span', { className: `pill ${task.priority}`, title: `${PRIORITIES[task.priority]} priority` }, PRIORITIES[task.priority])),
            task.description && !open ? h('span', { className: 'summary' }, task.description) : null,
            task.repeat ? repeats(task) : null),
          h('div', { className: 'controls' }, h('span', { className: `pill ${task.status}` }, STATUSES[task.status]), menuToggle(task))),
        open ? details(task) : null));
  }

  // Says how often it repeats, and when a completed one comes back.
  const repeats = (task) => h('span', { className: 'repeats' },
    [frequency(task.repeat), isWaiting(task) && `returns ${formatDate(returnsAt(task))}`].filter(Boolean).join(', '));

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
    const since = (task) => task.completedAt ?? task.returnedAt ?? task.createdAt;
    const newest = (a, b) => since(b).localeCompare(since(a));
    nextReturn = Math.min(...tasks.filter(isWaiting).map(returnsAt)); // Infinity if there are none
    const urgency = ({ priority }) => Object.keys(PRIORITIES).indexOf(priority);
    const unfinished = tasks.filter(({ status }) => status !== 'completed').sort((a, b) => urgency(a) - urgency(b) || newest(a, b));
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

  // Returns recurring tasks while the page stays open, and after the computer was asleep.
  function checkReturns() {
    if (Date.now() < nextReturn) return;
    statusMenu.close();
    render();
  }
  setInterval(checkReturns, 60_000);
  document.addEventListener('visibilitychange', checkReturns);

  return { render };
}
