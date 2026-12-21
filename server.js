// Civ Tasks: static page + small JSON API. No dependencies.
//   PORT           default 3000
//   HOST           default 127.0.0.1 (use 0.0.0.0 to let the team reach it)
//   DATA_DIR       default ./data/tasks (one JSON file per task, see store.js)
//   JIRA_BASE_URL  optional, e.g. https://acme.atlassian.net - lets people add a ticket as just ABC-123
//   ADMINS         optional, comma-separated first names that can edit, delete and unclaim any task
//   TEST_USERS     set to 1 to allow /as/<name>, which opens the page as that person (npm run dev)
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deleteTask, loadPreferences, loadTasks, loadUsers, putPreferences, putTask, putUsers } from './store.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1';
const JIRA_BASE_URL = (process.env.JIRA_BASE_URL ?? '').replace(/\/+$/, '');

const ADMINS = (process.env.ADMINS ?? '').split(',').map((name) => name.trim()).filter(Boolean);
const TEST_USERS = process.env.TEST_USERS === '1';

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/cron.js': ['cron.js', 'text/javascript; charset=utf-8'],
  '/private.js': ['private.js', 'text/javascript; charset=utf-8'],
  '/rich.js': ['rich.js', 'text/javascript; charset=utf-8'],
  '/ui.js': ['ui.js', 'text/javascript; charset=utf-8'],
};

const STATUSES = {
  todo: 'To-Do',
  'needs-approval': 'Needs Approval',
  'in-progress': 'In-Progress',
  'on-hold': 'On-Hold',
  completed: 'Completed',
};

// The whole workflow: which statuses an action is allowed from, and where it leads.
// Claiming and approving don't name a status, as settle() works out whether approval is in the way.
//   claimed   whether the task has to be claimed first (true) or must not be (false)
//   takes     the person doing it becomes the claimer
//   claims    the same, but only if nobody has claimed it yet
//   clears    nobody is the claimer any more
//   own       only the claimer or an admin may do it; anyone else can take over instead
//   gives     an admin makes someone else the claimer, whether or not anybody has claimed it
//   event     what is recorded, for the progress bar
const ANY = Object.keys(STATUSES);
const UNFINISHED = ['todo', 'needs-approval', 'in-progress', 'on-hold'];
const ACTIONS = {
  claim: { from: ['todo', 'needs-approval'], claimed: false, takes: true, event: 'claimed' },
  'take-over': { from: UNFINISHED, claimed: true, takes: true, event: 'claimed' },
  assign: { from: UNFINISHED, gives: true, event: 'claimed' },
  unclaim: { from: UNFINISHED, claimed: true, to: 'todo', clears: true, own: true, event: 'unclaimed' },
  start: { from: ['todo'], claims: true, to: 'in-progress', event: 'started' },
  hold: { from: ['in-progress'], to: 'on-hold', event: 'held' },
  resume: { from: ['on-hold'], to: 'in-progress', event: 'resumed' },
  complete: { from: ['in-progress'], to: 'completed', event: 'completed' },
  reopen: { from: ['completed'], to: 'in-progress', event: 'reopened' },
  // Back to the start, keeping the claim.
  return: { from: ['in-progress', 'on-hold', 'completed'], to: 'todo', event: 'returned' },
  approve: { from: ANY, event: 'approved' },
  'remove-approval': { from: ANY, event: 'unapproved' },
};
// The Jira ticket and operation plan used to have fields of their own. Now they are resources like any other,
// so older tasks get them at the start of that list. It is saved with the task's next change.
const upgrade = ({ jira, plan, ...task }) => ({ ...task, resources: [...new Set([jira, plan, ...(task.resources ?? [])])].filter(Boolean) });
const tasks = new Map((await loadTasks()).map((task) => [task.id, settle(upgrade(task))]));
const listeners = new Set();

