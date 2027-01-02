# Projects (goal 19)

A list of projects, and one project with four views: Next step, List, Board, Dates. The next small step stays at the top, with Start and I'm stuck.

## The list

Each project shows its next step and progress in words ("5 of 12 steps") on the wooden bar. A project on hold sits under Resting. Put to rest and Wake keep every task.

"+ New" is the same primary button as on Calendar and Habits. It opens the name field. An empty list says one useful sentence and offers "+ New".

## One project

The last view is remembered on this device. Next step, List, Board and Dates all keep the next small step at the top.

List is the tasks, then Quick add, then the project notes so an old page still opens. Quick add with a day sets `do_on` in the same write as the task. The first press keeps an open send (id, title, day, project) with the draft for this account and tab. A retry looks that id up: no row sends again; the same row with the same words is saved; the same row with new words is changed; a row changed elsewhere is left, and Add as a new task is offered.

Board columns: To do, Doing now, Waiting for, Done. A card moves by drag, by its Move menu, or by the arrow keys. On a finger, Drag starts at once and the title starts after a long press. A swipe on the card still scrolls. The drop uses the place under the finger. A save uses the version it saw. Another tab gets a clear message, and a failed save puts the card back. Waiting for can name who or what. An unchanged Waiting for field is not saved again.

Dates say planned and due in different words, by week, with weekdays ("Friday"). A task with no day sits under "No day yet". Tomorrow sets `do_on` and never `due_at`. Must be done by uses the shared day picker and sets `due_at`. An old planned day reads "was planned for …" and "left over". Only a passed deadline is said as past: "the date was Friday".

## Data

Migration `20261226110000_projects-hold.sql` adds `notes.resting_at` and `tasks.waiting_for`. Undo renames those columns and keeps the rows. `do_on` was already on tasks. Old projects and tasks keep working.

The owner comes from the session. Account b never reads or changes account a's rows.
