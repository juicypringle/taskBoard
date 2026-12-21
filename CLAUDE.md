# Civ Tasks

A shared task page for a team: a Node.js server with a small JSON API, and a plain HTML, CSS and JavaScript page. `README.md` explains what the page does and what everything on it means. This file covers how it runs and how to change it.

## Running it

Needs Node.js 20 or newer. There are no dependencies and no build step.

| Command | What it does |
|---|---|
| `npm start` | Runs at http://localhost:3000, for this computer only |
| `HOST=0.0.0.0 ADMINS=Maya,Sam npm start` | Lets the team reach it, with two admins |
| `npm run dev` | Turns on test users, with `Admin` as the admin |
| `npm run seed` | Adds the sample tasks, or resets them |
| `npm run seed -- --clear` | Removes the sample tasks |

Settings are environment variables:

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | `0.0.0.0` lets other computers connect |
| `ADMINS` | none | First names of the admins, separated by commas |
| `DATA_DIR` | `data/tasks` | Where tasks are saved, with preferences and the list of people in folders inside it |
| `JIRA_BASE_URL` | none | Lets people add a ticket as `ABC-123` instead of a full link |
| `TEST_USERS` | off | `1` turns on test users |

**Test users:** `/as/maya` makes that browser tab act as Maya. Any name works. These addresses return a 404 without `TEST_USERS=1`.

**When to restart:** files in `public/` are read on every request, so a refresh is enough. Changes to `server.js` or `store.js`, and to saved tasks, need a restart. Stop the server before running `seed.js` or editing files in `data/`, because it keeps tasks in memory and would overwrite them.

## Code

