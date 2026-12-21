# Civ Tasks

A small web page where a team keeps its shared tasks: who has claimed what, what is waiting for approval, and what is done. Everyone also has an individual to-do list that only they can see. Changes to shared tasks show up for everyone straight away, without refreshing.

![Tasks grouped by status, two by two, with the completed ones folded away](docs/list.png)

## Contents

- [Using the page](#using-the-page)
- [Individual tasks](#individual-tasks)
- [Labels](#labels)
- [Statuses](#statuses)
- [Approval](#approval)
- [Progress bar](#progress-bar)
- [Who can do what](#who-can-do-what)
- [Comments](#comments)

## Using the page

- **Team** and **Individual**, at the top, switch between the team's tasks and your own [individual tasks](#individual-tasks). Everything else here is about the team's.
- **Create Task** opens a form. Fields marked `*` are required. Clicking outside the form closes it but keeps what you typed, in your browser, until you add the task or press **Clear**.
- **Click a task** to open it in a window with its description, resources, labels, progress and comments. Close it with the **X**, by clicking outside it, or with Escape. A comment you haven't sent is still there when you open the task again, until you refresh the page.
- **CLAIM** puts your name on a task. The **⋮** menu has the other status changes.
- **Search** looks through every status at once: titles, descriptions, people, projects, tickets, labels, links and comments.
- **Group By** starts as **Status**, which shows every status at once: two by two in a wide window, or one below another in a narrower one. **Completed** is folded away at the bottom until you click it. You can also group by project, priority, claimer or ticket, or choose **None**, to see one status at a time.
- **The tabs** show a single status. **All** brings back every status at once, the same as **Group By: Status**.
- **Sort By** priority, last updated or date created. **Default** sorts by priority too, but lists claimed tasks before unclaimed ones in To-Do.

When you change a task's status, the page follows it to its new place. Most changes can be undone from the message that appears.

## Individual tasks

![The individual list, with the completed tasks folded away](docs/individual.png)

**Individual** is a simple list of your own, without claiming, approval, projects, progress or comments. The most urgent tasks are first, and then the newest.

- **Create Task** asks for a title and, if you like, a description with formatting, a priority and a status. Priorities look the same as on the [team's tasks](#labels).
- **Recurring** puts a task back in To-Do on a schedule, whatever its status is at that time: every day, week, month or year at a time you choose, or a [custom schedule](#custom-schedules). The task always shows when that is next.
- If the page is closed at that time, the task is back in To-Do when you next open it.
- **Click a task** to open it, where you can read its whole description, edit it or delete it.
- **The label on the right** is the task's status, and **the ⋮ menu** beside it changes it:

  | Status | Color | Menu |
  |---|---|---|
  | `TO-DO` | Gray | **Start**, **On-Hold**, **Completed** |
  | `IN-PROGRESS` | Blue | **Stop**, which returns it to To-Do, **On-Hold**, **Completed** |
  | `ON-HOLD` | Orange | **Resume**, **Stop**, **Completed** |
  | `COMPLETED` | Green | **Retask**, which returns it to To-Do |

- **Tick a task** to complete it. Completed tasks are folded away at the bottom until you click there. Unticking one returns it to To-Do.
- Moving and deleting can be undone from the message that appears.
- Nobody else on the team can see your individual tasks, not even admins, because they never leave your browser.
- For the same reason they don't follow you to another browser or computer, and clearing the browser's data deletes them. Anyone using the same browser profile can see them.

### Custom schedules

**Custom** takes a schedule written like cron, in your computer's time zone. It has five parts: minute, hour, day of the month, month and day of the week.

| Schedule | Meaning |
|---|---|
| `0 9 * * 1-5` | 9:00 on weekdays |
| `*/30 8-17 * * *` | Every half hour from 8:00 to 17:30 |
| `0 9 1,15 * *` | 9:00 on the 1st and the 15th |
| `0 17 L * *` | 17:00 on the last day of the month |
| `0 9 1 JAN,APR,JUL,OCT *` | 9:00 on the first day of each quarter |

- `*` means every, `-` is a range, `,` makes a list and `/` is a step. Weekdays count from 0, Sunday, and can be names, like `MON`.
- If both the day of the month and the day of the week are set, either one is enough, as in cron.
- A month without the chosen day, like the 31st, is skipped. Use `L` for the last day.

## Labels

Labels are the rounded pills on each task. **A label with a ↗ arrow is a link** and opens in a new tab. The list shows all of a task's labels, and so does the task when you open it.

| Label | Color | Meaning |
|---|---|---|
| `HIGH` | Red | High priority |
| `MEDIUM` | Yellow | Medium priority |
| `LOW` | Gray outline | Low priority |
| `NEEDS APPROVAL` | Purple | Requires approval and doesn't have it yet |
| `APPROVED` | Green | Approved. With an arrow, it links to where the approval was given |
| Project, like `PIZZAMAN` | Gray | The project the task belongs to |
| Ticket, like `CIV-142` | Blue | The Jira ticket |
| `OP PLAN` | Orange | The operation plan |
| A page name | Teal | A resource link |

The box on the right of a task shows who has claimed it:

| Box | Meaning |
|---|---|
| Purple dotted outline, `CLAIM` | Nobody has it. Click to claim it |
| Solid purple, with a name | You have it |
| Plain outline, with a name | Someone else has it |

## Statuses

Each status has its own tab, and its own section under **All**.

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
| Edit the task, remove a resource link | – | ✓ | ✓ | ✓ |
| Delete the task | – | – | ✓ | ✓ |
| Edit or delete a comment | – | – | – | ✓ |

- Whoever wrote a comment can also edit and delete it. A task's creator has no say over other people's comments.
- Only the person who made a change can undo it.
- Admins are chosen by whoever runs the page.

**There is no login.** You type your first name once and the page trusts it, so these rules guide people rather than secure anything. Anyone could enter someone else's name, including an admin's, and two people with the same first name count as one.

## Comments

- Comments are part of the open task. The speech bubble on a task shows how many there are. Click it to go straight to them, and again to write one.
- Comments and descriptions can have bold, italics, underline, strikethrough, lists and links. Ctrl or Cmd + Enter sends a comment.
- You can reply to any comment, including replies.
- Deleting a comment that has replies leaves "Comment deleted" in its place, so the replies still make sense.
- React with 👍 ❤️ 😂 🎉 👀 ✅ 🙏 🚀 🤔 👎. Click a reaction again to take it back.

---

Setup, settings and how the code works are in [CLAUDE.md](CLAUDE.md).
