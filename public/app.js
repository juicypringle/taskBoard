import { createEditor, richText } from './rich.js';
import { createPrivateList } from './private.js';
import { createPopover, createReorder, createSelect, createSuggestions, createTaskWindow, h, onPressOutside, priorityIcon, restoreScroll } from './ui.js';

const $ = (id) => document.getElementById(id);
const list = $('list');
const search = $('search');
const dialog = $('dialog');
const description = createEditor({ label: 'Description' });
description.box.id = 'f-description';
description.box.setAttribute('aria-required', 'true');
$('description-editor').replaceWith(description.element);

// In the order they are listed, which each person can change. The ids match the links in the sidebar (#todo) and the status values the server stores.
const STATUSES = [
  { id: 'todo', label: 'To-Do', empty: ['Nothing to do', 'Choose Create Task to add one.'] },
  { id: 'in-progress', label: 'In-Progress', empty: ['Nothing in progress', 'Tasks appear here once they are started.'] },
  { id: 'needs-approval', label: 'Needs Approval', empty: ['Nothing waiting for approval', 'Tasks that still need approval will appear here.'] },
  { id: 'on-hold', label: 'On-Hold', empty: ['Nothing on hold', 'Tasks that are paused will appear here.'] },
  { id: 'completed', label: 'Completed', empty: ['Nothing completed yet', 'Tasks you check off will appear here.'] },
];

// What each button says, and what the message says afterwards.
const ACTIONS = {
  claim: ['Claim', 'You claimed'],
  'take-over': ['Take Ownership', 'You took ownership of'],
  assign: ['Assign', 'Assigned'],
  unclaim: ['Unclaim', 'Unclaimed'],
  start: ['Start', 'Moved to In-Progress:'],
  hold: ['Put On Hold', 'Put on hold:'],
  resume: ['Resume', 'Resumed'],
  return: ['Move to To-Do', 'Moved to To-Do:'],
  approve: ['Mark Approved', 'Marked approved:'],
  'remove-approval': ['Remove Approval', 'Approval removed from'],
  complete: ['Complete', 'Completed'],
  reopen: ['Reopen', 'Reopened'],
};

const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' }; // most urgent first
const priorityOf = (task) => task.priority ?? 'medium'; // older tasks have none saved
const priorityRank = (task) => Object.keys(PRIORITIES).indexOf(priorityOf(task));

let tasks = null; // null until the first load succeeds
let loadCount = 0;
let users = []; // the names of everyone who can be given a task
let jiraUrl = ''; // where Jira is, if the server knows, so a ticket can be added by its ID
let editing = null; // the task being edited, or null when adding
let confirmingDelete = null; // the open task, once its Delete has been clicked
const replying = new Set(); // comments with a reply box open
const addingResource = new Set(); // tasks with the add-resource box open
const composers = new Map(); // reused between renders, so nobody loses what they are typing
const busy = new Set(); // tasks with an action on its way, so a double click counts once

/* ---------- helpers ---------- */

// Storage can be blocked by the browser; the app works without it.
const remembered = {
  get(key) { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* not remembered */ } },
};

async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { 'X-User': encodeURIComponent(me), ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
  return data;
}

// /as/maya makes this tab act as Maya. It is never remembered, so each tab can be someone else.
const testUser = decode(location.pathname.match(/^\/as\/([^/]+)$/)?.[1] ?? '').trim().split(/\s+/)[0]
  .replace(/^./u, (letter) => letter.toUpperCase());
if (testUser) {
  $('test-user').hidden = false;
  $('test-user').querySelector('b').textContent = testUser;
  document.title = `${testUser} - ${document.title}`;
}

let me = testUser || remembered.get('firstName');
function setMe(name) {
  if (testUser) return;
  const switched = Boolean(me) && !isMe(name.trim().split(/\s+/)[0]);
  me = name.trim().split(/\s+/)[0];
  remembered.set('firstName', me);
  join();
  loadPreferences(switched);
  load(); // being an admin depends on the name
  render();
}
// Adds them to the list of people who can be given a task, if they aren't in it.
const join = () => me && api('POST', '/api/users').catch(() => { /* the next visit will do */ });
let admin = false;
const canManage = (task) => admin || isMe(task.createdBy);
const canEdit = (task) => canManage(task) || isMe(task.claimedBy);
const needsApprovalNow = (task) => task.needsApproval && !task.approval;
const canUnclaim = (task) => Boolean(task.claimedBy) && task.status !== 'completed' && (admin || isMe(task.claimedBy));
const isMe = (name) => Boolean(me) && name?.toLowerCase() === me.toLowerCase();

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

