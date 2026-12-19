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
| `DATA_DIR` | `data/tasks` | Where tasks are saved |
| `JIRA_BASE_URL` | none | Lets people type `ABC-123` instead of a full link |
| `TEST_USERS` | off | `1` turns on test users |

**Test users:** `/as/maya` makes that browser tab act as Maya. Any name works. These addresses return a 404 without `TEST_USERS=1`.

**When to restart:** files in `public/` are read on every request, so a refresh is enough. Changes to `server.js` or `store.js`, and to saved tasks, need a restart. Stop the server before running `seed.js` or editing files in `data/`, because it keeps tasks in memory and would overwrite them.

## Code

| File | What's in it |
|---|---|
| `server.js` | Workflow, permissions, validation and the API |
| `store.js` | Loading, saving and deleting tasks |
| `seed.js` | Sample tasks, saved as `sample-01.json` and so on |
| `public/index.html` | The page, its dialogs and the editor template |
| `public/app.js` | Drawing the list, tasks, comments and the form |
| `public/rich.js` | The text editor, and cleaning formatted text |
| `public/ui.js` | Building elements (`h`), popovers, dropdowns and suggestions |
| `public/style.css` | Styles. Every color is a variable at the top, with light and dark values |
| `docs/` | Screenshots for the readme, taken with sample tasks |

A new file in `public/` must also be added to `STATIC` in `server.js`.

## How it works

- **Storage:** one JSON file per task, `data/tasks/<id>.json`. This is meant to move to a bucket, one object per task. Only `store.js` should need to change. The server loads everything at startup, so only one copy can run at a time.
- **Saving:** every change goes through `change()`, which runs them one at a time, and then `save()`, which writes to storage before updating memory.
- **Live updates:** `save()` notifies every open page through `/api/events`, and each page fetches the tasks again.
- **Workflow:** `ACTIONS` in `server.js` lists each action, the statuses it is allowed from and where it leads. `statusActions()` in `app.js` decides which ones the menu offers. Change both together.
- **Approval:** `settle()` runs on every save. It keeps a claimed task that isn't approved in `needs-approval`, however it got that way. Don't set that status anywhere else.
- **Progress bar:** tasks keep a full `history`. `currentSteps()` reduces it to the steps that still stand, and `nextStep()` names what comes next.
- **Undo:** the server remembers the state before each task's latest action, in memory only. `version` counts actions, so an undo is refused if the task has moved since.
- **Identity:** the page sends the person's name in an `X-User` header and the server trusts it. `currentUser()` is the one place to change when adding a real login.
- **Permissions:** always enforced in `server.js`. Hiding a button is only a convenience.

## Rules to keep

- **No outside dependencies:** no packages, CDNs or web fonts in the app.
- **Never use `innerHTML` with task data.** Build elements with `h()`, which adds text as text. Formatted text goes through `richText()`.
- **Formatted text is checked twice:** `rich.js` rebuilds it from a list of allowed tags, and `FORMATTING` in `server.js` refuses anything else. To allow a new tag, change both.
- **Links must be `http` or `https`**, checked by `link()` on the server.
- **The content security policy blocks inline styles and scripts.** Setting `element.style` from code works. `style` attributes in parsed HTML are ignored, and `node.style` reads as empty for them.
- **Redrawing replaces the whole list.** Anything that takes typing must be kept in `composers` and have a `data-focus` key, so live updates don't lose text, focus or the cursor.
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

Check a change as different people with `/as/<name>`, in light and dark mode, and at phone width (360px). So far it has only been tested in Chromium.

## Committing

- Commit and push each finished change to `main`.
- `data/` holds the team's real tasks. It is ignored by git and must stay that way.
- Keep `README.md` about the page itself: labels, statuses, progress and permissions. Technical notes belong here. Update whichever one a change affects, in the same commit.
