// The private list, called Individual on the page: a to-do list kept in this browser.
// Nothing here is ever sent to the server.
import { latestTime, nextTime, parseCron } from './cron.js';
import { createEditor, richText } from './rich.js';
import { createPopover, createSelect, createTaskWindow, h, onPressOutside, priorityIcon } from './ui.js';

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

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; // as Date counts them
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // weeks start on Monday
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ordinal = (day) => `${day}${(day < 11 || day > 13) && ['', 'st', 'nd', 'rd'][day % 10] || 'th'}`;

// Tasks used to have only a text and a completed time.
function upgrade({ text, ...task }) {
  const upgraded = {
    title: text,
    description: '',
    descriptionHtml: '',
    status: task.completedAt ? 'completed' : 'todo',
    priority: 'medium',
    repeat: null,
    ...task,
  };
  // Recurring used to be a number of days, weeks, months or years, with or without fixed days.
  // Cron has no "every 2 weeks", so that becomes every week.
  if (upgraded.repeat && typeof upgraded.repeat === 'object') {
    const { every, unit, on } = upgraded.repeat;
    upgraded.scheduledAt = task.completedAt ?? task.returnedAt ?? task.createdAt;
    const from = new Date(upgraded.scheduledAt);
    const step = (max) => (every === 1 ? '*' : `*/${Math.min(every, max)}`);
    upgraded.repeat = {
      day: `0 0 ${step(31)} * *`,
      week: `0 0 * * ${on ?? from.getDay()}`,
      month: `0 0 ${on === 31 ? 'L' : on ?? from.getDate()} ${step(12)} *`,
      year: `0 0 ${from.getDate()} ${from.getMonth() + 1} *`,
    }[unit];
  }
  return upgraded;
}

// The choices in the form are ways of writing a schedule, and this reads them back.
// Anything they can't write is custom.
function readSchedule(repeat) {
  const [minute, hour, day, month, weekday] = repeat.split(' ');
  const plain = /^\d+$/;
  if (!plain.test(minute) || !plain.test(hour)) return { kind: 'custom' };
  const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  const isDay = day === 'L' || plain.test(day);
  if (day === '*' && month === '*') {
    if (weekday === '*') return { kind: 'day', time };
    if (/^[0-6](,[0-6])*$/.test(weekday)) return { kind: 'week', time, weekdays: weekday.split(',').map(Number) };
  }
  if (isDay && weekday === '*') {
    if (month === '*') return { kind: 'month', time, day };
    if (plain.test(month)) return { kind: 'year', time, day, month };
  }
  return { kind: 'custom' };
}