// The day and time are put together here, as Safari would write a longer "Dec 18 at 8:55 PM".
const formatTime = (iso, year) => {
  const time = new Date(iso);
  return `${time.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year })}, ${time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
};

/* ---------- links ---------- */

function decode(value) {
  try { return decodeURIComponent(value.replaceAll('+', ' ')); } catch { return value; }
}

// The ID of the ticket a link goes to, or '' if it isn't a link to a Jira ticket.
function ticketId(href) {
  const { hostname, pathname, searchParams } = new URL(href);
  const selected = searchParams.get('selectedIssue');
  if (!selected && !/jira/i.test(hostname) && !/\/(browse|issues)\/[^/]+\/?$/.test(pathname)) return '';
  return (selected ?? pathname).match(/(?:^|\/)([a-z][a-z0-9_]*-\d+)\/?$/i)?.[1].toUpperCase() ?? '';
}
const ticketOf = (task) => task.resources.find(ticketId); // the first one, for the list and Group By

// Wiki links usually end in the page title: /pages/12345/Release+checklist. For others, the site's
// name says more than an ID would.
function resourceTitle(href) {
  const last = new URL(href).pathname.split('/').filter(Boolean).at(-1) ?? '';
  return ticketId(href)
    || (!last || /^\d+$/.test(last) || /\.action$/.test(last) ? new URL(href).hostname.replace(/^www\./, '') : decode(last));
}

const pill = (kind, label, href, id) =>
  h('a', { className: `pill ${kind}`, href, target: '_blank', rel: 'noopener noreferrer', title: href, 'data-focus': `${kind}-${id}` }, label);

// A resource, with a × to remove it for those who can.
const resourcePill = (href, key, remove, props = {}) => {
  const link = pill('resources', resourceTitle(href), href, key);
  return !remove ? link : h('span', { className: 'resource' }, link, h('button', {
    type: 'button',
    className: 'remove',
    title: 'Remove resource',
    'aria-label': `Remove resource: ${resourceTitle(href)}`,
    'data-focus': `remove-${key}`,
    onclick: remove,
    ...props,
  }));
};

/* ---------- list ---------- */

function matches(task, words) {
  const haystack = [
    task.name, task.description, task.project, task.createdBy, task.claimedBy,
    `${priorityOf(task)} priority`,
    task.approval?.source,
    ...(task.needsApproval ? [task.approval ? 'approved' : 'needs approval'] : []),
    ...(task.comments ?? []).map(({ text }) => text),
    ...task.resources.flatMap((href) => [href, resourceTitle(href)]),
  ].join('\n').toLowerCase();
  return words.every((word) => haystack.includes(word));
}

// One part of an open task. Parts that speak for themselves have no title.
const section = (title, ...content) => h('div', { className: 'section' }, title ? h('h4', {}, title) : null, h('div', {}, ...content));

// When something happened and who did it, if that is known.
function stamp(what, { at, by }) {
  const time = new Date(at);
  const year = time.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return h('span', { title: time.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }) }, `${what} `,
    h('b', {}, formatTime(at, year)),
    ...(by ? [' by ', h('b', {}, by)] : []));
}

// Left out if it would only repeat when the task was created. Times are shown to the minute.
function updatedStamp(task) {
  const last = lastUpdate(task);
  const minute = (at) => Math.floor(new Date(at) / 60_000);
  const same = minute(last.at) === minute(task.createdAt) && (!last.by || last.by.toLowerCase() === task.createdBy.toLowerCase());
  return same ? null : stamp('Updated', last);
}

function taskDetails(task) {
  const adding = addingResource.has(task.id);
  return h('div', { className: 'details' },
    task.description ? section('Description', h('div', { className: 'boxed' }, task.descriptionHtml
      ? h('div', { className: 'rich' }, richText(task.descriptionHtml))
      : h('p', {}, task.description))) : null,
    h('p', { className: 'stamps' }, stamp('Created', { at: task.createdAt, by: task.createdBy }), updatedStamp(task)),
    section('Resources', h('div', { className: 'pills' },
      ...task.resources.map((href, i) =>
        resourcePill(href, `${task.id}-${i}`, canEdit(task) && (() => removeResource(task, href)), { 'data-resource': task.id })),
      adding ? null : h('button', {
        type: 'button',
        className: 'pill add',
        title: 'Add a resource',
        'aria-label': 'Add a resource',
        'data-focus': `add-resource-${task.id}`,
        'data-resource': task.id,
        onclick: () => toggleResourceForm(task.id),
      })),
    adding ? resourceForm(task) : null));
}

async function removeResource(task, url) {
  const path = `/api/tasks/${task.id}/resources`;
  try {
    await api('DELETE', path, { url });
    toast(`Removed “${resourceTitle(url)}”`, async () => {
      try { await api('POST', path, { url }); await load(); } catch (error) { toast(error.message); }
    });
  } catch (error) {
    toast(error.message);
  }
  await load();
}

function toggleResourceForm(id) {
  const opening = !addingResource.delete(id);
  if (opening) addingResource.add(id);
  render();
  if (opening) composers.get(`resource-${id}`).querySelector('input').focus();
  else taskWindow.body.querySelector(`[data-focus="add-resource-${id}"]`)?.focus();
}

// Leaving the add-resource box closes it. Anything typed is still there if it is opened again.
function closeResourceForms(target) {
  if (!addingResource.size || target.closest?.('dialog:not(#task-dialog), #toast')) return;
  const keep = target.closest?.('[data-resource]')?.dataset.resource;
  const before = addingResource.size;
  for (const id of addingResource) if (id !== keep) addingResource.delete(id);
  if (addingResource.size !== before) render();
}
addEventListener('click', (event) => closeResourceForms(event.target));
addEventListener('keyup', (event) => event.key === 'Tab' && closeResourceForms(document.activeElement));

const resourceHint = () => (jiraUrl ? 'https://… or ABC-123' : 'https://…');

// Stays open after each link, so several can be added in a row.
function resourceForm(task) {
  const key = `resource-${task.id}`;
  if (composers.has(key)) return composers.get(key);

  const box = h('input', {
    inputMode: 'url',
    autocomplete: 'off',
    placeholder: resourceHint(),
    'aria-label': `Resource link for ${task.name}`,
    'data-focus': key,
    onkeydown: (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); // closes only this box, not the whole task
      toggleResourceForm(task.id);
    },
  });
  const submit = h('button', { type: 'submit' }, 'Add');
  const form = h('form', {
    className: 'resource-form',
    'data-resource': task.id,
    noValidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      if (!box.value.trim()) return box.focus();
      if (!me && !(await askName('Who’s adding this?'))) return;
      submit.disabled = true;
      try {
        await api('POST', `/api/tasks/${task.id}/resources`, { url: box.value });
        box.value = '';
        await load();
      } catch (error) {
        toast(error.message); // the link stays in the box
      } finally {
        submit.disabled = false;
        if (box.isConnected) box.focus();
      }
    },
  }, box, submit, h('button', { type: 'button', onclick: () => toggleResourceForm(task.id) }, 'Done'));
  composers.set(key, form);
  return form;
}

/* ---------- timeline ---------- */

// What each step of the progress bar is called.
const STEPS = {
  created: 'Created',
  claimed: 'Claimed',
  approved: 'Approved',
  started: 'In-Progress',
  held: 'On Hold',
  completed: 'Completed',
};

// The steps that still stand. Going backwards removes the steps it undid, so a task that is
// claimed and then unclaimed is back to just being created.
function currentSteps(task) {
  let early = []; // claims and approval, in the order they happened
  let started = null;
  let held = null;
  let completed = null;
  for (const event of task.history ?? []) {
    switch (event.type) {
      // Only whoever has it now, in the same place, however many times it changed hands.
      case 'claimed': {
        const last = early.findIndex(({ type }) => type === 'claimed');
        if (last < 0) early.push(event);
        else early[last] = event;
        break;
      }
      case 'unclaimed': early = early.filter(({ type }) => type !== 'claimed'); started = held = completed = null; break;
      case 'approved': early.push(event); break;
      case 'unapproved': early = early.filter(({ type }) => type !== 'approved'); break;
      case 'started': started = event; held = completed = null; break;
      case 'held': held = event; break;
      case 'resumed': held = null; break;
      case 'completed': completed = event; break;
      case 'reopened': completed = null; break;
      case 'returned': started = held = completed = null; break;
    }
  }
  if (!task.approval) early = early.filter(({ type }) => type !== 'approved');
  // Claiming used to start the work too, so older tasks have no separate start.
  if (['todo', 'needs-approval'].includes(task.status)) started = held = completed = null;
  else if (!started) {
    const claim = early.findLast(({ type }) => type === 'claimed');
    started = { type: 'started', by: claim?.by ?? task.claimedBy, at: claim?.at };
  }
  return [{ type: 'created', by: task.createdBy, at: task.createdAt }, ...early, started, held, completed].filter(Boolean);
}

// What the task is waiting for next, and the action that does it. Work in progress can go several ways,
// so it has no single action. A completed task isn't waiting for anything.
function nextStep(task) {
  if (task.status === 'completed') return null;
  if (needsApprovalNow(task)) {
    return task.claimedBy
      ? { waiting: 'Pending Approval', action: 'approve' }
      : { waiting: 'Needs Claimed and Approval', action: 'claim' };
  }
  if (task.status === 'todo' && !task.claimedBy) return { waiting: 'Needs Claimed', action: 'start' };
  return {
    todo: { waiting: 'Pending Start', action: 'start' },
    'in-progress': { waiting: 'Pending Completion', action: null },
    'on-hold': { waiting: 'Pending Resume', action: 'resume' },
  }[task.status];
}

// Details shown when pointing at something, or moving to it with the keyboard.
const tip = $('tip');
const tips = new WeakMap(); // element -> its lines, the first in bold
let tipFor = null;

function showTip(target) {
  const element = target?.closest?.('[data-tip]') ?? null;
  if (element === tipFor) return;
  tipFor = element;
  tip.hidden = !element;
  if (!element) return;
  const [title, ...lines] = tips.get(element);
  tip.replaceChildren(h('b', {}, title), ...lines.map((line) => h('span', {}, line)));
  const at = element.getBoundingClientRect();
  const left = at.left + at.width / 2 - tip.offsetWidth / 2;
  tip.style.left = `${Math.min(Math.max(8, left), innerWidth - tip.offsetWidth - 8)}px`;
  const above = at.top - tip.offsetHeight - 6;
  tip.style.top = `${above >= 8 ? above : at.bottom + 6}px`;
}
addEventListener('mouseover', (event) => showTip(event.target));
addEventListener('focusin', (event) => showTip(event.target));
addEventListener('focusout', () => showTip(null));
addEventListener('scroll', () => showTip(null), { passive: true, capture: true }); // the open task scrolls on its own
addEventListener('keydown', (event) => event.key === 'Escape' && showTip(null));

// The steps so far, the last one being where the task is now, then the next one, which is also where the
// status is changed. Always on one line: steps shrink to fit, so their names and details are in the tooltip.
function timeline(task) {
  const when = (at) => (at ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Time not recorded');
  const done = currentSteps(task);
  const next = nextStep(task);
  const withTip = (element, lines) => {
    element.dataset.tip = '';
    tips.set(element, lines);
    return element;
  };
  // The last step keeps its key whatever it does, so the keyboard stays on it as the task moves along.
  const key = `next-${task.id}`;
  const menuButton = (name, props, ...content) => {
    const button = statusMenu.toggleButton(name, props, () => fillMenu(task));
    button.append(...content);
    return button;
  };
  const steps = done.map(({ type, by, at, assignedBy }, i) => {
    const lines = [STEPS[type], by ? `By ${by}` : null, assignedBy ? `Assigned by ${assignedBy}` : null, when(at)].filter(Boolean);
    const current = i === done.length - 1;
    const name = h('b', {}, STEPS[type]);
    // With nothing to come next, the menu is on the step the task is at.
    if (current && !next) return withTip(h('li', { 'aria-current': 'step' }, menuButton(key, { 'aria-label': `${lines.join(', ')}. Change status` }, name)), lines);
    return withTip(h('li', {
      ...(current && { 'aria-current': 'step' }),
      'aria-label': lines.join(', '),
      tabIndex: 0,
      'data-focus': `step-${i}-${task.id}`,
    }, name), lines);
  });

  // Opens a menu with the next step first, and then the other changes.
  if (next) {
    const text = next.action ? actionLabel(task, next.action) : 'Next Step';
    steps.push(withTip(h('li', { className: 'ahead' },
      menuButton(key, { 'aria-label': `${text}, ${next.waiting}. Change status` }, h('b', {}, text))), [next.waiting, 'Click to change the status']));
  }
  return h('ol', { className: 'timeline', 'data-status': task.status, 'aria-label': 'Progress' }, ...steps);
}

/* ---------- open task ---------- */

// Only one task is open at a time, beside the list or in a window over it. render() keeps it up to date.
const taskWindow = createTaskWindow($('task-dialog'), (id) => {
  statusMenu.close();
  assignMenu.close();
  confirmingDelete = null;
  reactionPicker.close();
  showTip(null);
  addingResource.clear();
  confirmingComment = null;
  list.querySelector('.open')?.classList.remove('open');
  // The browser returns focus to what opened the task, unless that has been redrawn since.
  if (document.activeElement === document.body || $('task-dialog').contains(document.activeElement)) list.querySelector(`[data-focus="title-${id}"]`)?.focus({ preventScroll: true });
});
const openTask = (id) => taskWindow.open(id, render);

const taskHead = (task) => [
  checkbox(task),
  h('h2', { id: 'task-title' }, task.name),
  canEdit(task) ? h('div', { className: 'controls' }, ...manageButtons(task)) : null, // whoever can delete it can also edit it
  h('div', { className: 'meta' },
    h('span', {}, ...priorityLabel(task)),
    h('span', { className: 'status', 'data-status': task.status }, statusLabel(task)),
    person(task, 'assign')),
];

const taskBody = (task) => [
  taskDetails(task),
  section(null, h('div', { className: 'pills', role: 'group', 'aria-label': 'Labels' }, ...taskLabels(task))),
  section(null, timeline(task)),
  section(null, discussion(task)),
];

// Opens the list of people a task can be given to, for admins. Each place it is in needs a key of its own.
const assignButton = (task, key) => assignMenu.toggleButton(`${key}-${task.id}`, {
  className: 'assign',
  title: task.claimedBy ? 'Reassign' : 'Assign to someone',
  'aria-label': `${task.claimedBy ? `Claimed by ${task.claimedBy}. Reassign` : 'Assign'}: ${task.name}`,
  'aria-haspopup': 'listbox',
}, () => fillAssignees(task));

// Who has a task. For admins the name is a button to give it to someone else, and Claim has an arrow beside it.
function ownerOrAssign(task, key) {
  if (!admin || task.status === 'completed') return owner(task);
  const button = assignButton(task, key);
  if (claimable(task)) return h('span', { className: 'split' }, owner(task), button);
  button.append(h('span', { className: `owner ${isMe(task.claimedBy) ? 'mine' : ''}` }, task.claimedBy || 'Unclaimed'));
  return button;
}

// The same with a person icon, in the list and in the open task.
const person = (task, key) => h('span', { className: `person ${isMe(task.claimedBy) ? 'me' : ''}` }, ownerOrAssign(task, key));
const personInList = (task) => (claimable(task) ? ownerOrAssign : person)(task, 'assign-in-list'); // Claim needs no icon there

const assignees = $('assignees');
const assignMenu = createPopover(assignees);

// Everyone in the list, and whoever has the task even if they aren't in it.
function people(task) {
  const names = new Map([...users, task?.claimedBy].filter(Boolean).map((name) => [name.toLowerCase(), name]));
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
const hasTask = (task, name) => (task?.claimedBy ?? '').toLowerCase() === name.toLowerCase();

function fillAssignees(task) {
  assignees.replaceChildren(...people(task).map((name) => h('button', {
    type: 'button',
    role: 'option',
    'aria-selected': String(hasTask(task, name)),
    onclick: () => {
      assignMenu.close();
      if (!hasTask(task, name)) act(task, 'assign', undefined, name);
    },
  }, name)));
}

const label = (kind, text) => h('span', { className: `pill ${kind}` }, text);

/* ---------- status menu ---------- */

// Everything that can be done to a task, starting with its next step.
function taskActions(task) {
  const claim = !task.claimedBy ? ['claim'] : [...(isMe(task.claimedBy) ? [] : ['take-over']), ...(canUnclaim(task) ? ['unclaim'] : [])];
  const approval = !task.needsApproval ? [] : [task.approval ? 'remove-approval' : 'approve'];
  const actions = {
    todo: [...claim, ...approval],
    'in-progress': ['complete', 'hold', 'return', ...claim, ...approval],
    'needs-approval': [...approval, ...claim],
    'on-hold': ['return', ...claim, ...approval],
    completed: ['reopen', 'return', ...approval],
  }[task.status];
  const next = nextStep(task)?.action;
  return [...(next ? [next] : []), ...actions.filter((action) => action !== next)];
}

const menu = $('menu');
const statusMenu = createPopover(menu);

// Says whose claim is being removed, as an admin can also clear someone else's.
const actionLabel = (task, action) =>
  (action === 'unclaim' && !isMe(task.claimedBy) ? `Remove ${task.claimedBy}’s Claim` : ACTIONS[action][0]);

// The ways forward. A line separates them from what undoes a step or changes who has the task.
const FORWARD = ['claim', 'start', 'complete', 'hold', 'resume', 'reopen', 'approve'];

function fillMenu(task) {
  const actions = taskActions(task);
  menu.replaceChildren(...actions.map((action, i) => h('button', {
    type: 'button',
    role: 'menuitem',
    className: !FORWARD.includes(action) && FORWARD.includes(actions[i - 1]) ? 'apart' : '',
    onclick: () => { statusMenu.close(); act(task, action); },
  }, actionLabel(task, action))));
}

/* ---------- edit and delete ---------- */

// Deleting can't be undone, so its button asks once more before doing it.
function manageButtons(task) {
  const confirming = confirmingDelete === task.id;
  return [
    h('button', {
      type: 'button',
      className: 'icon edit',
      title: 'Edit',
      'aria-label': `Edit: ${task.name}`,
      'data-focus': `edit-${task.id}`,
      onclick: () => openForm(task),
    }),
    canManage(task) ? h('button', {
      type: 'button',
      className: 'icon delete',
      title: confirming ? '' : 'Delete',
      'aria-label': `${confirming ? 'Confirm deleting' : 'Delete'}: ${task.name}`,
      'data-focus': `delete-${task.id}`,
      onclick: (event) => {
        if (event.detail > 1) return; // a double click isn't a second answer
        if (confirming) return remove(task);
        confirmingDelete = task.id;
        render();
      },
    }, confirming ? 'Delete for everyone?' : '') : null,
  ];
}

// Doing anything else takes the question back.
function forgetDelete(target) {
  if (!confirmingDelete || target.closest?.('.delete')) return;
  confirmingDelete = null;
  render();
}
addEventListener('click', (event) => forgetDelete(event.target));
addEventListener('keyup', (event) => event.key === 'Tab' && forgetDelete(document.activeElement));

/* ---------- comments ---------- */

// Opens the task at its comments, or goes to the box for adding one if it is already open.
function showComments(task) {
  const opened = taskWindow.id() === task.id;
  if (!opened) openTask(task.id);
  const comments = taskWindow.body.querySelector('.comments');
  if (!opened) return taskWindow.scrollTo(comments);
  comments.lastChild.querySelector('.editor-box').focus({ preventScroll: true });
  taskWindow.scrollTo(comments.lastChild, scrolling());
}

function commentToggle(task) {
  const count = (task.comments ?? []).filter((comment) => !comment.deletedAt).length;
  return h('button', {
    type: 'button',
    className: 'icon comment-toggle',
    title: 'Comments',
    'aria-label': `Comments (${count}): ${task.name}`,
    'data-focus': `comments-${task.id}`,
    onclick: () => showComments(task),
  }, String(count));
}

const EMOJIS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🙏', '🚀', '🤔', '👎'];
const MAX_DEPTH = 4; // replies nested deeper than this line up with the ones above them
const editingComments = new Set();
let confirmingComment = null;
const reactionPicker = createPopover($('reactions'));

// Sends a change to a comment, then shows the result. Returns whether it worked.
async function sendComment(method, path, body) {
  if (!me && !(await askName('Who’s commenting?'))) return false;
  try {
    await api(method, `/api/tasks/${path}`, body);
    await load();
    render();
    return true;
  } catch (error) {
    await load();
    toast(error.message);
    return false;
  }
}

// A box for writing a comment, a reply or an edit. Kept until it is sent or cancelled.
function writer({ key, label, button, value = {}, send }) {
  if (composers.has(key)) return composers.get(key);
  const editor = createEditor({ label, placeholder: label });
  editor.set(value);
  editor.box.dataset.focus = `write-${key}`;
  editor.linkInput.dataset.focus = `link-${key}`;
  editor.box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  const submit = h('button', { type: 'submit', className: 'primary' }, button);
  let sending = false;
  const update = () => { submit.disabled = sending || editor.isEmpty(); };
  editor.box.addEventListener('input', update);
  update();
  editor.element.append(h('div', { className: 'send' }, submit));
  const form = h('form', {
    className: 'composer',
    onsubmit: async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const text = editor.text();
      if (!text) return editor.box.focus();
      sending = true;
      update();
      await send({ text, html: editor.html() }, () => composers.delete(key)); // if it fails, the text stays in the box
      sending = false;
      update();
    },
  }, editor.element);
  composers.set(key, form);
  return form;
}

const focusWriter = (key) => composers.get(key)?.querySelector('.editor-box').focus();

const commentWriter = (task, parent = null) => writer({
  key: parent?.id ?? task.id,
  label: parent ? `Reply to ${parent.by}` : 'Add a comment',
  button: parent ? 'Reply' : 'Comment',
  async send(content, done) {
    if (!(await sendComment('POST', `${task.id}/comments`, { ...content, parentId: parent?.id }))) return;
    done();
    if (parent) replying.delete(parent.id);
    render();
    if (!parent) focusWriter(task.id);
  },
});

const commentEditor = (task, comment) => writer({
  key: `edit-${comment.id}`,
  label: 'Edit comment',
  button: 'Save',
  value: comment,
  async send(content, done) {
    if (!(await sendComment('PATCH', `${task.id}/comments/${comment.id}`, content))) return;
    done();
    editingComments.delete(comment.id);
    render();
  },
});

const react = (task, comment, emoji) => sendComment('POST', `${task.id}/comments/${comment.id}/reactions`, { emoji });

function commentActions(task, comment) {
  const textButton = (action, label, name, onclick, className = 'text') =>
    h('button', { type: 'button', className, 'aria-label': name, 'data-focus': `${action}-${comment.id}`, onclick }, label);
  const replyOpen = replying.has(comment.id);
  const editOpen = editingComments.has(comment.id);
  const confirming = confirmingComment === comment.id;
  const mine = admin || isMe(comment.by);

  return h('div', { className: 'comment-actions' },
    ...Object.entries(comment.reactions ?? {}).map(([emoji, people]) => h('button', {
      type: 'button',
      className: 'reaction',
      title: people.join(', '),
      'aria-label': `${emoji} ${people.length}: ${people.join(', ')}`,
      'aria-pressed': String(people.some(isMe)),
      'data-focus': `react-${emoji}-${comment.id}`,
      onclick: () => react(task, comment, emoji),
    }, emoji, h('span', {}, String(people.length)))),
    reactionPicker.toggleButton(`react-${comment.id}`, {
      className: 'reaction add-reaction',
      title: 'Add a reaction',
      'aria-label': `React to ${comment.by}’s comment`,
    }, () => $('reactions').replaceChildren(...EMOJIS.map((emoji) => h('button', {
      type: 'button',
      role: 'menuitem',
      onclick: () => { reactionPicker.close(); react(task, comment, emoji); },
    }, emoji)))),
    textButton('reply', replyOpen ? 'Cancel reply' : 'Reply', replyOpen ? 'Cancel reply' : `Reply to ${comment.by}`, () => {
      if (!replying.delete(comment.id)) replying.add(comment.id);
      render();
      if (!replyOpen) focusWriter(comment.id);
    }),
    mine ? textButton('edit-comment', editOpen ? 'Cancel edit' : 'Edit', editOpen ? 'Cancel edit' : `Edit ${comment.by}’s comment`, () => {
      composers.delete(`edit-${comment.id}`); // always starts from the saved text
      if (!editingComments.delete(comment.id)) editingComments.add(comment.id);
      render();
      if (!editOpen) focusWriter(`edit-${comment.id}`);
    }) : null,
    mine ? textButton('delete-comment', confirming ? 'Delete comment?' : 'Delete', `${confirming ? 'Confirm deleting' : 'Delete'} ${comment.by}’s comment`, () => {
      confirmingComment = confirming ? null : comment.id;
      if (confirming) sendComment('DELETE', `${task.id}/comments/${comment.id}`);
      else render();
    }, confirming ? 'text sure' : 'text') : null);
}

// replyTo names the comment being answered where the lines alone can't show it.
function commentBody(task, comment, replyTo = null) {
  if (comment.deletedAt) return h('div', { className: 'comment deleted' }, 'Comment deleted');
  const edited = comment.editedAt && `edited${comment.editedBy.toLowerCase() === comment.by.toLowerCase() ? '' : ` by ${comment.editedBy}`}`;
  return h('div', { className: 'comment' },
    h('div', { className: 'comment-head' },
      h('b', {}, comment.by),
      replyTo ? h('span', {}, `to ${replyTo.by}`) : null,
      h('time', { dateTime: comment.createdAt }, formatTime(comment.createdAt)),
      edited ? h('span', { title: new Date(comment.editedAt).toLocaleString() }, edited) : null),
    editingComments.has(comment.id) ? commentEditor(task, comment) : comment.html ? h('div', { className: 'rich' }, richText(comment.html)) : h('p', {}, comment.text),
    commentActions(task, comment));
}

// The replies to a comment, joined to it by lines, and the replies to those.
function replies(task, parent, depth = 1) {
  const to = (id) => task.comments.filter((comment) => comment.parentId === id);
  const everyReply = (comment) => [comment, ...to(comment.id).flatMap(everyReply)];
  const deepest = depth === MAX_DEPTH;
  const rows = (deepest ? to(parent.id).flatMap(everyReply) : to(parent.id)).flatMap((comment) => {
    const replyTo = deepest && comment.parentId !== parent.id ? task.comments.find(({ id }) => id === comment.parentId) : null;
    return [
      h('li', {}, commentBody(task, comment, replyTo), deepest ? null : replies(task, comment, depth + 1)),
      ...(deepest && replying.has(comment.id) ? [h('li', {}, commentWriter(task, comment))] : []),
    ];
  });
  if (replying.has(parent.id)) rows.push(h('li', {}, commentWriter(task, parent)));
  return rows.length ? h('ul', { className: 'branches' }, ...rows) : null;
}

// Each conversation is its own box.
const discussion = (task) => h('div', { className: 'comments', role: 'group', 'aria-label': 'Comments' },
  ...(task.comments ?? []).filter((comment) => !comment.parentId).map((root) =>
    h('div', { className: 'thread boxed' }, commentBody(task, root), replies(task, root))),
  commentWriter(task));

/* ---------- tasks ---------- */

// Links to where the approval was given, if that was recorded.
function approvalPill(task) {
  if (!task.approval) return label('waiting', 'Needs Approval');
  return task.approval.source
    ? pill('approved', 'Approved', task.approval.source, task.id)
    : label('approved', 'Approved');
}

const priorityMark = (task) => priorityIcon(priorityOf(task), PRIORITIES[priorityOf(task)]);
const priorityLabel = (task) => [priorityMark(task), `${PRIORITIES[priorityOf(task)]} priority`];

const taskLabels = (task) => [
  task.needsApproval ? approvalPill(task) : null,
  label('project', task.project),
];

// Only work that has been claimed and is under way can be checked off.
const checkable = (task) => ['in-progress', 'completed'].includes(task.status);

const checkbox = (task) => (!checkable(task) ? null : h('label', { className: 'check' },
  h('input', {
    type: 'checkbox',
    checked: task.status === 'completed',
    'aria-label': `Completed: ${task.name}`,
    'data-focus': `check-${task.id}`,
    onchange: (event) => act(task, event.target.checked ? 'complete' : 'reopen'),
  })));

const claimable = (task) => ['todo', 'needs-approval'].includes(task.status) && !task.claimedBy;
const owner = (task) => (claimable(task)
  ? h('button', {
    type: 'button',
    className: 'owner claim',
    'aria-label': `Claim: ${task.name}`,
    'data-focus': `claim-${task.id}`,
    onclick: () => act(task, 'claim'),
  }, 'Claim')
  : h('span', {
    className: `owner ${isMe(task.claimedBy) ? 'mine' : ''}`,
    title: task.claimedBy ? `Claimed by ${task.claimedBy}` : 'Nobody claimed this',
  }, task.claimedBy || 'Unclaimed'));

const cell = (name, ...content) => h('div', { className: name }, ...content);
const statusLabel = (task) => STATUSES.find(({ id }) => id === task.status).label;
const hasComments = (task) => (task.comments ?? []).some((comment) => !comment.deletedAt);
const projectLabel = (task) => h('span', { className: 'pill project', title: task.project }, task.project);
function ticketLabel(task) {
  const href = ticketOf(task);
  return href ? pill('ticket', ticketId(href), href, task.id) : null;
}
const approvalLabel = (task) => (task.needsApproval && task.approval ? label('approved', 'Approved')
  : needsApprovalNow(task) ? label('waiting', 'Needs Approval') : null);

// A task in any of the views. Clicking anything but its links and buttons opens it.
const taskElement = (kind, task, ...content) => h('li', {
  className: [kind, task.status === 'completed' && 'done', arrived === task.id && 'arrived', taskWindow.id() === task.id && 'open'].filter(Boolean).join(' '),
  'data-task': task.id,
  onclick: (event) => { if (!event.target.closest('a, button:not(.title), .check')) openTask(task.id); },
}, ...content);
const titleButton = (task, ...content) =>
  h('button', { type: 'button', className: 'title', 'aria-haspopup': 'dialog', 'data-focus': `title-${task.id}` }, ...content);

// A task in the list, on one line. In a list of several statuses, a dot shows which one each task has.
const taskItem = (task, mixed) => taskElement('task', task,
  cell('mark', priorityMark(task)),
  cell('tick', checkbox(task)),
  titleButton(task,
    mixed ? h('span', { className: 'dot', 'data-status': task.status, role: 'img', 'aria-label': statusLabel(task), title: statusLabel(task) }) : null,
    h('b', { title: task.name }, task.name),
    approvalLabel(task)),
  cell('in-project', projectLabel(task)),
  cell('in-ticket', ticketLabel(task)),
  cell('talk', hasComments(task) ? commentToggle(task) : null),
  cell('who', personInList(task)));

// A task as a card, which has room for its whole title and the start of its description.
const taskCard = (task, mixed) => taskElement('card', task,
  cell('card-top',
    h('span', {}, priorityMark(task), PRIORITIES[priorityOf(task)]),
    mixed ? h('span', { className: 'status', 'data-status': task.status }, statusLabel(task)) : null),
  cell('card-title', checkbox(task), titleButton(task, h('b', {}, task.name))),
  task.description ? h('p', { className: 'excerpt' }, task.description) : null,
  cell('pills', approvalLabel(task), projectLabel(task), ticketLabel(task)),
  cell('card-end', personInList(task), hasComments(task) ? commentToggle(task) : null));

/* ---------- filters ---------- */

// Mine and Unclaimed are shortcuts for choices in Claimed By, so they can't contradict it.
const UNCLAIMED = '(unclaimed)'; // no name can have brackets and still match, as names are compared whole
let highOnly = false;
const inProject = $('filter-project');
const claimer = $('filter-person');
const filtering = () => Boolean(highOnly || inProject.value || claimer.value);
const passes = (task) => (!highOnly || priorityOf(task) === 'high')
  && (!inProject.value || task.project === inProject.value)
  && (!claimer.value || (task.claimedBy || UNCLAIMED).toLowerCase() === claimer.value);

// Offers what the tasks have now, and keeps what was chosen even if no task has it any more.
function offer(select, choices) {
  const { value } = select;
  const [any] = select.options;
  if (value && !choices.has(value)) choices.set(value, select.selectedOptions[0].text);
  const added = [...choices].sort(([, a], [, b]) => a.localeCompare(b)).map(([id, text]) => new Option(text, id));
  if (select === claimer) added.unshift(new Option('Nobody', UNCLAIMED));
  select.replaceChildren(any, ...added);
  select.value = value;
}

function drawFilters() {
  offer(inProject, new Map(tasks.map(({ project }) => [project, project])));
  offer(claimer, new Map(tasks.filter(({ claimedBy }) => claimedBy).map(({ claimedBy }) => [claimedBy.toLowerCase(), claimedBy])));
  $('mine').setAttribute('aria-pressed', String(isMe(claimer.value)));
  $('unclaimed').setAttribute('aria-pressed', String(claimer.value === UNCLAIMED));
  $('high').setAttribute('aria-pressed', String(highOnly));
  $('clear-filters').hidden = !filtering();
}

function clearFilters() {
  highOnly = false;
  inProject.value = '';
  claimer.value = '';
}

/* ---------- grouping and sorting ---------- */

// When what the task says or links to last changed. Progress and comments used to count too, so a time that
// matches one of those is from then, and when the task was created is the last thing known.
function lastUpdate(task) {
  const others = [...(task.history ?? []), ...(task.comments ?? [])].flatMap(({ at, createdAt, editedAt, deletedAt }) => [at, createdAt, editedAt, deletedAt]);
  const known = task.updatedAt && !others.some((at) => at && Math.abs(new Date(at) - new Date(task.updatedAt)) < 100);
  return known ? { at: task.updatedAt, by: task.updatedBy ?? '' } : { at: task.createdAt, by: task.createdBy };
}
const updatedAt = (task) => lastUpdate(task).at;

// Newest first, except that priority puts the most urgent first and then the newest.
const newest = (a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt);
const byPriority = (a, b) => priorityRank(a) - priorityRank(b) || newest(a, b);
const SORTS = {
  'by-priority': byPriority,
  updated: (a, b) => updatedAt(b).localeCompare(updatedAt(a)),
  'updated-asc': (a, b) => updatedAt(a).localeCompare(updatedAt(b)),
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
  'created-asc': (a, b) => a.createdAt.localeCompare(b.createdAt),
};

// Each returns the name of a task's group, or '' for the group at the end.
const GROUPS = {
  project: { of: (task) => task.project },
  priority: { of: (task) => PRIORITIES[priorityOf(task)], order: Object.values(PRIORITIES) },
  claimed: { of: (task) => (task.claimedBy ?? '').toUpperCase(), rest: 'Unclaimed' },
  ticket: { of: (task) => (ticketOf(task) ? ticketId(ticketOf(task)) : ''), rest: 'No ticket' },
};

// The tasks as rows, or as cards. The column for checkboxes is left out of rows that have none.
function taskList(items, mixed) {
  const sorted = items.sort(SORTS[$('sort').value]);
  return preferences.layout === 'list'
    ? h('ul', { className: `tasks ${items.some(checkable) ? 'ticks' : ''}` }, ...sorted.map((task) => taskItem(task, mixed)))
    : h('ul', { className: 'cards' }, ...sorted.map((task) => taskCard(task, mixed)));
}

// The groups in order, each with its heading. Null if not grouped, or by status, which render() takes care of.
function groupItems(items) {
  const group = GROUPS[$('group').value];
  if (!group) return null;
  const groups = new Map();
  for (const task of items) {
    const name = group.of(task);
    groups.set(name, [...(groups.get(name) ?? []), task]);
  }
  const compare = (a, b) => (!a - !b)
    || (group.order ? group.order.indexOf(a) - group.order.indexOf(b) : a.localeCompare(b, undefined, { numeric: true }));
  return [...groups.keys()].sort(compare).map((name) => ({
    id: name,
    title: h('h3', {}, name || group.rest, h('span', {}, String(groups.get(name).length))),
    items: groups.get(name),
  }));
}

const groupedTasks = (items, mixed = false) =>
  groupItems(items)?.flatMap((group) => [group.title, taskList(group.items, mixed)]) ?? [taskList(items, mixed)];

const statusTitle = ({ id, label, items }) => h('h2', { className: 'status', 'data-status': id }, label, h('span', {}, String(items.length)));
const statusSection = (section) => h('section', {}, statusTitle(section), ...groupedTasks(section.items));

// However tasks are grouped, the completed ones are kept apart from the rest, in a section or column at the end.
function splitCompleted(items) {
  const completed = { ...STATUSES.find(({ id }) => id === 'completed'), items: items.filter(({ status }) => status === 'completed') };
  return [items.filter(({ status }) => status !== 'completed'), completed.items.length ? completed : null];
}

function groupedSections(items) {
  const [rest, completed] = splitCompleted(items);
  return [
    rest.length ? h('section', {}, ...groupedTasks(rest, true)) : null,
    completed && h('section', {}, statusTitle(completed), taskList(completed.items)),
  ].filter(Boolean);
}

function groupedLanes(items) {
  const [rest, completed] = splitCompleted(items);
  return lanes([...groupItems(rest), ...(completed ? [{ ...completed, title: statusTitle(completed) }] : [])], true);
}

// The board: a column for each status or group, side by side. Each scrolls on its own.
const lanes = (columns, mixed) => h('div', { className: 'lanes' }, ...columns.map(({ id, title, items }) =>
  h('section', { className: 'lane' }, title,
    h('div', { className: 'lane-tasks', 'data-lane': id }, items.length ? taskList(items, mixed) : null))));

// Redrawing would send each column back to its top.
function keepLanes() {
  const across = list.querySelector('.lanes')?.scrollLeft;
  const down = [...list.querySelectorAll('[data-lane]')].map((lane) => [lane.dataset.lane, lane.scrollTop]);
  return () => {
    if (across) restoreScroll(list.querySelector('.lanes'), { left: across });
    for (const [id, top] of down) if (top) restoreScroll(list.querySelector(`[data-lane="${CSS.escape(id)}"]`), { top });
  };
}

// All tasks by status, one after the other.
const wide = matchMedia('(min-width: 2500px)'); // room for two columns. The same width is in style.css
wide.addEventListener('change', render);

function stacked(sections) {
  // Sections without tasks are only worth showing when nothing has been filtered out.
  const shown = sections.filter(({ items }) => items.length || !filtering());
  const drawn = shown.map((section) => (section.items.length ? statusSection(section) : h('section', {}, statusTitle(section))));
  if (!wide.matches || drawn.length < 2 || preferences.layout !== 'list') return drawn;
  // Down the first column and then the second, split where they come out closest in length.
  const lengths = shown.map(({ items }) => items.length + 2); // 2 for the heading
  const sum = (from, to) => lengths.slice(from, to).reduce((total, length) => total + length, 0);
  const longest = (split) => Math.max(sum(0, split), sum(split));
  const split = lengths.map((_, i) => i).slice(1).reduce((best, i) => (longest(i) < longest(best) ? i : best));
  return [h('div', { className: 'columns' }, h('div', {}, ...drawn.slice(0, split)), h('div', {}, ...drawn.slice(split)))];
}

const empty = (title, hint) => h('div', { className: 'empty' }, h('b', {}, title), hint);

/* ---------- team (public) or individual (private) ---------- */

// The private list has its own address, so it survives a refresh and the back button works.
// No element may have the id "private", or the browser would scroll to it.
const isPrivate = () => location.hash === '#private';
const privateList = createPrivateList({
  list: $('private-list'),
  taskDialog: $('private-task-dialog'),
  dialog: $('private-dialog'),
  createButton: $('private-new'),
  key: testUser ? `private-${testUser.toLowerCase()}` : 'private',
  toast,
});

function showList() {
  const hidden = isPrivate();
  $('public-view').hidden = hidden;
  $('private-view').hidden = !hidden;
  for (const id of ['search', 'layout', 'new', 'statuses']) $(id).hidden = hidden;
  for (const id of ['private-new', 'private-note']) $(id).hidden = !hidden;
  $(hidden ? 'show-private' : 'show-public').setAttribute('aria-current', 'page');
  $(hidden ? 'show-public' : 'show-private').removeAttribute('aria-current');
  if (hidden) {
    statusMenu.close();
    assignMenu.close();
    taskWindow.close();
    privateList.render();
  } else {
    $('show-public').href = location.hash || '#all'; // returns to the same tab
    render();
  }
}

// Makes the claimer column only as wide as its longest name, the same in every section.
function fitNames() {
  list.style.setProperty('--who', '200px'); // room to measure them in full, up to the longest allowed
  const widths = [...list.querySelectorAll('.who > *')].map((name) => name.getBoundingClientRect().width);
  list.style.setProperty('--who', `${Math.ceil(Math.max(56, ...widths))}px`);
}

function render() {
  if (!tasks || isPrivate()) return; // drawn again when the public list is shown
  // Read first: drawing the open task again moves its comment boxes, which drops their focus.
  const place = [list, taskWindow.dialog].find((element) => element.contains(document.activeElement));
  const active = place ? document.activeElement : null;
  const focusKey = active?.dataset.focus;
  const selection = active?.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null; // text boxes only
  const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection(); // the same for formatted text

  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  drawFilters();
  const found = tasks.filter((task) => (!searching || matches(task, words)) && passes(task));
  const current = STATUSES.find(({ id }) => location.hash === `#${id}`); // none means every task
  const sections = STATUSES.map((status) => ({ ...status, items: found.filter((task) => task.status === status.id) }));

  const chosen = searching ? '' : current?.id ?? 'all'; // searching looks through every status
  for (const { id, items } of [{ id: 'all', items: found }, ...sections]) {
    const tab = $(`tab-${id}`);
    tab.querySelector('span').textContent = String(items.length);
    if (id === chosen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  const byStatus = $('group').value === 'status';
  const items = current ? sections.find(({ id }) => id === current.id).items : found;
  const inLanes = preferences.layout === 'board' && (searching ? found.length : items.length || !filtering());
  let content;
  if (inLanes && byStatus && (searching || !current)) {
    // Every status keeps its column, even without tasks, so they stay in place while filtering.
    const shown = sections.filter((section) => !searching || section.items.length);
    content = [lanes(shown.map((section) => ({ ...section, title: statusTitle(section) })))];
  } else if (inLanes && !byStatus && (searching || items.length)) content = [searching || !current ? groupedLanes(found) : lanes(groupItems(items))];
  else if (searching && found.length) content = sections.filter((section) => section.items.length).map(statusSection);
  else if (searching) content = [empty('No matching tasks', filtering() ? 'Try clearing the filters.' : 'Try a name, project, person or ticket ID.')];
  else if (!items.length && filtering()) content = [empty('No matching tasks', 'Try clearing the filters.')];
  else if (!current && byStatus) content = stacked(sections);
  else if (items.length) content = current ? groupedTasks(items) : groupedSections(items);
  else content = [empty(...(current ?? STATUSES.find(({ id }) => id === 'todo')).empty)];

  const restoreLanes = keepLanes();
  list.replaceChildren(...content);
  restoreLanes();
  fitNames();
  if (taskWindow.id()) {
    const task = tasks.find(({ id }) => id === taskWindow.id());
    if (task) taskWindow.draw(taskHead(task), taskBody(task));
    else {
      if (!busy.has(taskWindow.id())) toast('That task was deleted.'); // by someone else
      taskWindow.close();
    }
  }
  if (tipFor && !tipFor.isConnected) showTip(null);
  // An open menu follows live changes to its task, such as someone else claiming it first.
  for (const [popover, element, kind, fill] of [[statusMenu, menu, 'next', fillMenu], [assignMenu, assignees, 'assign', fillAssignees]]) {
    const key = popover.key();
    const task = tasks.find(({ id }) => [`${kind}-${id}`, `${kind}-in-list-${id}`].includes(key));
    if (task && document.querySelector(`[data-focus="${key}"]`)) {
      const at = [...element.children].indexOf(document.activeElement);
      fill(task);
      if (at >= 0) (element.children[at] ?? element.lastChild).focus({ preventScroll: true });
    } else popover.close();
  }
  if (!taskWindow.body.querySelector(`[data-focus="${reactionPicker.key()}"]`)) reactionPicker.close();
  if (focusKey) {
    const target = place.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)
      ?? (place === list ? null : taskWindow.body); // stays in the open task if what had focus is gone
    target?.focus({ preventScroll: true });
    if (selection) target?.setSelectionRange?.(...selection);
    else if (target?.isContentEditable && target.contains(anchorNode)) {
      getSelection().setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    }
  }
}

/* ---------- data ---------- */

async function load() {
  const current = ++loadCount;
  try {
    const data = await api('GET', '/api/tasks');
    if (current !== loadCount) return; // a newer load is on its way
    const changed = data.admin !== admin || JSON.stringify(data.users) !== JSON.stringify(users) || JSON.stringify(data.tasks) !== JSON.stringify(tasks);
    admin = data.admin;
    tasks = data.tasks;
    users = data.users;
    jiraUrl = data.jiraUrl;
    $('f-resource').placeholder = resourceHint();
    notice('');
    if (changed) render();
  } catch (error) {
    if (current === loadCount) notice(error.message);
  }
}

// Nothing outside an open dialog can be clicked, so the message goes in the one on top. They are in the
// page in the order they can open over each other.
function placeToast() {
  const top = [...document.querySelectorAll('dialog:modal')].at(-1) ?? document.body;
  if ($('toast').parentElement !== top) top.append($('toast'));
}
for (const each of document.querySelectorAll('dialog')) {
  each.addEventListener('toggle', placeToast); // a message can still be showing when a dialog opens
  each.addEventListener('close', placeToast);
}

let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  placeToast();
  $('toast').querySelector('span').textContent = message;
  $('toast').querySelector('button').hidden = !undo;
  $('toast').querySelector('button').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

// Opens a dialog. Resolves to the value it closes with, or '' if the person cancels.
function ask(dialog) {
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
  });
}

