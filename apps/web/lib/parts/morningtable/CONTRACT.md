# Morning Table

Both public switches must equal `1`. An approved human session posts JSON to
`/api/flow/morningtable` with `x-tempo-session: 1` and browserZone. Denials
are empty 404s. The joining server supplies an ordered deck of 3–12 characters.
Only names and zero-based picks cross the client boundary.

* Read without an id restores today's table or offers Start. No read generates
  words. Start opens one table per person and local date. The first insert wins,
  including its three distinct picks. Default seats are three consecutive
  entries starting at the UTC day number of that calendar date modulo deck size.
* Only the foreground tap sequence requests next. Reload, hiding the document
  and another tab never take over. Continue is explicit. Commands after opening
  use Table Talk ids and revisions, including pause, resume, write and end.
  Table Talk owns turn selection, claims, interruption, help and the budget
  (six turns, 25 cents). A write clears only the matching acknowledged draft.
  Retrying unchanged words uses the same messageId.
* After approval, emergency words return only `{help}`, even for a missing
  or foreign id. The client shows the same fixed text offline. Table Talk
  ends an owned talk by id even after midnight or a change of seats.
* Use the saved clock, then the browser clock. Read open_day, open_tasks and morning_table_links,
  using Today's own lists and order. Only task ids,
  titles, times and completion go into quoted plan data. No other context
  beyond the seated character and this talk. Empty, finished and unreadable
  plans have separate replies and require no generation.
* The latest character may suggest one task id. At the end check it against
  today's open list again. Otherwise show the first eligible task and credit
  plan order. Opening the task rechecks the id and navigates without editing.
  No proposal, room membership or plan change is made.
* A separate revision store is necessary because Table Talk storage requires
  real room agents. It retains the talk and suggested id, never the plan.
  Account deletion cascades. Only one open or paused talk can exist across
  all zones. An earlier talk can be ended but cannot resume on a new date.

Before ordering or counting, leave a task out if any shared medicine check flags its words, fails or reaches a reading limit. Check the original and normalized, joined text of the title and all loaded details, including notes, checklists, blocks, parents, parts, repeats and project or list names. Leave the whole linked task family out silently, as if it were absent. Recheck before sharing the plan, accepting an answer or showing or opening a step. Use the next eligible task in plan order or the ordinary empty or finished line. Check the owner’s project and follow up to 16 parent links from the task and each other repeat, even through archived tasks. A cycle, a longer chain or an unreadable link excludes the task. A first repeat and a name-based project without a page can still qualify. A failed read stops generation. Keep the person’s own words intact in the talk and on screen, but keep references to excluded tasks out of model input. Emergency help still comes first.
