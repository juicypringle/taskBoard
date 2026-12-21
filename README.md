# Civ Tasks

A small web page where a team keeps its shared tasks: who has claimed what, what is waiting for approval, and what is done. Everyone also has an individual to-do list that only they can see. Changes to shared tasks show up for everyone straight away, without refreshing.

![Tasks grouped by status, with the statuses on the left and filters above](docs/list.png)

## Contents

- [Using the page](#using-the-page)
- [Individual tasks](#individual-tasks)
- [Labels](#labels)
- [Resources](#resources)
- [Statuses](#statuses)
- [Approval](#approval)
- [Progress bar](#progress-bar)
- [Who can do what](#who-can-do-what)
- [Comments](#comments)

## Using the page

### Views

**List**, **Cards** and **Board**, at the top right, show the same tasks in different ways:

| View | Good for |
|---|---|
| **List** | Seeing the most tasks at once, one line each |
| **Cards** | Reading: each card has the whole title and the start of the description |
| **Board** | Seeing where work stands: a column for each status, side by side |

![The board, with a column for each status](docs/board.png)

- The columns of the board follow **Group By**, so it can also have one for each project, priority, person or ticket. **None** isn't offered there.
- Each column of the board scrolls on its own. If they don't all fit, scroll sideways.
- When you choose one status on the left, the board shows its tasks as cards, as there is only one column.
- The filters, sorting and search work the same in every view, and so do the buttons on each task.

![The same tasks as cards](docs/cards.png)

### Finding and changing tasks

- **Team** and **Individual**, at the top left, switch between the team's tasks and your own [individual tasks](#individual-tasks). Everything else here is about the team's.
- **Create Task** opens a form. Fields marked `*` are required. Clicking outside the form closes it but keeps what you typed, in your browser, until you add the task or press **Clear**.
- **Click a task** to open it, with its description, resources, labels, progress and comments. On a wide screen the list makes room and it opens beside it, so you can click from one task to the next. On others it opens in a window. Close it with the **X** or Escape, or by clicking outside the window. Beside the **X** are a pencil to edit it and a red trash can to delete it, which asks once more first. Only those who [can do that](#who-can-do-what) see them. A comment you haven't sent is still there when you open the task again, until you refresh the page.
- **Claim** puts your name on a task. To move it along, open it and use its [progress bar](#progress-bar). In the list you can only claim a task, or tick it to complete it.
- **Search** looks through every status at once: titles, descriptions, people, projects, tickets, labels, links and comments.
- **The statuses on the left** show one status at a time. **All** shows every task.
- **Filters** narrow down what is shown, and the numbers on the left. **Mine**, **Unclaimed** and **High Priority** are one click, and you can also choose a **Project** or who a task is **Claimed By**. They are cleared when you refresh the page.
- **Group By** starts as **Status**. You can also group by project, priority, claimer or ticket, or choose **None**. A colored dot then shows each task's [status](#statuses), with its name on cards. Completed tasks always have their own section, or column on the board. When you don't group by status, it is at the end.
- **Sort By** starts as **Priority**, with the newest first within each priority. You can also sort by last updated or date created: **↓** puts the newest first, and **↑** the oldest.
- **Drag a status** on the left to change the order they are in, there and in the list. Hold it anywhere and it lifts out to follow the pointer, and an outline shows where it will land. Escape puts it back. Alt with the up or down arrow does the same.

The view, the order of the statuses, **Group By** and **Sort By** are your own. They are saved under your name, so they are the same on any computer once you have given it.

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
  | `To-Do` | Gray | **Start**, **On-Hold**, **Completed** |
  | `In-Progress` | Cyan | **Stop**, which returns it to To-Do, **On-Hold**, **Completed** |
  | `On-Hold` | Orange | **Resume**, **Stop**, **Completed** |
  | `Completed` | Green | **Retask**, which returns it to To-Do |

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

The arrows at the start of a task are its priority:

| Arrows | Priority |
|---|---|
| Three, red | High |
| Two, white | Medium |
| One, gray | Low |

Labels come in three kinds, so you can tell them apart without reading them:

- **Gray** is a fact, like the project.
- **Outlined with a ↗ arrow** is a link, and opens in a new tab.
- **Colored** says where the task stands.

The list shows the project, the ticket, and whether a task has been approved or still needs to be. Open the task to see all of its [resources](#resources).

| Label | Look | Meaning |
|---|---|---|
| `Needs Approval` | Yellow | Requires approval and doesn't have it yet |
| `Approved` | Green | Approved. With an arrow, it links to where the approval was given |
| Project, like `PIZZAMAN` | Gray | The project the task belongs to |
| Ticket, like `CIV-142` | Outlined | A resource that is a Jira ticket. The list shows the first one a task has |
| A page or site name | Outlined | Any other resource |

The end of a task, or the bottom of a card, shows who has claimed it:

| Look | Meaning |
|---|---|
| `Claim`, with a dashed outline | Nobody has it. Click to claim it. Admins also have an arrow beside it, to [give it to someone](#assigning-tasks) |
| A name in blue, beside a person icon | You have it |
| A name in gray, beside a person icon | Someone else has it |

An open task shows the same under its title. For admins the name has an arrow and is a menu, to [give the task to someone else](#assigning-tasks). Under its description is when it was created and by whom, and the same for its last update if there has been one. An update is a change to what the task says or its links: anything in its form, or a resource added or removed. Its progress, claimer, approval and comments don't count. Older tasks may not say who updated them.

## Resources

Resources are the links that belong to a task: Jira tickets, operation plans, wiki pages or anything else. They are all in one list, in the open task and in its form.

- **To add some**, open the task and click **+**. Paste a link and choose **Add**, or press Enter. The box stays open for the next one, until you choose **Done**.
- **To remove one**, click the **×** at its end. There is no need to edit the task, and it can be undone from the message that appears.
- The form for creating or editing a task works the same way.
- A link to a Jira ticket is shown as its ID. The first one is the task's ticket in the list and in **Group By**.

## Statuses

Each status has its own place on the left, and a section under **All**.

| Status | Color | Meaning | Ways out |
|---|---|---|---|
| **To-Do** | Gray | Not started. May or may not be claimed | **Start**, which also claims it if nobody has |
| **In-Progress** | Cyan | Being worked on | **Put On Hold**, or **Complete**, which is the same as ticking the checkbox |
| **Needs Approval** | Yellow | Waiting for approval, whether or not anyone has claimed it | **Mark Approved**, which moves it to To-Do, ready to start |
| **On-Hold** | Orange | Started, then paused | **Resume** |
| **Completed** | Green | Finished | **Reopen**, or untick the checkbox |

```mermaid
flowchart LR
  N([Requires Approval]) --> A[Needs Approval]
  A -->|Mark Approved| T[To-Do]
  T -->|Start| P[In-Progress]
  P -->|Put On Hold| H[On-Hold]
  H -->|Resume| P
  P -->|Complete| C[Completed]
  C -->|Reopen| P
  P & H & C -->|Move to To-Do| T
```

- Claiming a task doesn't start it. It stays where it is until someone starts it.
- Starting a task nobody has claimed puts your name on it. If it still needs approval, it has to be approved first.
- **Move to To-Do** is in the menu of In-Progress, On-Hold and Completed. The task keeps its claimer and approval.
- Unclaiming returns a task to To-Do, or leaves it in Needs Approval if it isn't approved. It keeps its approval if it has one.

## Approval

Approval is given somewhere else, and recorded here. Choose **Requires Approval** when creating or editing a task.

- Every task that requires approval is in **Needs Approval** until it has it, from the moment it is created.
- Claiming one asks whether it has been approved. If so, it moves to To-Do.
- **Mark Approved** asks for an optional link to where the approval was given.
- A task can't be started, resumed or completed until it is approved.
- **Remove Approval** sends a task back to Needs Approval, whatever its status was, including Completed.

## Progress bar

![An open task with its progress bar](docs/task.png)

| Look | Meaning |
|---|---|
| Dark | Steps that have happened |
| Bright | Where the task is now |
| Blinking outline | The next step. Click it for a menu with that step first, and then the other changes, like moving the task back or taking ownership |

The bar is in the color of the task's [status](#statuses). Hover over a finished step to see who did it and when, or over the next one to see what the task is waiting for. The usual path is:

**Created → Claimed → Approved** (if needed) **→ In-Progress → Completed**

| Next step | Waiting for | What choosing it does |
|---|---|---|
| **Start** | Needs Claimed | Claims it for you and starts it. To only claim it, use **Claim** |
| **Claim** | Needs Claimed and Approval | Claims it, and asks whether it has been approved |
| **Mark Approved** | Pending Approval | Records the approval |
| **Start** | Pending Start | Moves it to In-Progress |
| **Next Step** | Pending Completion | There are several ways on, so the menu starts with **Complete** and **Put On Hold** |
| **Resume** | Pending Resume | Moves it back to In-Progress |

A completed task has no next step. Click **Completed** itself for a menu with **Reopen** and the other changes.

Going backwards removes the steps it undid. A task that is claimed and then unclaimed goes back to just **Created**. **On Hold** appears only while a task is on hold, and **Claimed** is only there once, for whoever has the task now. The full history is still saved with the task.

## Who can do what

| Action | Anyone | Claimer | Creator | Admin |
|---|:-:|:-:|:-:|:-:|
| Create, claim, comment, react | ✓ | ✓ | ✓ | ✓ |
| Start, hold, resume, complete, reopen, move to To-Do | ✓ | ✓ | ✓ | ✓ |
| Mark approved, remove approval | ✓ | ✓ | ✓ | ✓ |
| Add a resource | ✓ | ✓ | ✓ | ✓ |
| Take ownership of someone else's task | ✓ | – | ✓ | ✓ |
| Unclaim | – | ✓ | – | ✓ |
| Assign or reassign the task to someone | – | – | – | ✓ |
| Edit the task, remove a resource | – | ✓ | ✓ | ✓ |
| Delete the task | – | – | ✓ | ✓ |
| Edit or delete a comment | – | – | – | ✓ |

- Whoever wrote a comment can also edit and delete it. A task's creator has no say over other people's comments.
- Only the person who made a change can undo it.
- Admins are chosen by whoever runs the page.

**There is no login.** You type your first name once and the page trusts it, so these rules guide people rather than secure anything. Anyone could enter someone else's name, including an admin's, and two people with the same first name count as one.

### Assigning tasks

Only admins can give a task to someone else:

- **If nobody has it**, use the arrow beside **Claim**, in any view or in the open task.
- **If someone has it**, click their name and choose someone else. It works the same in the list and in the open task.
- **When creating or editing a task**, use **Assign To**, beside the title. Left blank, nobody has the task. The **×** in it clears it, which is the same as unclaiming the task.

The menu lists everyone who has opened the page and given their name, so people appear in it as they join. The progress bar says who assigned a task. A completed task has to be reopened first.

## Comments

- Comments are part of the open task. The speech bubble on a task in the list shows how many there are, if there are any. Click it to go straight to them.
- Comments and descriptions can have bold, italics, underline, strikethrough, lists and links. Ctrl or Cmd + Enter sends a comment.
- You can reply to any comment, including replies.
- Deleting a comment that has replies leaves "Comment deleted" in its place, so the replies still make sense.
- React with 👍 ❤️ 😂 🎉 👀 ✅ 🙏 🚀 🤔 👎. Click a reaction again to take it back.

---

Setup, settings and how the code works are in [CLAUDE.md](CLAUDE.md).