// Resolves to 'yes', 'no', or '' if the person decides not to claim it.
const askApproved = () => ask($('approve'));
$('approve').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) $('approve').close(button.value);
});

// Resolves to the link, '' if there isn't one, or null if the person cancels.
async function askSource(task) {
  $('source-form').reset();
  $('source-error').textContent = '';
  $('source').querySelector('.hint b').textContent = task.name;
  return (await ask($('source'))) ? $('source-link').value.trim() : null;
}
$('source-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const link = $('source-link').value.trim();
  if (link && !(URL.canParse(link) && /^https?:$/.test(new URL(link).protocol))) {
    $('source-error').textContent = 'Use a full link starting with https://, or leave it empty.';
    return $('source-link').focus();
  }
  $('source').close('done');
});
$('source-cancel').addEventListener('click', () => $('source').close(''));

const scrolling = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

let arrived = null; // a task that was just moved, highlighted for a moment

// Goes to wherever a task is now listed, so whoever moved it doesn't lose sight of it.
function follow(task) {
  if (isPrivate()) return; // an undo can be pressed after switching lists
  arrived = task.id;
  setTimeout(() => { if (arrived === task.id) arrived = null; }, 1500);
  // Searching and All already show it.
  const alone = STATUSES.some(({ id }) => location.hash === `#${id}`);
  if (!search.value.trim() && alone) location.hash = `#${task.status}`;
  render();
  const card = list.querySelector(`[data-task="${task.id}"]`);
  if (!card) return;
  if (!taskWindow.id()) card.querySelector('.title').focus({ preventScroll: true });
  card.scrollIntoView({
    block: card.offsetHeight < innerHeight ? 'center' : 'start',
    behavior: scrolling(),
  });
}