// Everyone who can be given a task. People are added when they first open the page with a name. The first
// time, the list starts with everyone who already appears on a task.
let users = await loadUsers();
if (!users) {
  const names = [...tasks.values()].flatMap((task) =>
    [task.createdBy, task.claimedBy, ...[...(task.comments ?? []), ...(task.history ?? [])].map(({ by }) => by)]);
  users = [...new Map(names.filter(Boolean).map((name) => [name.toLowerCase(), { name, joinedAt: null }])).values()];
  await putUsers(users);
}

async function addUser(name) {
  if (users.some((user) => same(user.name, name))) return;
  const joined = [...users, { name, joinedAt: new Date().toISOString() }];
  await putUsers(joined);
  users = joined;
  notify();
}

// The name as it is in the list, for whoever a task is being given to.
function knownUser(value) {
  const name = firstName(value, 'The name');
  const known = users.find((user) => same(user.name, name));
  if (!known) throw bad(`${name} isn't in the list of people yet.`);
  return known.name;
}

// Runs changes one at a time, so two edits to the same task can't overwrite each other.
let lastChange = Promise.resolve();
function change(apply) {
  const result = lastChange.then(apply);
  lastChange = result.catch(() => {});
  return result;
}

// A task waits in Needs Approval until it is approved, claimed or not, and however it came to need it.
// It leaves for To-Do when it is approved, or no longer needs approval.
function settle(task) {
  if (task.needsApproval && !task.approval) return { ...task, status: 'needs-approval', completedAt: null };
  return task.status === 'needs-approval' ? { ...task, status: 'todo' } : task;
}

// Storage is updated first, so the page never shows a change that wasn't saved.
// It counts as an update only if what the task says or links to has changed, and not for its progress or comments.
async function save(changed, by) {
  const last = tasks.get(changed.id);
  // Older tasks may lack a field, which is the same as having it empty.
  const value = (task, key) => JSON.stringify(task[key] ?? clean[key]());
  const updated = !last || Object.keys(clean).some((key) => value(changed, key) !== value(last, key));
  const task = settle(updated ? { ...changed, updatedAt: new Date().toISOString(), updatedBy: by } : changed);
  await putTask(task);
  tasks.set(task.id, task);
  notify();
  return task;
}

async function remove(id) {
  await deleteTask(id);
  tasks.delete(id);
  undoable.delete(id);
  notify();
}

function notify() {
  for (const res of listeners) res.write('data: change\n\n');
}

// The state before each task's latest action. task.version counts actions, so an undo
// only goes through if nobody has moved the task since.
const undoable = new Map();

