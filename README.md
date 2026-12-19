# Civ Tasks

A small web page where a team keeps its shared tasks: who has claimed what, what is waiting for approval, and what is done. Changes show up for everyone straight away, without refreshing.

It needs only [Node.js](https://nodejs.org) 20 or newer. There is nothing to install, no build step, and no outside scripts, styles or fonts.

![The To-Do tab, listing tasks with their labels](docs/list.png)

## Contents

- [Running it](#running-it)
- [Using the page](#using-the-page)
- [Labels](#labels)
- [Statuses](#statuses)
- [Approval](#approval)
- [Progress bar](#progress-bar)
- [Who can do what](#who-can-do-what)
- [Comments](#comments)
- [Data and code](#data-and-code)

## Running it

| Command | What it does |
|---|---|
| `npm start` | Runs the page at http://localhost:3000, for this computer only |
| `HOST=0.0.0.0 ADMINS=Maya,Sam npm start` | Lets the team reach it on your network, with two admins |
| `npm run dev` | Adds [test users](#test-users), with `Admin` as the admin |
| `npm run seed` | Adds sample tasks, or resets them. Stop the server first, then start it again |
| `npm run seed -- --clear` | Removes the sample tasks |

Settings are environment variables:

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to let other computers connect |
| `ADMINS` | none | First names of the admins, separated by commas |
| `DATA_DIR` | `data/tasks` | Where tasks are saved |
| `JIRA_BASE_URL` | none | For example `https://acme.atlassian.net`. Lets people type `ABC-123` instead of a full link |
| `TEST_USERS` | off | `1` turns on test users |

> **There is no login.** People type their first name once and the page trusts it. Keep it on an internal network or VPN. See [Who can do what](#who-can-do-what).

## Using the page

- **New task** opens a form. Fields marked `*` are required. Clicking outside the form closes it but keeps what you typed, in your browser, until you add the task or press **Clear**.
- **Click a task** to open it and see its description, resources, labels and progress.
- **CLAIM** puts your name on a task. The **⋮** menu has the other status changes.
- **Search** looks through every status at once: titles, descriptions, people, projects, tickets, labels, links and comments.
- **Group by** project, priority, claimer, ticket or status. Grouping by status shows every tab on one page.
- **Sort by** priority, last updated or date created.

When you change a task's status, the page follows it to its new tab. Most changes can be undone from the message that appears.

## Labels

Labels are the rounded pills on each task. **A label with a ↗ arrow is a link** and opens in a new tab.

| Label | Color | Meaning |
|---|---|---|
| `HIGH` | Red | High priority |
| `MEDIUM` | Yellow | Medium priority |
| `LOW` | Gray outline | Low priority |
| `NEEDS APPROVAL` | Purple | Requires approval and doesn't have it yet |
| `APPROVED` | Green | Approved. With an arrow, it links to where the approval was given |
| Project, like `BILLING` | Gray | The project the task belongs to |
| Ticket, like `CIV-142` | Blue | The Jira ticket |
| `OP PLAN` | Orange | The operation plan |
| A number, or a page name | Teal | Resource links: a count on a closed task, the links themselves on an open one |

The box at the top right of a task shows who has claimed it:

| Box | Meaning |
|---|---|
| Purple dotted outline, `CLAIM` | Nobody has it. Click to claim it |
| Solid purple, with a name | You have it |
| Plain outline, with a name | Someone else has it |

## Statuses

Each status is a tab.

| Status | Meaning | Ways out |
|---|---|---|
| **To-Do** | Not started. May or may not be claimed | **Mark In-Progress**, once claimed |
| **Needs Approval** | Claimed, but waiting for approval | **Mark Approved**, which returns it to To-Do, ready to start |
| **In-Progress** | Being worked on | **Put On Hold**, or tick the checkbox to complete it |
| **On-Hold** | Started, then paused | **Resume** |
| **Completed** | Finished | **Reopen**, or untick the checkbox |

```mermaid
flowchart LR
  T[To-Do] -->|Claim, needs approval| A[Needs Approval]
  A -->|Mark Approved| T
  T -->|Mark In-Progress| P[In-Progress]
  P -->|Put On Hold| H[On-Hold]
  H -->|Resume| P
  P -->|Complete| C[Completed]
  C -->|Reopen| P
```

- Claiming a task doesn't start it. It stays in To-Do until someone marks it In-Progress.
- Unclaiming always returns a task to To-Do. It keeps its approval if it has one.

## Approval

Approval is given somewhere else, and recorded here. Choose **Requires Approval** when creating or editing a task.

- Claiming a task that needs approval asks whether it has been approved. If not, it goes to **Needs Approval**.
- **Mark Approved** asks for an optional link to where the approval was given.
- A claimed task can't be started, resumed or completed until it is approved.
- **Remove Approval** sends a claimed task back to Needs Approval, whatever its status was, including Completed.
- An unclaimed task stays in To-Do even if it needs approval.

## Progress bar

![An open task with its progress bar](docs/task.png)

| Look | Meaning |
|---|---|
| Solid purple | Steps that have happened. The last one is where the task is now |
| Blinking purple outline | What the task is waiting for next |

Hover over a finished step to see who did it and when. The usual path is:

**Created → Claimed → Approved** (if needed) **→ In-Progress → Completed**

| Next step | Waiting for |
|---|---|
| Needs Claimed | Someone to claim it |
| Needs Claimed and Approval | Someone to claim it, and approval |
| Pending Approval | Approval |
| Pending Start | Someone to mark it In-Progress |
| Pending Resume | Someone to take it off hold |
| Pending Completion | The work to be finished |

Going backwards removes the steps it undid. A task that is claimed and then unclaimed goes back to just **Created**. **On Hold** appears only while a task is on hold, and taking ownership adds another **Claimed** step. The full history is still saved with the task.

## Who can do what

| Action | Anyone | Claimer | Creator | Admin |
|---|:-:|:-:|:-:|:-:|
| Create, claim, comment, react | ✓ | ✓ | ✓ | ✓ |
| Start, hold, resume, complete, reopen | ✓ | ✓ | ✓ | ✓ |
| Mark approved, remove approval | ✓ | ✓ | ✓ | ✓ |
| Add a resource link | ✓ | ✓ | ✓ | ✓ |
| Take ownership of someone else's task | ✓ | – | ✓ | ✓ |
| Unclaim | – | ✓ | – | ✓ |
| Edit or delete the task | – | – | ✓ | ✓ |
| Remove a resource link | – | – | ✓ | ✓ |
| Edit or delete a comment | – | – | – | ✓ |

- Whoever wrote a comment can also edit and delete it. A task's creator has no say over other people's comments.
- Only the person who made a change can undo it.
- The server checks these rules, as well as the page hiding the buttons.

**These rules guide people rather than secure anything.** Without a login, anyone can enter someone else's name, including an admin's, and two people with the same first name count as one. To add real sign-in, replace `currentUser` in `server.js`.

### Test users

With `npm run dev`, opening `/as/maya` makes that browser tab act as Maya. Any name works, so you can put two people side by side. `/as/admin` is the admin. These addresses return a 404 under `npm start`.

## Comments

- Comments and descriptions can have bold, italics, underline, strikethrough, lists and links. Ctrl or Cmd + Enter sends a comment.
- You can reply to any comment, including replies.
- Deleting a comment that has replies leaves "Comment deleted" in its place, so the replies still make sense.
- React with 👍 ❤️ 😂 🎉 👀 ✅ 🙏 🚀 🤔 👎. Click a reaction again to take it back.

## Data and code

Each task is one JSON file, `data/tasks/<task id>.json`. The `data` folder is not part of this repository, so **back it up separately**.

| File | What's in it |
|---|---|
| `server.js` | The server: the workflow, the permissions and the API |
| `store.js` | Loading, saving and deleting tasks. To keep tasks in a bucket, this is the only file to change |
| `seed.js` | The sample tasks |
| `public/app.js` | The page |
| `public/rich.js` | Formatted text: the editor, and cleaning what is pasted or shown |
| `public/ui.js` | Dropdowns, menus and suggestions |
| `public/style.css` | Styles, with every color at the top |

The server reads all tasks when it starts and keeps them in memory, so run only one copy at a time.