// assignee is who the task is given to, for the assign action.
async function act(task, action, version, assignee) {
  if (busy.has(task.id)) return;
  busy.add(task.id);
  try {
    if (!me && !(await askName('Who’s making this change?'))) return render(); // resets the checkbox
    let approved;
    if (action === 'claim' && needsApprovalNow(task)) {
      const answer = await askApproved();
      if (!answer) return;
      approved = answer === 'yes';
    }
    let source;
    if (action === 'approve' || approved) {
      source = await askSource(task);
      if (source === null) return;
    }
    // Where it is now, not where it was drawn: an undo starts from the new spot. Read before
    // sending, because the live update can arrive ahead of the reply.
    const before = tasks.find(({ id }) => id === task.id)?.status;
    const moved = await api('POST', `/api/tasks/${task.id}/actions`, { action, approved, source, version, assignee });
    if (action !== 'undo') toast(`${ACTIONS[action][1]} “${task.name}”${assignee ? ` to ${moved.claimedBy}` : ''}`, () => act(task, 'undo', moved.version));
    tasks = tasks.map((item) => (item.id === moved.id ? moved : item));
    if (moved.status === before) render();
    else follow(moved);
    await load();
  } catch (error) {
    // Someone may have got there first, so show the task as it is now.
    await load();
    render();
    toast(error.message);
  } finally {
    busy.delete(task.id);
  }
}