async function act(task, user, { action, approved, source, version, assignee }) {
  if (action === 'undo') {
    const last = undoable.get(task.id);
    if (!last || version !== task.version) throw new HttpError(409, "This task has moved since, so that can't be undone.");
    // Otherwise undoing someone's claim would be a way around the unclaim rule.
    if (!same(last.by, user)) throw new HttpError(403, `Only ${last.by} can undo that.`);
    undoable.delete(task.id);
    return save({ ...task, ...last.before, version: task.version + 1 }, user);
  }

  if (!Object.hasOwn(ACTIONS, action)) throw bad('Unknown action.');
  const { from, to = task.status, claimed, takes, claims, clears, own, gives, event } = ACTIONS[action];
  if (gives && !isAdmin(user)) throw new HttpError(403, 'Only an admin can assign this task.');
  if (!from.includes(task.status)) {
    if (task.status === 'needs-approval') throw new HttpError(409, 'This task needs approval first.');
    throw new HttpError(409, `This task is now in ${STATUSES[task.status]}.`);
  }
  if (claimed === false && task.claimedBy) throw new HttpError(409, `${task.claimedBy} has already claimed this task.`);
  if (claimed && !task.claimedBy) throw new HttpError(409, 'This task needs to be claimed first.');
  if (own && !same(task.claimedBy, user) && !isAdmin(user)) {
    throw new HttpError(403, `Only ${task.claimedBy} or an admin can ${action} this task.`);
  }

  const person = gives ? knownUser(assignee) : user;
  if (gives && same(person, task.claimedBy ?? '')) throw new HttpError(409, `${task.claimedBy} already has this task.`);

  const now = new Date().toISOString();
  const waiting = task.needsApproval && !task.approval;
  const joins = claims && !task.claimedBy;
  // Claiming is what asks about approval, so this can't be a way past it.
  if (joins && waiting) throw new HttpError(409, 'This task needs approval first.');
  let approval = task.approval ?? null;
  // The source is an optional link to where the approval was given.
  const approvedBy = () => ({ by: user, at: now, source: link(source, 'The approval link') });
  if (action === 'approve') {
    if (!waiting) throw new HttpError(409, approval ? 'This task is already approved.' : "This task doesn't need approval.");
    approval = approvedBy();
  } else if (action === 'remove-approval') {
    if (!approval) throw new HttpError(409, "This task isn't marked as approved.");
    approval = null;
  } else if (action === 'claim' && waiting) {
    if (typeof approved !== 'boolean') throw bad('This task needs approval. Say whether it has been approved.');
    if (approved) approval = approvedBy();
  }

  const claimedBy = takes || gives || joins ? person : clears ? '' : (task.claimedBy ?? '');
  // Work in progress always has a claimer, so reopening a task that never had one puts it back in To-Do.
  const status = claimedBy || to === 'completed' ? to : 'todo';
  const events = [...(joins ? ['claimed'] : []), event];
  if (action === 'claim' && approval && !task.approval) events.push('approved'); // confirmed while claiming
  const saved = await save({
    ...task,
    history: [...(task.history ?? []), ...events.map((type) => ({ type, by: person, at: now, ...(gives && { assignedBy: user }) }))].slice(-200),
    status,
    claimedBy,
    approval,
    version: (task.version ?? 0) + 1,
    completedAt: status !== 'completed' ? null : task.status === 'completed' ? task.completedAt : now,
  }, user);
  undoable.set(task.id, {
    by: user,
    before: {
      status: task.status,
      claimedBy: task.claimedBy ?? '',
      approval: task.approval ?? null,
      completedAt: task.completedAt,
      history: task.history ?? [],
    },
  });
  return saved;
}

// Gives a task to someone, or to nobody, as part of creating or editing it. The caller saves it.
function giveTo(task, user, assignee) {
  if (!isAdmin(user)) throw new HttpError(403, 'Only an admin can assign this task.');
  const name = assignee ? knownUser(assignee) : '';
  if (same(name, task.claimedBy ?? '')) return task;
  if (task.status === 'completed') throw new HttpError(409, 'Reopen this task before assigning it.');
  const at = new Date().toISOString();
  return {
    ...task,
    claimedBy: name,
    status: name ? task.status : 'todo',
    history: [...(task.history ?? []), name ? { type: 'claimed', by: name, at, assignedBy: user } : { type: 'unclaimed', by: user, at }].slice(-200),
    version: (task.version ?? 0) + 1,
  };
}

// Anyone can add a resource, like a comment. Removing one is for those who can edit the task.
function removeResource(task, user, { url }) {
  requireEditor(task, user, 'remove resources from');
  const { resources } = task;
  if (!resources.includes(url)) throw new HttpError(404, 'That resource was already removed.');
  return save({ ...task, resources: resources.filter((href) => href !== url) }, user);
}

function addResource(task, user, { url }) {
  const href = resourceLink(url);
  if (!href) throw bad('Paste a link to add.');
  const { resources } = task;
  if (resources.includes(href)) throw new HttpError(409, 'This task already has that resource.');
  return save({ ...task, resources: clean.resources([...resources, href]) }, user);
}

// The text is kept beside the formatted version, for searching and for older comments.
const commentText = (body) => ({
  text: text(body.text, 'Comment', 2000, true),
  html: formatted(body.html, 'Comment', 12_000),
});

function comment(task, user, body) {
  const comments = task.comments ?? [];
  if (comments.length >= 1000) throw bad('This task has reached its limit of 1000 comments.');
  const parent = body.parentId ? comments.find(({ id }) => id === body.parentId) : null;
  if (body.parentId && (!parent || parent.deletedAt)) throw new HttpError(404, 'That comment no longer exists.');
  return save({
    ...task,
    comments: [...comments, {
      id: randomUUID(),
      parentId: parent?.id ?? null,
      by: user,
      ...commentText(body),
      createdAt: new Date().toISOString(),
    }],
  }, user);
}

