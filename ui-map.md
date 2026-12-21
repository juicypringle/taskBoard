# UI map

Where each part of the page lives in the code. Find what you see on the page, then search for the names beside it. Names are used instead of line numbers, which go out of date.

`README.md` explains what each part means to the people using it. `CLAUDE.md` covers how the app works and the rules to keep.

- **Markup** is in `public/index.html`, or built in code with `h()` where it says so.
- **Code** is in `public/app.js` unless another file is named.
- **Styles** are in `public/style.css`.
- **Server** is in `server.js`.

## Layout

```text
.top                            stays at the top of the page
├─ #test-user                   only at /as/<name>
└─ header                       name, #search, #layout, Create Task

.shell
├─ .rail                        left side
│  ├─ .switch                   Team | Individual
│  ├─ #statuses                 All, and each status
│  └─ #private-note             Individual only
├─ main
│  ├─ #public-view              Team
│  │  ├─ .view                  filters, Group By, Sort By
│  │  ├─ #notice                can't reach the server
│  │  └─ #list                  drawn by render()
│  │     ├─ ul.tasks           List
│  │     │  └─ li.task          taskItem(), one cell for each column
│  │     ├─ ul.cards            Cards
│  │     │  └─ li.card          taskCard()
│  │     └─ .lanes              Board
│  │        └─ .lane            a heading, and .lane-tasks with ul.cards
│  └─ #private-view             Individual
│     └─ #private-list          drawn by render() in private.js
└─ .panel                       right side from 1680px, while a task is open. Otherwise takes no space
   ├─ #task-dialog              the open team task
   │  ├─ .task-head             taskHead(): .check, title, .controls, .meta
   │  ├─ .close                 X
   │  ├─ .task-body             taskBody()
   │  │  ├─ .details            Description, Resources
   │  │  ├─ .section            Labels
   │  │  ├─ .section            Progress
   │  │  └─ .section            Comments
   │  └─ #tip                   tooltip of the progress bar
   └─ #private-task-dialog      the open individual task, built the same way

Dialogs:   #dialog  #private-dialog  #who  #approve  #source
Floating:  #menu  #assignees  #reactions  #toast, which move into the open dialog
Template:  #editor
```

## Page and navigation

| On the page | Markup | Code | Styles |
|---|---|---|---|
| "Testing as Maya" bar | `#test-user` | `testUser` | `#test-user` |
| Bar at the top | `.top` | | `.top`, `--top` is its height |
| Team / Individual switch | `.switch`, `#show-public`, `#show-private` | `showList()`, `isPrivate()` | `.switch` |
| Search box | `#search` | `matches()` decides what is found, `render()` shows it | `.top #search` |
| Statuses and their counts | `#tab-all`, `#tab-todo` and so on | `STATUSES`, `render()`, click handlers under "start" | `.rail`, `#statuses` |
| Mine, Unclaimed, High Priority | `#mine`, `#unclaimed`, `#high` | `passes()`, `drawFilters()`, click handlers under "start" | `.chip` |
| Project and Claimed By filters | `#filter-project`, `#filter-person` | `offer()`, `passes()`, `drawFilters()` | `.filters`, `.select` |
| Clear filters | `#clear-filters` | `clearFilters()` | `#clear-filters` |
| Group By | `#group` | `GROUPS`, `groupedTasks()`, `savePreferences()` | `.view` |
| Dragging the statuses | `#statuses` | `createReorder()` in `ui.js`, `applyPreferences()` | `.lifted` is the copy that follows the pointer, `.gap` is where it would land, and the dots are in `#statuses a::after` |
| Sort By | `#sort` | `SORTS`, `taskList()`, `savePreferences()` | `.view` |
| List, Cards and Board | `#layout` | `layouts`, `applyPreferences()`, `savePreferences()` | `#layout` |
| Create Task button | `#new` | `openForm()` | `.top .primary` |
| Connection error | `#notice` | `notice()`, called by `load()` | `#notice` |

## Team list

| On the page | Code | Styles |
|---|---|---|
| All tasks, in one or two columns | `stacked()`, `wide` | `.columns` |
| Rows or cards | `taskList()` | `.tasks`, `.cards` |
| The board and its columns | `lanes()`, `keepLanes()` | `.lanes`, `.lane`, `.lane-tasks`, `main:has(.lanes)` |
| A status and its heading | `statusSection()`, `statusTitle()` | `h2.status`, `section` |
| Status colors | `data-status` on the element | `[data-status]` sets `--status` |
| Group headings, like a project name | `groupItems()`, `groupedTasks()` | `h3` |
| Completed tasks at the end, when not grouped by status | `splitCompleted()`, `groupedSections()`, `groupedLanes()` | `h2.status` |
| "Nothing to do" box, when the status chosen on the left has no tasks | `empty()`, with the text in `STATUSES` | `.empty` |
| Highlight on a task that just moved | `follow()`, `arrived` | `.arrived` |