async function remove(task) {
  if (busy.has(task.id)) return;
  busy.add(task.id);
  confirmingDelete = null;
  try {
    await api('DELETE', `/api/tasks/${task.id}`);
    await load();
  } catch (error) {
    await load();
    render();
    toast(error.message);
  } finally {
    busy.delete(task.id);
  }
}

/* ---------- name ---------- */

// Resolves to the name, or '' if the person cancels.
function askName(title) {
  $('who-title').textContent = title;
  $('who-name').value = me;
  const answer = ask($('who'));
  $('who-name').select();
  return answer;
}

$('who-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('who-name').value.trim();
  if (!name) return $('who-name').focus();
  setMe(name);
  $('who').close(me);
});
$('who-cancel').addEventListener('click', () => $('who').close(''));

/* ---------- form ---------- */

// The resources of the form. They are added one at a time, and kept as one value like the other fields.
let formLinks = [];
const resourceList = {
  get value() { return formLinks.join('\n'); },
  set value(value) {
    formLinks = [...new Set(value.split(/\s+/).map(readLink).filter(Boolean))];
    drawFormLinks();
  },
};

// The full link for what someone typed, or '' if it isn't one. The server checks them again.
function readLink(value) {
  const full = jiraUrl && /^[a-z][a-z0-9_]*-\d+$/i.test(value) ? `${jiraUrl}/browse/${value.toUpperCase()}` : value;
  const url = URL.canParse(full) ? new URL(full) : null;
  return url && /^https?:$/.test(url.protocol) ? url.href : '';
}