// Comments can be changed by whoever wrote them, or an admin. Anyone can reply or react.
function changeComment(task, id, user, what, body) {
  const comments = task.comments ?? [];
  const current = comments.find((item) => item.id === id);
  if (!current || current.deletedAt) throw new HttpError(404, 'That comment no longer exists.');
  const replace = (changes) => comments.map((item) => (item === current ? { ...current, ...changes } : item));

  if (what === 'reactions') {
    const emoji = text(body.emoji, 'Reaction', 40, true);
    if (!/^\p{RGI_Emoji}$/v.test(emoji)) throw bad('React with a single emoji.');
    const reactions = { ...current.reactions };
    const people = reactions[emoji] ?? [];
    const others = people.filter((name) => !same(name, user));
    reactions[emoji] = others.length < people.length ? others : [...people, user];
    if (!reactions[emoji].length) delete reactions[emoji];
    if (Object.keys(reactions).length > 20) throw bad('This comment has enough different reactions.');
    return save({ ...task, comments: replace({ reactions }) }, user);
  }

  if (!same(current.by, user) && !isAdmin(user)) {
    throw new HttpError(403, `Only ${current.by} or an admin can ${what} this comment.`);
  }
  if (what === 'edit') {
    return save({ ...task, comments: replace({
      ...commentText(body),
      editedAt: new Date().toISOString(),
      editedBy: user,
    }) }, user);
  }

  // A deleted comment leaves a placeholder while it still has replies, so they keep their place.
  let left = replace({ text: '', html: '', reactions: {}, deletedAt: new Date().toISOString() });
  for (let before = 0; before !== left.length;) {
    before = left.length;
    left = left.filter((item) => !item.deletedAt || left.some((reply) => reply.parentId === item.id));
  }
  return save({ ...task, comments: left }, user);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (message) => new HttpError(400, message);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const isAdmin = (user) => ADMINS.some((admin) => same(admin, user));

// Only the creator or an admin can delete a task. Whoever has claimed it can edit it too.
const requireManager = (task, user, doing) => requireOneOf([task.createdBy], user, doing);
const requireEditor = (task, user, doing) => requireOneOf([task.createdBy, task.claimedBy], user, doing);

function requireOneOf(people, user, doing) {
  const names = people.filter((name, i) => name && !people.slice(0, i).some((earlier) => same(earlier, name)));
  if (!names.some((name) => same(name, user)) && !isAdmin(user)) {
    throw new HttpError(403, `Only ${names.join(', ')} or an admin can ${doing} this task.`);
  }
}

// The only formatting a description or comment may contain, exactly as the page writes it. The page also
// rebuilds it from a list of allowed tags before showing it, so this is a second check.
const FORMATTING = /<\/?(?:p|b|i|u|s|ul|ol|li)>|<br>|<a href="https?:\/\/[^"<>]*">|<\/a>/g;

function formatted(value, label, max) {
  const html = text(value, label, max);
  if (/[<>]/.test(html.replace(FORMATTING, ''))) throw bad(`${label} has formatting that isn't supported.`);
  return html;
}

// Who is making the request. This trusts the name the browser sends, so the rules above
// guide people but don't stop someone pretending. With a real login, change only this.
function currentUser(req) {
  let name;
  try {
    name = decodeURIComponent(req.headers['x-user'] ?? '');
  } catch {
    throw bad('Your first name could not be read.');
  }
  return name.trim() ? firstName(name) : '';
}

function requireUser(req) {
  const user = currentUser(req);
  if (!user) throw bad('Your first name is required.');
  return user;
}

function text(value, label, max, required = false) {
  if (value != null && typeof value !== 'string') throw bad(`${label} must be text.`);
  const out = (value ?? '').trim();
  if (required && !out) throw bad(`${label} is required.`);
  if (out.length > max) throw bad(`${label} is too long (max ${max} characters).`);
  return out;
}