| File | What's in it |
|---|---|
| `server.js` | Workflow, permissions, validation and the API |
| `store.js` | Loading, saving and deleting tasks, and people's preferences |
| `seed.js` | Sample tasks, saved as `sample-01.json` and so on |
| `public/index.html` | The page, its dialogs and the editor template |
| `public/app.js` | Drawing the list, tasks, comments and the form |
| `public/cron.js` | Reading cron schedules and finding their times, for recurring private tasks |
| `public/private.js` | The private to-do list, called Individual on the page |
| `public/rich.js` | The text editor, and cleaning formatted text |
| `public/ui.js` | Building elements (`h`), where tasks open, priority arrows, popovers, dropdowns and suggestions |
| `public/style.css` | Styles. Every color is a variable at the top. The page is always dark |
| `docs/ui-map.md` | Where each part of the page lives in the code |
| `docs/*.png` | Screenshots for the readme, taken with sample tasks |
| `examples/tasks/` | Made-up tasks that show the [saved format](#task-format) |
| `examples/users.json` | A made-up list of people, in the format of `users/users.json` |

A new file in `public/` must also be added to `STATIC` in `server.js`.

**Changing something on the page?** Look it up in [docs/ui-map.md](docs/ui-map.md) first. It lists the markup, functions, styles and server code behind each part, and the changes that touch several places. Update it when a part is added, renamed or removed.

## How it works

- **Storage:** one JSON file per task, `data/tasks/<id>.json`. This is meant to move to a bucket, one object per task. Only `store.js` should need to change. The server loads everything at startup, so only one copy can run at a time.
- **Saving:** every change goes through `change()`, which runs them one at a time, and then `save()`, which writes to storage before updating memory.
- **Preferences:** the order of the statuses, Group By, Sort By and the view, in `preferences/<name>.json` inside `DATA_DIR`, as `{ "statuses": [...], "group": "status", "sort": "by-priority", "layout": "list" }`. `GET` and `PUT /api/preferences` read and write those of the person in `X-User`, and `cleanPreferences()` checks them. The page keeps a copy in `localStorage`, which is all there is until someone gives a name. To add one, change `DEFAULTS` and `applyPreferences()` in `app.js` and `cleanPreferences()` in `server.js`.
- **People:** everyone who can be given a task, in `users/users.json` inside `DATA_DIR`, as `[{ "name": "Maya", "joinedAt": "2026-12-19T09:10:00.000Z" }]`. The page sends `POST /api/users` when it opens and when someone gives their name, and `addUser()` adds them if they are new. If there is no file, the server starts one from the names on the tasks, with `joinedAt` as null. The names go to the page as `users` in `GET /api/tasks`, and `knownUser()` refuses to assign to anyone else. To add or remove someone by hand, stop the server and edit the file. To use a list from somewhere else, change `loadUsers()` and `putUsers()` in `store.js`.
- **Assigning:** for admins only. In an open task it is the `assign` action, which can be undone. The form sends `assignee` when creating or editing, only if it was changed, and `giveTo()` applies it.
- **Live updates:** `save()` notifies every open page through `/api/events`, and each page fetches the tasks again.
- **Private tasks:** called Individual on the page, as the public ones are called Team. Kept in the browser's `localStorage`, and never sent to the server. It trusts whatever name it is given, so anything stored there could be read by anyone. They use the address `#private`, and each test user has a list of their own. Tasks have `id`, `title`, `description`, `descriptionHtml`, `priority`, `status`, `repeat`, `scheduledAt`, `createdAt`, `completedAt` and `returnedAt`. `repeat` is always a cron schedule: the choices in the form are written as one, and `readSchedule()` reads them back. Nothing runs while the page is closed, so `resetIfDue()` puts recurring tasks back in To-Do whenever the list is read. `upgrade()` in `private.js` fills in what older ones lack.
- **Views:** `layout` is `list`, `cards` or `board`, called the view on the page. `taskItem()` draws a row and `taskCard()` a card, from the same parts. `render()` decides between sections, one after the other, and `lanes()`, the columns of the board. The board fills the window and its columns scroll on their own, so `keepLanes()` puts them back after each redraw.
- **Workflow:** `ACTIONS` in `server.js` lists each action, the statuses it is allowed from and where it leads. `nextStep()` and `taskActions()` in `app.js` decide which ones the progress bar offers. Change them together.
- **Who updated a task:** `save()` takes who made the change, and records it with the time only if a field in `clean` is different. Progress, claims, approval and comments leave it alone. They used to count, so `lastUpdate()` in `app.js` ignores a time that matches one of them.
- **Approval:** `settle()` runs on every save. It keeps every task that requires approval and doesn't have it in `needs-approval`, claimed or not and however it got that way. Tasks also go through it when they are loaded. Don't set that status anywhere else.
- **Progress bar:** tasks keep a full `history`. `currentSteps()` reduces it to the steps that still stand, and `nextStep()` says what comes next and which action does it. In an open task the bar is where the status is changed: the next step opens a menu, filled by `taskActions()`, with that step first. On a completed task the Completed step does.
- **Resources:** every link of a task is in `resources`, with nothing to say what kind it is. `ticketId()` in `app.js` recognizes a Jira ticket by its address, and `ticketOf()` finds the first one, for the list and Group By. Tickets and plans used to be in `jira` and `plan`, so `upgrade()` in `server.js` moves them when older tasks are loaded. The file changes the next time the task is saved.
- **Screen sizes:** the page is made for desktops. From 1680px the open task sits beside the list, as a `<dialog>` opened with `show()`, and the list scrolls instead of the page. Below that it is a window, opened with `showModal()`. From 2500px the tasks are in two columns. Below 1200px the sidebar moves to the top, and below 900px each task takes two lines. Both widths are in `style.css` and in `ui.js` or `app.js`, so change them together.
- **Undo:** the server remembers the state before each task's latest action, in memory only. `version` counts actions, so an undo is refused if the task has moved since.
- **Identity:** the page sends the person's name in an `X-User` header and the server trusts it. `currentUser()` is the one place to change when adding a real login.
- **Permissions:** always enforced in `server.js`. Hiding a button is only a convenience.

## Task format

Each task is one file named after its `id`. `examples/tasks/` has 17 made-up ones, in every status except `on-hold`. They are a snapshot for reference: the app doesn't read them, and the running app's own tasks in `data/` stay out of git.

| Field | Type | Meaning |
|---|---|---|
| `id` | text | Random ID, and the file name |
| `name` | text | Title, up to 200 characters |
| `description` | text | Plain text, for search and the preview |
| `descriptionHtml` | text | The same with formatting, or `""` if it has none |
| `project` | text | Capitals, no spaces |
| `priority` | text | `high`, `medium` or `low` |
| `needsApproval` | true/false | Whether approval is required |
| `resources` | list of text | Links, up to 30: tickets, plans and anything else |
| `status` | text | `todo`, `needs-approval`, `in-progress`, `on-hold` or `completed` |
| `claimedBy` | text | First name, or `""` if unclaimed |
| `approval` | object or null | `by`, `at`, and `source`, a link or `""` |
| `comments` | list | See below |
| `history` | list | `type`, `by` and `at` for everything that happened. `at` can be null on older tasks |
| `createdBy` | text | First name |
| `createdAt`, `updatedAt` | time | `updatedAt` is the last change to the fields in the form or the resources, not to progress or comments |
| `updatedBy` | text | First name. Missing on older tasks |
| `completedAt` | time or null | |
| `version` | number | Goes up with each action, for undo |

Times are ISO 8601 in UTC, like `2026-12-19T09:10:00.000Z`.

`history` types are `claimed`, `unclaimed`, `approved`, `unapproved`, `started`, `held`, `resumed`, `completed`, `reopened` and `returned`, which is moving back to To-Do. When an admin assigned the task, `claimed` has the new claimer in `by` and the admin in `assignedBy`.

Each comment has `id`, `parentId` (null unless it is a reply), `by`, `text`, `html`, `reactions` (like `{ "👍": ["Maya"] }`) and `createdAt`. Edited ones also have `editedAt` and `editedBy`. Deleted ones that still have replies have `deletedAt` and empty text.

If the format changes, update this table and the examples too.

## Rules to keep

- **No outside dependencies:** no packages, CDNs or web fonts in the app.
- **Never use `innerHTML` with task data.** Build elements with `h()`, which adds text as text. Formatted text goes through `richText()`.
- **Formatted text is checked twice:** `rich.js` rebuilds it from a list of allowed tags, and `FORMATTING` in `server.js` refuses anything else. To allow a new tag, change both.
- **Color is for where a task stands.** The status colors, and red for high priority, are the only bright ones besides `--accent`. The page itself is gray, and `--accent`, a blue, is the main button and what is selected or yours. In-Progress is cyan to stay apart from it.
- **One look for each kind of label, not for each value.** Gray is a fact, an outline is a link, and a color is a state. Every project looks the same, and so does every name but your own.
- **Three strengths of text:** `--ink` for titles, `--body` for what people wrote and `--soft` for details. All have a contrast of at least 4.5 on every background they are used on.
- **Links must be `http` or `https`**, checked by `link()` on the server.
- **The content security policy blocks inline styles and scripts.** Setting `element.style` from code works. `style` attributes in parsed HTML are ignored, and `node.style` reads as empty for them.
- **Redrawing replaces the whole list and the open task.** Anything that takes typing must be kept in `composers` and have a `data-focus` key, so live updates don't lose text, focus or the cursor.
- **Nothing outside an open window can be clicked**, except when a task is open beside the list. Popovers from `createPopover` and the message at the bottom move into the dialog on top. Anything else that floats has to be inside the dialog too. Dialogs that open over others come later in `index.html`.
- **No system dropdowns.** Use `createSelect` and `createSuggestions` from `ui.js`.
- **Names are compared ignoring case.** Use `same()` on the server and `isMe()` on the page.
- **Older tasks may lack newer fields.** Give a default when reading one, or update the saved tasks.

## Testing

There is no test suite in the repository. Try changes against sample tasks, never the team's real ones:

```sh
export DATA_DIR=$(mktemp -d)
node seed.js
PORT=3917 npm run dev
```

Check a change as different people with `/as/<name>`, and at 800, 1000, 1440, 1920 and 2560px wide, which each have a different layout. Try a long list too: at least 50 tasks in one status. So far it has only been tested in Chromium.

## Committing

- Commit and push each finished change to `main`.
- `data/` holds the running app's tasks. It is ignored by git and must stay that way, so real tasks are never pushed. `examples/tasks/` is the place for made-up ones.
- Keep `README.md` about the page itself: labels, statuses, progress and permissions. Technical notes belong here. Update whichever one a change affects, in the same commit.