## Team task

Everything here is built in code. `taskItem()` draws a task in the list and `taskCard()` one on a card, both with `taskElement()`. `taskHead()` and `taskBody()` draw the open one, in `#task-dialog`. Both use the same checkbox, labels and buttons.

| On the page | Code | Styles | Server |
|---|---|---|---|
| Task in the list, and its columns | `taskItem()` | `.task`, and `.mark`, `.tick`, `.title`, `.in-project`, `.in-ticket`, `.talk`, `.who` for each column | |
| Task on a card | `taskCard()` | `.card`, `.card-top`, `.card-title`, `.excerpt`, `.card-end` | |
| Priority arrows | `priorityMark()`, `priorityLabel()`, and `priorityIcon()` in `ui.js` | `.priority` | |
| Status dot, when a list has several statuses | `mixed` in `taskItem()` | `.dot` | |
| Open task, beside the list or in a window | `openTask()`, `taskWindow`, `taskHead()`, `taskBody()`, and `createTaskWindow()` in `ui.js` | `.panel`, `.task-dialog`, `.task-head`, `.task-body` | |
| Closing it: X, clicking outside, Escape | `createTaskWindow()` and `onPressOutside()` in `ui.js` | `.close` | |
| Checkbox | `checkbox()`, `checkable()`, then `act()` | `.check`, `.checkable`, `.done` | `complete`, `reopen` in `ACTIONS` |
| Title in the list | `titleButton()` | `.title` | |
| Priority, status and claimer under the title of an open task | `taskHead()` | `.meta`, `.person` | |
| For admins, the arrow beside Claim, and the claimer's name as a menu, in the list and the open task | `ownerOrAssign()`, `assignButton()`, `people()`, `fillAssignees()`; its popover is `#assignees` | `.assign`, `.split`, `.options` | `assign` in `ACTIONS`, `knownUser()` |
| Speech bubble with a count, in the list | `commentToggle()`, `showComments()` | `.icon`, `.comment-toggle` | |
| Status menu, opened from the [progress bar](#progress-bar) | `taskActions()`, `fillMenu()`, `actionLabel()`; its popover is `#menu` | `.menu`, `.apart` for the line in it | `ACTIONS`, `act()` |
| Claim button, or the claimer's name beside a person icon | `owner()`, `person()`, `personInList()`, and `fitNames()` for the width of the column | `.owner`, `.claim`, `.person`, `.mine` | `claim` in `ACTIONS` |
| Parts of an open task, and the names above Description and Resources | `section()` | `.section` | |
| Description | `taskDetails()`, `richText()` in `rich.js` | `.details`, `.boxed`, `.rich` | |
| When it was created and updated | `stamp()`, `updatedStamp()`, `lastUpdate()` | `.stamps` | `save()` |
| Resources and their × | `taskDetails()`, `resourcePill()`, `resourceTitle()`, `removeResource()` | `.resources`, `.resource`, `.remove` | `removeResource()` |
| + button and its link box, which stays open until Done | `toggleResourceForm()`, `resourceForm()`, `closeResourceForms()` | `.add`, `.resource-form` | `addResource()` |
| Pencil beside the X, to edit | `manageButtons()`, `openForm()` | `.controls`, `.edit` | `PATCH` in `handle()`, `requireEditor()` |
| Red trash can, and its confirmation | `manageButtons()`, `remove()`, `confirmingDelete`, `forgetDelete()` | `.controls`, `.delete` | `remove()`, `requireManager()` |

### Labels

`label()` makes a plain label and `pill()` makes one that is a link. The arrow on links comes from `a.pill::after`. All share `.pill`. `taskLabels()` lists the ones in the open task. `taskItem()` and `taskCard()` show a few of them.

| Label | Code | Styles |
|---|---|---|
| Needs Approval, Approved | `approvalPill()` when open, `approvalLabel()` in the list and on cards | `.waiting`, `.approved` |
| Project | `taskLabels()`, `projectLabel()` | `.project` |
| Ticket, in the list and on cards | `ticketLabel()`, `ticketOf()`, `ticketId()` | `.ticket` |
| Resources, in the open task and the form | `resourcePill()`, `resourceTitle()` | `.resources` |

### Progress bar

| On the page | Code | Styles |
|---|---|---|
| The bar. Its steps are the same size, unless the next one's name needs more | `timeline()` | `.timeline` |
| Which steps are shown, and their names | `currentSteps()`, `STEPS` | `.timeline li` |
| Where the task is now | `timeline()` | `.timeline [aria-current]` |
| Blinking next step | `nextStep()` | `.ahead`, `@keyframes blink` |
| Its menu. On a completed task, that of the Completed step | `taskActions()`, `fillMenu()`; its popover is `#menu` | `.timeline [aria-haspopup]`, `.menu` |
| Tooltip with who and when, or what is next | `showTip()`, `tips`; its element is `#tip` | `#tip` |

### Comments

| On the page | Code | Styles | Server |
|---|---|---|---|
| All conversations | `discussion()` | `.comments`, `.thread` | |
| One comment, or "Comment deleted" | `commentBody()` | `.comment`, `.comment-head`, `.deleted` | |
| Replies and the lines joining them | `replies()`, `MAX_DEPTH` | `.branches` | |
| Box for a new comment or a reply | `commentWriter()`, `writer()` | `.composer`, `.send` | `comment()` |
| Box for editing a comment | `commentEditor()`, `writer()` | `.composer`, `.send` | `changeComment()` |
| Reply, Edit and Delete | `commentActions()` | `.comment-actions`, `button.text`, `.sure` | `changeComment()` |
| Reactions and their picker | `commentActions()`, `react()`, `EMOJIS`; the picker is `#reactions` | `.reaction`, `.add-reaction`, `#reactions` | `changeComment()` |

## Individual list

All of the code is in `public/private.js`, inside `createPrivateList()` unless marked *top*. None of it uses the server. Its form elements have ids starting with `private-`, and `$('title')` there means `#private-title`.

| On the page | Markup | Code | Styles |
|---|---|---|---|
| Note and Create Task button | `#private-note`, `#private-new` | `openForm()`, and `showList()` in `app.js` | `#private-note`, `.top .primary` |
| The list, its order and the folded Completed section | `#private-list` | `render()`, `rows()`, `heading()` | `.fold`, `#private-view` |
| Task in the list | in code | `row()` | `.task`, shared with Team |
| Open task | `#private-task-dialog` | `taskWindow`, `taskHead()`, `taskBody()` | `.task-dialog`, shared with Team |
| Status label | in code | `statusPill()`, `STATUSES` *top* | `.status-pill` |
| ⋮ menu | in code | `menuToggle()`, `MOVES` *top*, `move()` | `.more`, `.menu` |
| Which task's ⋮ shows | `<html>` | `data-pointing`, under "start" in `app.js` | `.change .icon` |
| "Every Monday at 9:00, next …" | in code | `repeats()`, `describe()` *top*, `nextReset()` *top* | `.repeats` |
| Description, Edit and Delete | in code | `taskBody()`, `remove()` | `.private-details` |
| Form | `#private-dialog`, `#private-form` | `openForm()`, `closeUnchanged()`, the `submit` handler | `dialog`, `#private-form` |
| Recurring part of the form | `#private-recurring`, `#private-schedule` | `showSchedule()`, `fillSchedule()`, `chosenSchedule()`, `readSchedule()` *top* | `.recurring`, `#private-schedule` |
| Weekday buttons | `#private-weekdays`, filled in code | `weekdays` | `#private-weekdays` |
| Returning to To-Do on time | nothing | `resetIfDue()` *top*, `checkSchedules()`, and `cron.js` | |

## Dialogs

| Dialog | Markup | Code | Styles |
|---|---|---|---|
| Create or edit a team task | `#dialog`, `#form`, fields `#f-…` | `openForm()`, `FIELDS`, the `submit` handler | `dialog`, `.pair`, `.radios` |
| Resources, and the box for adding one | `#f-resources`, `#f-resource`, `#f-resource-add` | `resourceList`, `addFormLink()`, `drawFormLinks()`, `readLink()` | `.resource`, `.resource-form` |
| Assign To, for admins, and the × that clears it | `#assignee-field`, `#f-assignee`, `#f-assignee-clear` | `people()`, `openForm()`, the `submit` handler. `giveTo()` in `server.js` | `.title-row` |
| Its unfinished draft, and Clear | `#clear` | `saveDraft()`, `restoreDraft()`, `resetForm()` | `#clear` |
| Its error message | `#form-error` | the `submit` handler. The server's own messages come from `clean` in `server.js` | `.form-error` |
| Project suggestions | `#f-project` | `createSuggestions()` in `ui.js` | `.options` |
| "Who's claiming?" | `#who`, `#who-form` | `askName()`, `setMe()` | `#who` |
| "Has this been approved?" | `#approve` | `askApproved()` | `#approve` |
| "Is there a source of approval?" | `#source`, `#source-form` | `askSource()` | `#source` |

## Shared controls

| Control | Code | Styles | Used by |
|---|---|---|---|
| Building any element | `h()` in `ui.js` | | Everything |
| Popovers | `createPopover()` in `ui.js` | `.popover` | Progress bar, ⋮ menus, reactions, dropdowns |
| Dropdowns | `createSelect()` in `ui.js` | `.select`, `.options` | Filters, Group By, Sort By, both forms |
| Where a task opens, and the list scrolling beside it | `createTaskWindow()`, `beside`, `keepPlace()` in `ui.js` | `.panel`, `.task-dialog` | Both lists |
| Clicking outside a window | `onPressOutside()` in `ui.js` | | Open tasks, both forms |
| Text editor and its toolbar | `createEditor()` in `rich.js`, from the `#editor` template | `.editor`, `.toolbar`, `.link-row`, `.editor-box` | Descriptions, comments |
| Showing formatted text | `richText()` in `rich.js` | `.rich` | Descriptions, comments |
| Message at the bottom, with Undo | `toast()`, `placeToast()`; its element is `#toast` | `#toast` | Both lists |
| Scroll bars, and their fading | the `scroll` listener and `restoreScroll()` in `ui.js` | `::-webkit-scrollbar`, `--bar`, `.scrolling` near the top of `style.css` | Everything that scrolls |
| Colors | | `:root` at the top of `style.css` | Everything |
| Wide and narrow layouts | `beside` in `ui.js`, `wide` in `app.js` | "screen sizes" at the end of `style.css` | Everything |

## Changes that touch several places

| To change | Look at |
|---|---|
| A field on team tasks | `#form` in `index.html`. `FIELDS`, `openForm()`, the `submit` handler, `matches()`, and `taskLabels()` or `taskDetails()` in `app.js`. `clean` in `server.js`. `seed.js`, `examples/tasks/` and the format table in `CLAUDE.md`. Drafts are saved under the names in `FIELDS` |
| A field on individual tasks | `#private-form` in `index.html`. `upgrade()`, `openForm()`, `formState()`, the `submit` handler, and `row()` or `taskBody()` in `private.js` |
| A team status | `#statuses` in `index.html`. `STATUSES`, which sets the order until someone changes it, `taskActions()`, `currentSteps()`, `nextStep()` and `render()` in `app.js`. `STATUSES` and `ACTIONS` in `server.js`. Its color and `[data-status]` in `style.css` |
| An individual status | `#private-status` in `index.html`. `STATUSES` and `MOVES` in `private.js`. Its color and `[data-status]` in `style.css` |
| A preference | `DEFAULTS`, `applyPreferences()` and `savePreferences()` in `app.js`. `cleanPreferences()` in `server.js` |
| A way to group or sort | `#group` or `#sort` in `index.html`. `GROUPS` or `SORTS` in both `app.js` and `server.js` |
| An action on team tasks | `ACTIONS`, `FORWARD`, and `nextStep()` or `taskActions()` in `app.js`. `ACTIONS` and `act()` in `server.js`. `STEPS` and `currentSteps()` in `app.js` if it shows in the progress bar |
| Who can do something | `requireEditor()`, `requireManager()`, `changeComment()`, or `own` and `gives` in `ACTIONS`, in `server.js`. `canEdit()`, `canManage()`, `canUnclaim()` and `ownerOrAssign()` in `app.js` only hide buttons |
| Priorities | `PRIORITIES` in both `app.js` and `private.js`, `#f-priority` and `#private-priority` in `index.html`, `clean.priority` in `server.js`, `priorityIcon()` in `ui.js`, and `.priority` in `style.css` |
| A view | `#layout` in `index.html`. `taskList()`, `render()` and `applyPreferences()` in `app.js`. `LAYOUTS` in `server.js` |
| How a task looks | `.task`, `.title`, `.change` and `.task-dialog` are shared by both lists, and `.title` by cards too, so check Team in every view and Individual, in the list and opened |
| `--chosen` and `--chosen-bg` | Used for whatever is selected: the switch, the status, filters, dropdown choices, the open task, toolbar buttons and your own reactions |