const firstName = (value, label = 'Your first name') => text(value, label, 80, true).split(/\s+/)[0];

// Only http(s) links are stored, so a javascript: link can never reach the page.
function link(value, label) {
  const raw = text(value, label, 2000);
  if (!raw) return '';
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !/^https?:$/.test(url.protocol)) throw bad(`${label} must be a full link starting with https://`);
  return url.href;
}

// A resource can also be given as just a ticket ID, if the server knows where Jira is.
function resourceLink(value) {
  const raw = text(value, 'The resource', 2000);
  if (!/^[a-z][a-z0-9_]*-\d+$/i.test(raw)) return link(raw, 'The resource');
  if (!JIRA_BASE_URL) throw bad('Paste the full Jira link, not just the ticket ID.');
  return link(`${JIRA_BASE_URL}/browse/${raw.toUpperCase()}`, 'The resource');
}

const clean = {
  name: (v) => text(v, 'Task title', 200, true),
  description: (v) => text(v, 'Description', 5000, true),
  descriptionHtml: (v) => formatted(v, 'Description', 30_000),
  project(v) {
    const project = text(v, 'Project', 40, true).toUpperCase();
    if (/\s/.test(project)) throw bad("Project can't contain spaces.");
    return project;
  },
  priority(v) {
    const priority = text(v, 'Priority', 10) || 'medium';
    if (!['high', 'medium', 'low'].includes(priority)) throw bad('Priority must be high, medium or low.');
    return priority;
  },
  needsApproval(v) {
    if (v != null && typeof v !== 'boolean') throw bad('Requires approval must be yes or no.');
    return v ?? false;
  },
  resources(v) {
    if (v == null) return [];
    if (!Array.isArray(v) || v.length > 30) throw bad('Add at most 30 resources.');
    return [...new Set(v.map(resourceLink))].filter(Boolean);
  },
};

// What people can set for themselves. The page has the same choices.
const GROUPS = ['status', 'ungrouped', 'project', 'priority', 'claimed', 'ticket'];
const SORTS = ['by-priority', 'updated', 'updated-asc', 'created', 'created-asc'];
const LAYOUTS = ['list', 'cards', 'board'];

// A page opened before there were layouts doesn't send one.
function cleanPreferences({ statuses, group, sort, layout = 'list' }) {
  const complete = Array.isArray(statuses) && statuses.length === ANY.length && ANY.every((status) => statuses.includes(status));
  if (!complete) throw bad('The order needs each status once.');
  if (!GROUPS.includes(group)) throw bad('Unknown way to group.');
  if (!SORTS.includes(sort)) throw bad('Unknown way to sort.');
  if (!LAYOUTS.includes(layout)) throw bad('Unknown view.');
  return { statuses, group, sort, layout };
}