function drawFormLinks() {
  $('f-resources').replaceChildren(...formLinks.map((href, i) => resourcePill(href, `form-${i}`, () => {
    formLinks = formLinks.filter((link) => link !== href);
    drawFormLinks();
    $('form-error').textContent = '';
    saveDraft();
    $('f-resource').focus();
  })));
  $('f-resources').hidden = !formLinks.length;
}

// Adds the link in the box. Returns whether the box is now empty.
function addFormLink() {
  const box = $('f-resource');
  const typed = box.value.trim();
  const href = readLink(typed);
  const error = !typed ? ''
    : !href ? 'Use a full link starting with https:// for the resource.'
    : formLinks.includes(href) ? 'This task already has that resource.'
    : '';
  $('form-error').textContent = error;
  box.focus();
  if (error) return false;
  if (href) formLinks.push(href);
  box.value = '';
  drawFormLinks();
  saveDraft();
  return true;
}
$('f-resource-add').addEventListener('click', addFormLink);
$('f-resource').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault(); // adds the link, not the task
  addFormLink();
});

function resetForm() {
  $('form').reset();
  resourceList.value = '';
  description.set();
}

// What is in the form, to keep as a draft and to tell whether anything was changed.
const approvalChoice = $('form').elements.approval; // both radio buttons, with one value between them
const FIELDS = {
  name: $('f-name'),
  project: $('f-project'),
  priority: $('f-priority'),
  approval: approvalChoice,
  resources: resourceList,
  resource: $('f-resource'),
  assignee: $('f-assignee'),
  description: { get value() { return description.html(); }, set value(html) { description.set({ html }); } },
};
const formState = () => JSON.stringify(Object.fromEntries(Object.entries(FIELDS).map(([key, { value }]) => [key, value])));
const blankForm = formState();
const draftKey = testUser ? `draft-${testUser.toLowerCase()}` : 'draft';
let openedWith = blankForm;
let openedDescription = '';
let openedAssignee = '';