const formatTime = (date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const formatDate = (date) => date.toLocaleDateString(undefined, {
  weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
});

function describe(repeat) {
  const { kind, time, weekdays, day, month } = readSchedule(repeat);
  if (kind === 'custom') return `Custom (${repeat})`;
  const onDay = day === 'L' ? 'the last day' : `the ${ordinal(Number(day))}`;
  const days = {
    day: () => 'Every day',
    week: () => `Every ${weekdays.length === 1 ? WEEKDAYS[weekdays[0]] : weekdays.map((id) => WEEKDAYS[id].slice(0, 3)).join(', ')}`,
    month: () => `Every month on ${onDay}`,
    year: () => `Every year on ${onDay} of ${MONTHS[month - 1]}`,
  }[kind]();
  return `${days} at ${formatTime(new Date(2000, 0, 1, ...time.split(':')))}`;
}

const nextReset = (task) => nextTime(parseCron(task.repeat), new Date());

// At each scheduled time a recurring task goes back to To-Do, whatever its status. Nothing runs while
// the page is closed, so this happens when the task is read. Only times since the last one count, and
// since the schedule was set, so that a new schedule doesn't act on the past.
function resetIfDue(task) {
  if (!task.repeat) return task;
  const since = Math.max(new Date(task.scheduledAt), new Date(task.returnedAt ?? 0));
  const due = latestTime(parseCron(task.repeat), since, new Date());
  return due ? { ...task, status: 'todo', completedAt: null, returnedAt: due.toISOString() } : task;
}

// Tasks are { id, title, description, descriptionHtml, priority, status, repeat, scheduledAt, createdAt, completedAt, returnedAt }.
// repeat is null or a schedule for cron.js, like '0 9 * * 1' for Mondays at 9:00. scheduledAt is when it was set,
// and returnedAt is the last time it was due.
// taskDialog shows one task, and dialog is the form. key is where they are saved. toast(message, undo) shows a message, with an Undo button if undo is given.
export function createPrivateList({ list, taskDialog, dialog, createButton, key, toast }) {
  let showCompleted = false;
  let nextDue = Infinity; // when the next recurring task goes back to To-Do
  let timer;

  const read = () => JSON.parse(localStorage.getItem(key) ?? '[]').map(upgrade).map(resetIfDue);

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
    const what = status !== 'completed' ? `Moved to ${STATUSES[status]}:`
      : task.repeat ? `Completed until ${formatDate(nextReset(task))}:` : 'Completed';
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
  const [title, priority, status, recurring, kind, time, month, monthday, cron, error] =
    ['title', 'priority', 'status', 'recurring', 'kind', 'time', 'month', 'monthday', 'cron', 'error'].map($);
  const weekdays = WEEK.map((day) => h('input', { type: 'checkbox', value: String(day), 'aria-label': WEEKDAYS[day] }));
  $('weekdays').append(...weekdays.map((box) => h('label', {}, box, WEEKDAYS[box.value].slice(0, 3))));
  month.append(...MONTHS.map((name, i) => h('option', { value: String(i + 1) }, name)));
  monthday.append(
    ...Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, `The ${ordinal(i + 1)}`)),
    h('option', { value: 'L' }, 'The last day'));
  const description = createEditor({ label: 'Description' });
  $('description').replaceWith(description.element);
  for (const select of [priority, status, kind, month, monthday]) createSelect(select);

  // The schedule in the form as { repeat }, or { problem, field } if it isn't finished.
  function chosenSchedule() {
    if (kind.value === 'custom') {
      const repeat = cron.value.trim().toUpperCase().split(/\s+/).join(' ');
      const parsed = parseCron(repeat);
      if (!parsed) return { problem: 'Use five parts: minute, hour, day, month and weekday.', field: cron };
      return nextTime(parsed, new Date()) ? { repeat } : { problem: 'That date never happens.', field: cron };
    }
    if (!time.value) return { problem: 'Choose a time.', field: time };
    const [hour, minute] = time.value.split(':').map(Number);
    const days = weekdays.filter(({ checked }) => checked).map(({ value }) => value);
    if (kind.value === 'week' && !days.length) return { problem: 'Choose at least one weekday.', field: weekdays[0] };
    const repeat = `${minute} ${hour} ${{
      day: '* * *',
      week: `* * ${days}`,
      month: `${monthday.value} * *`,
      year: `${monthday.value} ${month.value} *`,
    }[kind.value]}`;
    return nextTime(parseCron(repeat), new Date()) ? { repeat } : { problem: 'That date never happens.', field: $('monthday-button') };
  }

  function showSchedule() {
    $('schedule').hidden = !recurring.checked;
    const is = (...kinds) => kinds.includes(kind.value);
    const shown = {
      'time-field': !is('custom'), 'cron-field': is('custom'), 'cron-hint': is('custom'), week: is('week'), date: is('month', 'year'), 'month-field': is('year'),
    };
    for (const [id, show] of Object.entries(shown)) $(id).hidden = !show;
    $('schedule-hint').textContent = chosenSchedule().problem ?? 'Returns to To-Do status whenever the configured cron fires.';
  }

  // Custom starts from what was already chosen, which also shows how it is written.
  let lastRepeat = '';
  function scheduleChanged({ target }) {
    if (kind.value !== 'custom') lastRepeat = chosenSchedule().repeat ?? lastRepeat;
    else if (target === kind) cron.value = lastRepeat;
    showSchedule();
  }
  for (const field of [recurring, kind, month, monthday, ...weekdays]) field.addEventListener('change', scheduleChanged);
  for (const field of [time, cron]) field.addEventListener('input', scheduleChanged);

  function fillSchedule(repeat) {
    const now = new Date();
    const chosen = repeat ? readSchedule(repeat) : { kind: 'week' };
    recurring.checked = Boolean(repeat);
    kind.value = chosen.kind;
    time.value = chosen.time ?? '09:00';
    for (const box of weekdays) box.checked = (chosen.weekdays ?? [now.getDay()]).includes(Number(box.value));
    monthday.value = chosen.day ?? String(now.getDate());
    month.value = chosen.month ?? String(now.getMonth() + 1);
    cron.value = repeat ?? '';
    lastRepeat = repeat ?? chosenSchedule().repeat;
    showSchedule();
  }

  let editing = null; // the task in the form, or null for a new one
  let openedWith = '';
  const formState = () => JSON.stringify([
    title.value, priority.value, status.value, description.html(),
    recurring.checked && (chosenSchedule().repeat ?? 'unfinished'),
  ]);

  function openForm(task = null) {
    editing = task;
    $('dialog-title').textContent = task ? 'Edit Task' : 'Create New Task';
    $('submit').textContent = task ? 'Save changes' : 'Add task';
    error.textContent = '';
    title.value = task?.title ?? '';
    priority.value = task?.priority ?? 'medium';
    status.value = task?.status ?? 'todo';
    fillSchedule(task?.repeat);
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
    const { repeat = null, problem, field } = recurring.checked ? chosenSchedule() : {};
    if (problem) {
      error.textContent = problem;
      return field.focus();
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
      // It may have gone back to To-Do while the form was open, which stands unless the status was changed here.
      const task = withStatus({ ...current, ...content }, status.value === editing?.status ? current.status : status.value);
      if (repeat !== (current.repeat ?? null)) Object.assign(task, { repeat, scheduledAt: new Date().toISOString() });
      return tasks.some(({ id }) => id === task.id) ? tasks.map((item) => (item.id === task.id ? task : item)) : [...tasks, task];
    });
    if (!saved) {
      error.textContent = NOT_SAVED;
      return;
    }
    dialog.close();
    // The task was redrawn, so the Edit button that had focus is a new one.
    if (editing) taskDialog.querySelector(`[data-focus="edit-${editing.id}"]`)?.focus({ preventScroll: true });
  });

  /* ---------- list ---------- */

  const menu = h('div', { className: 'popover menu', popover: 'auto', role: 'menu' });
  document.body.append(menu);
  const statusMenu = createPopover(menu);
  addEventListener('hashchange', () => { statusMenu.close(); taskWindow.close(); });

  // An open task is also in the list behind it, so each has its own key.
  const menuToggle = (task, key) => statusMenu.toggleButton(`${key}-${task.id}`, {
    className: 'icon more',
    title: 'Change status',
    'aria-label': `Change status: ${task.title}`,
  }, () => menu.replaceChildren(...Object.entries(MOVES[task.status]).map(([id, label]) => h('button', {
    type: 'button',
    role: 'menuitem',
    onclick: () => { statusMenu.close(); move(task, id); },
  }, label))));

  // Only one task is open at a time, beside the list or in a window over it. render() keeps it up to date.
  const taskWindow = createTaskWindow(taskDialog, (id) => {
    statusMenu.close();
    list.querySelector('.open')?.classList.remove('open');
    // The browser returns focus to what opened the task, unless that has been redrawn since.
    if (document.activeElement === document.body || taskDialog.contains(document.activeElement)) list.querySelector(`[data-focus="title-${id}"]`)?.focus({ preventScroll: true });
  });

  const priorityMark = ({ priority }) => priorityIcon(priority, PRIORITIES[priority]);
  const statusPill = ({ status }) => h('span', { className: 'pill status-pill', 'data-status': status }, STATUSES[status]);

  const checkbox = (task) => h('label', { className: 'check' }, h('input', {
    type: 'checkbox',
    checked: task.status === 'completed',
    'aria-label': `Completed: ${task.title}`,
    'data-focus': `check-${task.id}`,
    onchange: (event) => move(task, event.target.checked ? 'completed' : 'todo'),
  }));

  const taskHead = (task) => [
    checkbox(task),
    h('h2', { id: 'private-task-title' }, task.title),
    h('div', { className: 'controls' }, statusPill(task), menuToggle(task, 'private-task-menu')),
    h('div', { className: 'meta' }, h('span', {}, priorityMark(task), `${PRIORITIES[task.priority]} priority`)),
  ];

  const taskBody = (task) => [h('div', { className: 'details private-details' },
    task.repeat ? repeats(task) : null,
    task.description ? h('div', { className: 'boxed' }, task.descriptionHtml
      ? h('div', { className: 'rich' }, richText(task.descriptionHtml))
      : h('p', {}, task.description)) : null,
    h('div', { className: 'actions' },
      h('button', { type: 'button', 'data-focus': `edit-${task.id}`, onclick: () => openForm(task) }, 'Edit'),
      h('button', { type: 'button', 'data-focus': `delete-${task.id}`, onclick: () => remove(task) }, 'Delete')))];

  // A task in the list, on one line. Clicking anything but its buttons opens it.
  function row(task) {
    const cell = (name, content) => h('div', { className: name }, content);
    const open = (event) => { if (!event.target.closest('button:not(.title), .check')) taskWindow.open(task.id, render); };
    return h('li', {
      className: ['task', task.status === 'completed' && 'done', taskWindow.id() === task.id && 'open'].filter(Boolean).join(' '),
      onclick: open,
    },
    cell('mark', priorityMark(task)),
    cell('tick', checkbox(task)),
    h('button', { type: 'button', className: 'title', 'aria-haspopup': 'dialog', 'data-focus': `title-${task.id}` },
      h('b', { title: task.title }, task.title),
      task.repeat ? repeats(task) : null),
    cell('state', statusPill(task)),
    cell('change', menuToggle(task, 'private-menu')));
  }

  // Says when it repeats, and when that is next. A custom schedule doesn't say the time itself.
  function repeats(task) {
    const next = nextReset(task);
    const custom = readSchedule(task.repeat).kind === 'custom';
    return h('span', { className: 'repeats' }, `${describe(task.repeat)}, next ${formatDate(next)}${custom ? `, ${formatTime(next)}` : ''}`);
  }

  const rows = (tasks) => h('ul', { className: 'tasks ticks' }, ...tasks.map(row));
  const heading = (label, tasks) => [label, h('span', {}, String(tasks.length))];
  const empty = (title, hint) => h('div', { className: 'empty' }, h('b', {}, title), hint);

  function render() {
    let tasks;
    try {
      tasks = read();
    } catch {
      return list.replaceChildren(empty('Your tasks can’t be shown', 'This browser is blocking saved data for this page.'));
    }
    const place = [list, taskDialog].find((element) => element.contains(document.activeElement));
    const focused = place && document.activeElement.dataset.focus;
    const since = (task) => task.completedAt ?? task.returnedAt ?? task.createdAt;
    const newest = (a, b) => since(b).localeCompare(since(a));
    nextDue = Math.min(...tasks.filter(({ repeat }) => repeat).map(nextReset)); // Infinity if there are none
    waitForNext();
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

    if (taskWindow.id()) {
      const task = tasks.find(({ id }) => id === taskWindow.id());
      if (task) taskWindow.draw(taskHead(task), taskBody(task));
      else taskWindow.close();
    }

    // What had focus may be gone, or folded away with the completed tasks.
    if (focused) {
      const target = place.querySelector(`[data-focus="${CSS.escape(focused)}"]`) ?? (place === list ? list.querySelector('.fold') : taskWindow.body);
      target.focus({ preventScroll: true });
    }
  }

  // Another tab in this browser changed the list. The key is null when everything was cleared.
  addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    statusMenu.close(); // its task may have moved
    render();
  });

  // Resets recurring tasks on time while the page stays open. Timers stop while a computer sleeps,
  // so this looks at the clock at least once a minute, and when someone returns to the page.
  function waitForNext() {
    clearTimeout(timer);
    if (nextDue < Infinity) timer = setTimeout(checkSchedules, Math.min(Math.max(nextDue - Date.now(), 0), 60_000));
  }
  function checkSchedules() {
    if (Date.now() < nextDue) return waitForNext();
    statusMenu.close();
    render();
  }
  document.addEventListener('visibilitychange', checkSchedules);

  return { render };
}