async function readBody(req) {
  // Requiring JSON also stops other sites from posting here with a plain form.
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new HttpError(413, 'That task is too large.');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw bad('Invalid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Invalid JSON.');
  return body;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function handle(req, res) {
  let { pathname } = new URL(req.url, 'http://localhost');
  // The page reads the name from its own address, so every test user gets the same file.
  if (TEST_USERS && /^\/as\/[^/]+$/.test(pathname)) pathname = '/';
  const route = `${req.method} ${pathname}`;

  if (req.method === 'GET' && Object.hasOwn(STATIC, pathname)) {
    const [file, type] = STATIC[pathname];
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    return res.end(readFileSync(join(ROOT, 'public', file)));
  }

  if (route === 'GET /api/tasks') {
    return send(res, 200, { tasks: [...tasks.values()], jiraUrl: JIRA_BASE_URL, admin: isAdmin(currentUser(req)), users: users.map(({ name }) => name) });
  }

  // The page sends this when it is opened, and when someone gives their name.
  if (route === 'POST /api/users') {
    const user = requireUser(req);
    await change(() => addUser(user));
    return send(res, 200, { ok: true });
  }

  // Each person has their own, by the name the browser sends.
  if (route === 'GET /api/preferences') {
    const user = currentUser(req);
    return send(res, 200, (user && await loadPreferences(user)) || {});
  }

  if (route === 'PUT /api/preferences') {
    const user = requireUser(req);
    const preferences = cleanPreferences(await readBody(req));
    await change(() => putPreferences(user, preferences));
    return send(res, 200, preferences);
  }

  if (route === 'GET /api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': connected\n\n');
    listeners.add(res);
    res.on('close', () => listeners.delete(res));
    return;
  }

  if (route === 'POST /api/tasks') {
    const body = await readBody(req);
    const task = { id: randomUUID() };
    for (const key of Object.keys(clean)) task[key] = clean[key](body[key]);
    task.createdBy = requireUser(req);
    task.createdAt = new Date().toISOString();
    task.status = 'todo';
    task.claimedBy = '';
    task.approval = null;
    task.comments = [];
    task.history = [];
    task.completedAt = null;
    return send(res, 201, await change(() => save(body.assignee ? giveTo(task, task.createdBy, body.assignee) : task, task.createdBy)));
  }

  const id = pathname.match(/^\/api\/tasks\/([\w-]+)$/)?.[1];
  if (id && (req.method === 'PATCH' || req.method === 'DELETE')) {
    const user = requireUser(req);
    const body = req.method === 'PATCH' ? await readBody(req) : null;
    const result = await change(async () => {
      const current = tasks.get(id);
      if (!current) throw new HttpError(404, 'That task no longer exists.');
      if (body) requireEditor(current, user, 'edit');
      else {
        requireManager(current, user, 'delete');
        await remove(id);
        return { ok: true };
      }
      // A plain description on its own replaces the formatted one too.
      if ('description' in body && !('descriptionHtml' in body)) body.descriptionHtml = '';
      const updated = { ...current };
      for (const key of Object.keys(clean)) if (key in body) updated[key] = clean[key](body[key]);
      if (!updated.needsApproval) updated.approval = null;
      return save('assignee' in body ? giveTo(updated, user, body.assignee) : updated, user);
    });
    return send(res, 200, result);
  }

  const [, targetId, kind] = pathname.match(/^\/api\/tasks\/([\w-]+)\/(actions|comments|resources)$/) ?? [];
  const removing = req.method === 'DELETE' && kind === 'resources';
  if (targetId && (req.method === 'POST' || removing)) {
    const user = requireUser(req);
    const body = await readBody(req);
    return send(res, 200, await change(() => {
      const task = tasks.get(targetId);
      if (!task) throw new HttpError(404, 'That task no longer exists.');
      if (removing) return removeResource(task, user, body);
      if (kind === 'resources') return addResource(task, user, body);
      return kind === 'actions' ? act(task, user, body) : comment(task, user, body);
    }));
  }

  const [, taskId, commentId, reacting] = pathname.match(/^\/api\/tasks\/([\w-]+)\/comments\/([\w-]+)(\/reactions)?$/) ?? [];
  const what = reacting ? { POST: 'reactions' }[req.method] : { PATCH: 'edit', DELETE: 'delete' }[req.method];
  if (taskId && what) {
    const user = requireUser(req);
    const body = what === 'delete' ? {} : await readBody(req);
    return send(res, 200, await change(() => {
      const task = tasks.get(taskId);
      if (!task) throw new HttpError(404, 'That task no longer exists.');
      return changeComment(task, commentId, user, what, body);
    }));
  }

  throw new HttpError(404, 'Not found.');
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    if (!error.status) console.error(error);
    if (res.headersSent) return res.end();
    send(res, error.status ?? 500, { error: error.status ? error.message : 'Something went wrong on the server.' });
  });
});

// Keeps live-update connections open through proxies.
setInterval(() => {
  for (const res of listeners) res.write(': ping\n\n');
}, 25_000).unref();

server.listen(PORT, HOST, () => console.log(`Civ Tasks: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