// A new task that isn't finished is kept in this browser until it is added or cleared.
function saveDraft() {
  if (editing) return;
  const state = formState();
  remembered.set(draftKey, state === blankForm ? '' : state);
}

function restoreDraft() {
  try {
    let values = JSON.parse(remembered.get(draftKey));
    // Drafts used to be a list. The links came before the description, and once were a ticket, a plan and the rest.
    if (Array.isArray(values)) {
      const [name, project, priority, approval, ...rest] = values;
      const html = rest.pop();
      values = { name, project, priority, approval, resources: (rest.length === 3 ? rest : rest.slice(0, 1)).join('\n'), description: html };
    }
    for (const [key, field] of Object.entries(FIELDS)) if (key in values) field.value = values[key];
    // Someone it was going to may no longer be in the list.
    if (!$('f-assignee').selectedOptions.length) $('f-assignee').value = '';
  } catch { /* no draft */ }
}

function openForm(task = null) {
  resetForm();
  editing = task;
  $('dialog-title').textContent = task ? 'Edit Task' : 'Create New Task';
  $('submit').textContent = task ? 'Save changes' : 'Add task';
  $('clear').hidden = Boolean(task);
  $('form-error').textContent = '';
  // Only admins give tasks to other people. A completed task has to be reopened first.
  $('assignee-field').hidden = !admin || task?.status === 'completed';
  // Blank is nobody. It isn't offered in the list, as the × beside the name clears it.
  const nobody = new Option('', '');
  nobody.hidden = true;
  $('f-assignee').replaceChildren(nobody, ...people(task).map((name) => new Option(name, name)));
  $('f-assignee').value = people(task).find((name) => hasTask(task, name)) ?? '';

  if (task) {
    $('f-name').value = task.name;
    description.set({ html: task.descriptionHtml, text: task.description });
    $('f-project').value = task.project;
    $('f-priority').value = priorityOf(task);
    approvalChoice.value = task.needsApproval ? 'yes' : 'no';
    resourceList.value = task.resources.join('\n');
  } else restoreDraft();
  openedWith = formState();
  openedDescription = description.html();
  openedAssignee = editing ? $('f-assignee').value : '';

  dialog.showModal();
  $('f-name').focus();
}

for (const type of ['input', 'change']) $('form').addEventListener(type, saveDraft);
dialog.addEventListener('close', saveDraft);

$('clear').addEventListener('click', () => {
  resetForm();
  $('form-error').textContent = '';
  saveDraft();
  $('f-name').focus();
});

