# UI map

Where each part of the page lives in the code. Find what you see on the page, then search for the names beside it. Names are used instead of line numbers, which go out of date.

`README.md` explains what each part means to the people using it. `CLAUDE.md` covers how the app works and the rules to keep.

- **Markup** is in `public/index.html`, or built in code with `h()` where it says so.
- **Code** is in `public/app.js` unless another file is named.
- **Styles** are in `public/style.css`.
- **Server** is in `server.js`.

## Layout

```text
#test-user                      only at /as/<name>
main
├─ .switch                      Team | Individual
├─ #public-view                 Team
│  ├─ #search
│  ├─ .view                     Group By, Sort By
│  ├─ .bar                      status tabs, Create Task
│  ├─ #notice                   can't reach the server
│  └─ #list                     drawn by render()
│     └─ .board, or one status, or search results
│        └─ li.task             taskItem()
│           ├─ .main
│           │  ├─ .check       checkbox
│           │  ├─ .row         .title, .controls, .pills when closed
│           │  ├─ .details     Description, Resources    (open)
│           │  └─ .section     Labels                    (open)
│           ├─ .about          Progress, Edit, Delete    (open)
│           └─ .section        Comments                  (open)
└─ #private-view                Individual
   ├─ .private-bar              note, Create Task
   └─ #private-list             drawn by render() in private.js

Dialogs:   #dialog  #private-dialog  #who  #approve  #source
Floating:  #menu  #reactions  #tip  #toast
Template:  #editor
```

## Page and navigation

| On the page | Markup | Code | Styles |
|---|---|---|---|
| "Testing as Maya" bar | `#test-user` | `testUser` | `#test-user` |
| Team / Individual switch | `.switch`, `#show-public`, `#show-private` | `showList()`, `isPrivate()` | `.switch` |
| Search box | `#search` | `matches()` decides what is found, `render()` shows it | `input` |
| Group By | `#group` | `GROUPS`, `groupedTasks()`, `choose()` | `.view` |
| Sort By | `#sort` | `SORTS`, `taskList()`, `choose()` | `.view` |
| Status tabs and their counts | `#tab-all`, `#tab-todo` and so on | `STATUSES`, `render()`, click handlers under "start" | `.bar`, `nav a` |
| Create Task button | `#new` | `openForm()` | `.bar button`, `.primary` |
| Connection error | `#notice` | `notice()`, called by `load()` | `#notice` |

## Team list

| On the page | Code | Styles |
|---|---|---|
| All statuses, in one or two columns | `board()`, `wide` | `.board`, `.columns` |
| A status and its heading | `statusSection()`, `statusTitle()` | `h2`, `section` |
| Folded Completed section | `board()`, `showCompleted` | `.fold` |
| Group headings, like a project name | `groupedTasks()` | `h3` |
| "Nothing to do" boxes | `empty()`, with the text in `STATUSES` | `.empty` |
| Highlight on a task that just moved | `follow()`, `arrived` | `.arrived` |

## Team task

Everything here is built in code, starting from `taskItem()`.

| On the page | Code | Styles | Server |
|---|---|---|---|
| Whole task, open or closed | `taskItem()`, `toggleExpanded()`, `expanded` | `.task`, `.main`, `.row`, `.open` | |
| Checkbox | `check` in `taskItem()`, then `act()` | `.check`, `.checkable`, `.done` | `complete`, `reopen` in `ACTIONS` |
| Title and one-line summary | `title` in `taskItem()` | `.title`, `.summary` | |
| Speech bubble with a count | `commentToggle()`, `showComments()` | `.icon`, `.comment-toggle` | |
| ⋮ menu | `menuToggle()`, `fillMenu()`, `statusActions()`, `actionLabel()`; its popover is `#menu` | `.more`, `.menu` | `ACTIONS`, `act()` |
| CLAIM button, or the claimer's name | `owner` in `taskItem()` | `.owner`, `.claim`, `.mine` | `claim` in `ACTIONS` |
| Name beside each part of an open task | `section()` | `.section` | |
| Description | `taskDetails()`, `richText()` in `rich.js` | `.details`, `.boxed`, `.rich` | |
| Resource links and their × | `taskDetails()`, `resourceTitle()`, `removeResource()` | `.resources`, `.resource`, `.remove` | `removeResource()` |
| + button and its link box | `toggleResourceForm()`, `resourceForm()`, `closeResourceForms()` | `.add`, `.resource-form` | `addResource()` |
| Edit | `taskAbout()`, `openForm()` | `.about`, `.actions` | `PATCH` in `handle()`, `requireEditor()` |
| Delete, and its confirmation | `taskAbout()`, `remove()`, `confirmingDelete` | `.about`, `.danger` | `remove()`, `requireManager()` |

### Labels

`label()` makes a plain label and `pill()` makes one that is a link. The arrow on links comes from `a.pill::after`. All share `.pill`.

| Label | Code | Styles |
|---|---|---|
| High, Medium, Low | `PRIORITIES`, `priorityOf()`, `title` in `taskItem()` | `.high`, `.medium`, `.low` |
| Needs Approval, Approved | `approvalPill()` | `.waiting`, `.approved` |
| Project | `pills` in `taskItem()` | `.project` |
| Ticket | `pills` in `taskItem()`, `jiraId()` | `.jira` |
| Op Plan | `pills` in `taskItem()` | `.plan` |