// Clicking outside the window closes it.
onPressOutside(dialog, () => {
  // Edits have no draft, so they aren't thrown away by a stray click.
  if (editing && formState() !== openedWith) {
    $('form-error').textContent = 'You have unsaved changes. Save them, or choose Cancel to discard them.';
    return;
  }
  dialog.close();
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = {
    name: $('f-name').value,
    description: description.text(),
    descriptionHtml: description.html(),
    project: $('f-project').value,
    priority: $('f-priority').value,
    needsApproval: approvalChoice.value === 'yes',
  };
  // Priority and approval always have a value, so only these can be missing.
  const missing = [
    [!body.name.trim(), $('f-name'), 'Add a task title.'],
    [!body.description, description.box, 'Add a description.'],
    [!body.project, $('f-project'), 'Add a project.'],
  ].find(([empty]) => empty);
  if (missing) {
    $('form-error').textContent = missing[2];
    return missing[1].focus();
  }
  if ($('f-resource').value.trim() && !addFormLink()) return; // a link that was typed but not added yet
  body.resources = formLinks;
  // Sent only if it was changed, so saving doesn't take back what someone else did in the meantime.
  if (!$('assignee-field').hidden && $('f-assignee').value !== openedAssignee) body.assignee = $('f-assignee').value;
  // The editor can write the same description a little differently, which isn't an edit.
  if (editing && body.descriptionHtml === openedDescription) {
    delete body.description;
    delete body.descriptionHtml;
  }
  if (!me && !(await askName('Who’s adding this task?'))) return;

  $('form-error').textContent = '';
  $('submit').disabled = true;
  let created;
  try {
    if (editing) {
      await api('PATCH', `/api/tasks/${editing.id}`, body);
    } else {
      created = await api('POST', '/api/tasks', body);
      search.value = '';
      clearFilters();
      if (STATUSES.some(({ id }) => location.hash === `#${id}`)) location.hash = `#${created.status}`;
    }
    resetForm();
    dialog.close();
    await load();
    if (created) follow(created);
  } catch (error) {
    $('form-error').textContent = error.message;
  } finally {
    $('submit').disabled = false;
  }
});

/* ---------- start ---------- */

$('new').addEventListener('click', () => openForm());
$('cancel').addEventListener('click', () => dialog.close());
search.addEventListener('input', render);
$('f-project').addEventListener('input', ({ target }) => {
  // Projects are stored in capitals without spaces, so show that while typing.
  const tidy = (value) => value.replace(/\s+/g, '').toUpperCase();
  if (target.value === tidy(target.value)) return;
  const caret = tidy(target.value.slice(0, target.selectionStart)).length;
  target.value = tidy(target.value);
  target.setSelectionRange(caret, caret);
});
// The ⋮ of only one individual task shows: the one being pointed at, or else the one reached with the keyboard.
addEventListener('pointermove', () => document.documentElement.setAttribute('data-pointing', ''), { passive: true });
addEventListener('keydown', () => document.documentElement.removeAttribute('data-pointing'));
addEventListener('hashchange', showList);
// Choosing a status ends a search, even if that status was already open.
for (const id of ['all', ...STATUSES.map((status) => status.id)]) {
  $(`tab-${id}`).addEventListener('click', () => { search.value = ''; render(); });
}

$('mine').addEventListener('click', async () => {
  if (!me && !(await askName('Whose tasks are yours?'))) return;
  const on = isMe(claimer.value);
  // Someone who hasn't claimed anything isn't in the list of names yet.
  if (![...claimer.options].some(({ value }) => value === me.toLowerCase())) claimer.append(new Option(me, me.toLowerCase()));
  claimer.value = on ? '' : me.toLowerCase();
  render();
});
$('unclaimed').addEventListener('click', () => { claimer.value = claimer.value === UNCLAIMED ? '' : UNCLAIMED; render(); });
$('high').addEventListener('click', () => { highOnly = !highOnly; render(); });
$('clear-filters').addEventListener('click', () => { clearFilters(); render(); $('mine').focus(); });

for (const id of ['group', 'sort', 'filter-project', 'filter-person']) createSelect($(id), { labelInside: true });
for (const select of [inProject, claimer]) select.addEventListener('change', render);
createSelect($('f-priority'));
createSelect($('f-assignee'));
$('f-assignee-clear').addEventListener('click', () => {
  $('f-assignee').value = '';
  saveDraft();
  $('f-assignee-button').focus();
});
createSuggestions($('f-project'), () => [...new Set((tasks ?? []).map(({ project }) => project))].sort());

/* ---------- preferences ---------- */

// The order of the statuses, how tasks are grouped and sorted, and the view they are in. They are saved on the server under the
// person's name, so they follow them to other computers. This browser keeps a copy, to show straight away
// and for people who haven't given a name.
const preferencesKey = testUser ? `preferences-${testUser.toLowerCase()}` : 'preferences';
const layouts = [...$('layout').children]; // List, Cards and Board
const DEFAULTS = { statuses: STATUSES.map(({ id }) => id), group: 'status', sort: 'by-priority', layout: 'list' };
let preferences = DEFAULTS;
let preferenceChanges = 0;

// Anything missing or no longer offered gets its default.
function applyPreferences({ statuses, group, sort, layout } = {}) {
  const offered = (id, value) => ([...$(id).options].some((option) => option.value === value) ? value : DEFAULTS[id]);
  const known = (Array.isArray(statuses) ? statuses : []).filter((id, i, all) => DEFAULTS.statuses.includes(id) && all.indexOf(id) === i);
  preferences = {
    statuses: [...known, ...DEFAULTS.statuses.filter((id) => !known.includes(id))],
    group: offered('group', group),
    sort: offered('sort', sort),
    layout: layouts.some(({ value }) => value === layout) ? layout : DEFAULTS.layout,
  };
  STATUSES.sort((a, b) => preferences.statuses.indexOf(a.id) - preferences.statuses.indexOf(b.id));
  // Moving a link takes the focus off it, so only if they are out of order.
  const tabs = STATUSES.map(({ id }) => $(`tab-${id}`));
  if ([...$('statuses').querySelectorAll('a[data-status]:not(.lifted)')].some((tab, i) => tab !== tabs[i])) $('statuses').append(...tabs);
  for (const button of layouts) button.setAttribute('aria-pressed', String(button.value === preferences.layout));
  // A board needs columns, so there it can't be ungrouped. The choice is kept for the other views.
  const board = preferences.layout === 'board';
  $('group').querySelector('[value="ungrouped"]').hidden = board;
  $('group').value = board && preferences.group === 'ungrouped' ? 'status' : preferences.group;
  $('sort').value = preferences.sort;
  render();
}

async function savePreferences(changes) {
  preferenceChanges++;
  applyPreferences({ ...preferences, ...changes });
  remembered.set(preferencesKey, JSON.stringify(preferences));
  if (!me) return;
  try { await api('PUT', '/api/preferences', preferences); } catch (error) { toast(error.message); }
}

// switched is whether someone else was using this browser, whose preferences shouldn't be passed on.
async function loadPreferences(switched = false) {
  if (!me) return;
  const changes = preferenceChanges;
  let saved;
  try { saved = await api('GET', '/api/preferences'); } catch { return; } // the copy in this browser will do
  if (changes !== preferenceChanges) return; // changed while waiting
  if (saved.statuses || switched) {
    applyPreferences(saved);
    remembered.set(preferencesKey, JSON.stringify(preferences));
  } else if (remembered.get(preferencesKey)) savePreferences({});
}

function restorePreferences() {
  try { return JSON.parse(remembered.get(preferencesKey)); } catch { /* none yet */ }
  if (testUser) return {};
  // Grouping and sorting used to be saved on their own.
  const old = { group: remembered.get('group'), sort: remembered.get('sort') };
  if (old.group || old.sort) remembered.set(preferencesKey, JSON.stringify(old));
  return old;
}

for (const id of ['group', 'sort']) $(id).addEventListener('change', () => savePreferences({ [id]: $(id).value }));
for (const button of layouts) button.addEventListener('click', () => savePreferences({ layout: button.value }));
createReorder($('statuses'), 'a[data-status]', (tabs) => savePreferences({ statuses: tabs.map((tab) => tab.dataset.status) }));
for (const tab of $('statuses').querySelectorAll('a[data-status]')) tab.title = 'Hold and drag to reorder, or press Alt and an arrow key';

applyPreferences(restorePreferences());
join();
loadPreferences();
showList();
load();
const events = new EventSource('/api/events');
events.onmessage = load; // someone changed a task
events.onopen = load; // also catches up after a dropped connection