### Progress bar

| On the page | Code | Styles |
|---|---|---|
| The bar | `timeline()` | `.timeline`, `.many` when there are over 10 steps |
| Which steps are shown, and their names | `currentSteps()`, `STEPS` | `.timeline li` |
| Blinking next step | `nextStep()` | `.ahead`, `@keyframes blink` |
| Tooltip with who and when | `showTip()`, `tips`; its element is `#tip` | `#tip` |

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
| Note and Create Task button | `.private-bar`, `#private-new` | `openForm()` | `.private-bar` |
| The list, its order and the folded Completed section | `#private-list` | `render()`, `rows()`, `heading()` | `.fold`, `#private-view` |
| One task | in code | `row()`, `toggle()` | `.task`, shared with Team |
| Status label | in code | `row()`, `STATUSES` *top* | `.todo`, `.in-progress`, `.on-hold`, `.completed` |
| ⋮ menu | in code | `menuToggle()`, `MOVES` *top*, `move()` | `.more`, `.menu` |
| "Every Monday at 9:00, next …" | in code | `repeats()`, `describe()` *top*, `nextReset()` *top* | `.repeats` |
| Description, Edit and Delete | in code | `details()`, `remove()` | `.private-details` |
| Form | `#private-dialog`, `#private-form` | `openForm()`, `closeUnchanged()`, the `submit` handler | `dialog`, `#private-form` |
| Recurring part of the form | `#private-recurring`, `#private-schedule` | `showSchedule()`, `fillSchedule()`, `chosenSchedule()`, `readSchedule()` *top* | `.recurring`, `#private-schedule` |
| Weekday buttons | `#private-weekdays`, filled in code | `weekdays` | `#private-weekdays` |
| Returning to To-Do on time | nothing | `resetIfDue()` *top*, `checkSchedules()`, and `cron.js` | |

## Dialogs

| Dialog | Markup | Code | Styles |
|---|---|---|---|
| Create or edit a team task | `#dialog`, `#form`, fields `#f-…` | `openForm()`, `FIELDS`, the `submit` handler | `dialog`, `.pair`, `.radios` |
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
| Popovers | `createPopover()` in `ui.js` | `.popover` | ⋮ menus, reactions, dropdowns |
| Dropdowns | `createSelect()` in `ui.js` | `.select`, `.options` | Group By, Sort By, both forms |
| Clicking outside a dialog | `onPressOutside()` in `ui.js` | | Both forms |
| Text editor and its toolbar | `createEditor()` in `rich.js`, from the `#editor` template | `.editor`, `.toolbar`, `.link-row`, `.editor-box` | Descriptions, comments |
| Showing formatted text | `richText()` in `rich.js` | `.rich` | Descriptions, comments |
| Message at the bottom, with Undo | `toast()`; its element is `#toast` | `#toast` | Both lists |
| Colors, light and dark | | `:root` at the top of `style.css` | Everything |
| Phone and narrow layouts | | `@media` at the end of `style.css`, and a few beside the parts they change | Everything |

## Changes that touch several places

| To change | Look at |
|---|---|
| A field on team tasks | `#form` in `index.html`. `FIELDS`, `openForm()`, the `submit` handler, `matches()`, and `taskItem()` or `taskDetails()` in `app.js`. `clean` in `server.js`. `seed.js`, `examples/tasks/` and the format table in `CLAUDE.md`. Drafts are saved in the order of `FIELDS`, so changing it can misplace a draft someone already has |
| A field on individual tasks | `#private-form` in `index.html`. `upgrade()`, `openForm()`, `formState()`, the `submit` handler, and `row()` or `details()` in `private.js` |
| A team status | The tab in `index.html`. `STATUSES`, `statusActions()`, `currentSteps()`, `nextStep()` and `board()`, which expects exactly four besides Completed, in `app.js`. `STATUSES` and `ACTIONS` in `server.js` |
| An individual status | `#private-status` in `index.html`. `STATUSES` and `MOVES` in `private.js`. Its label in `style.css` |
| An action in the team ⋮ menu | `ACTIONS` and `statusActions()` in `app.js`. `ACTIONS` and `act()` in `server.js`. `STEPS` and `currentSteps()` in `app.js` if it shows in the progress bar |
| Who can do something | `requireEditor()`, `requireManager()`, `changeComment()`, or `own` in `ACTIONS`, in `server.js`. `canEdit()`, `canManage()` and `canUnclaim()` in `app.js` only hide buttons |
| Priorities | `PRIORITIES` in both `app.js` and `private.js`, `#f-priority` and `#private-priority` in `index.html`, `clean.priority` in `server.js`, and the label styles |
| How a task looks | `.task`, `.row`, `.title` and `.controls` are shared by both lists, so check Team and Individual |
| `--waiting` and `--waiting-bg` | Used for Needs Approval, and also for whatever is selected: the switch, dropdown choices, toolbar buttons and your own reactions |
