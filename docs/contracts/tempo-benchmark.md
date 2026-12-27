# Tempo benchmark: Thymer first, then Notion

**AMIT, 24 December:** use Thymer as a benchmark and compare it with Tempo. Clean room: "A button does this. Tempo should do this, because it's the closest match."

## Rules

- Write down what a person can do and what happens. Then write Tempo's line in our own words. Then build from Tempo's line only.
- No reverse engineering. No reading of their code, network traffic or files. No copied text, names, art, icons, colours, layouts or measured sizes. No pictures of their screens in this repo.
- The one who clicks through the product does not write the code for that line.
- **UNKNOWN:** Thymer's terms. None were shown in the app or at its usual address on 24 December. If some turn up that forbid this use, only the public documents below count.
- State of each line: PASS (tried on the test link, saved row read back), FAIL, MISSING, or NOT WANTED with a reason.

## Thymer, from its public documents (read 24 December)

| # | Thymer: what a person can do | Tempo should | Goal | State |
|---|---|---|---|---|
| 1 | One page for each day, one key opens today | Daily page, opened with one key and from Today | 6 | not tried |
| 2 | Put a task on a day and it stays on its own page too. A tick in either place counts in both | Same | 2, 6 | not tried |
| 3 | The deadline and the day you plan to work on it are separate | Same: "by Friday" and "planned for today" in different words | 2 | half: both are stored, the words are poor |
| 4 | Unfinished tasks do not move by themselves | The evening wrap-up offers each one: tomorrow, later, let it go. No shame, no counts | 3 | not tried |
| 5 | Start a task anywhere in a page by typing a checkbox | Same, and it shows up in Tasks | 6 | MISSING until the new editor is merged |
| 6 | Mark a task as in progress, blocked, important, a question | Two marks at most: "doing now" and "waiting for". More is noise for our people (DECISION) | 2 | MISSING |
| 7 | Type a date in words, such as next monday | Same, in every box where a task is written | 1, 2 | brain dump only |
| 8 | Steps and notes fold away under a task | Same | 4, 6 | not tried |
| 9 | One list of all tasks: today, all, done. Each links to its page | Same | 2 | not tried |
| 10 | Two pages side by side. On a phone, one at a time | Same, and the coach can be the second one | 6 | MISSING, craft pass |
| 11 | Look at a page from a list without leaving the list | Same | 6 | MISSING |
| 12 | Focus mode hides everything but one page | Same, with the one small step on top | 4 | not tried |
| 13 | One box goes anywhere and runs any action | Same: go, make, ask the coach | all | half: it goes, it does not make |
| 14 | A group of pages can be a table, board, calendar or gallery | LATER. A plain list and a calendar are enough for the first testers (DECISION) | 6 | LATER |
| 15 | Links between pages, seen from both ends | Same | 6 | passed review in wave 1, not merged |
| 16 | A saved search that stays up to date inside a page | LATER | 6 | LATER |
| 17 | Works offline and syncs later | LATER. First: nothing typed is ever lost when the connection drops | 1 | not tried |
| 18 | Export everything at any time | Same, as Markdown | 6 | not tried |
| 19 | Your own AI, your own key, or a model on your machine | Goal 11 | 11 | wave 3 |
| 20 | Agents reach the notes through a command line and MCP | Tempo has an MCP route. An agent writes only after a yes | 8, 9 | not tried |

**Where Tempo must be better, because that is the product:** it speaks first, it plans the day, it makes one tiny step, it shrinks on a bad day, it remembers. Thymer's public pages show none of the first four. A line that makes Tempo busier without helping one of these is NOT WANTED.

## How it is tried

1. Amit signs in to his own Thymer account in his browser. The supervising chat sets up one sample week there (made-up tasks and pages), clicks through the 20 lines and corrects the table.
2. The same sample week goes into account `b` on Tempo's test link. The same 20 lines are tried at 390 and 1280.
3. Count for both: taps to finish, words to read, and whether anything was lost.
4. The five worst gaps that serve goals 1 to 8 become work. Not more than five at a time.
5. Notion the same way, pages only.

## Tried in Thymer, 24 December

A made-up sample week in Amit's own workspace, in Chrome on a computer. Seen again after a reload unless it says otherwise. The phone app, offline use, the command line and MCP were not tried.

- **Works, and quick:** lines 1 to 12, 15 and 16. One tick counted in all three places where a task was shown. Opening today takes one shortcut, a checkbox four keys, a peek from a list one key.
- **Partly:** 13 (going somewhere and doing something are two separate modes), 14 (board and gallery work, the table was seen before the reload, the calendar only in the menu), 18 (export found, not run).
- **From its documents only:** 17 and 20.
- **Missing there:** 19 (no place for a key was seen). A new day page cannot fill itself from a template. Habits count as tasks.
- **Would overwhelm our people:** the word "overdue" on a task that never had a deadline; important tasks that follow you to the top of every day page; many symbols and shortcuts to learn.

## The five gaps that become work

Tempo's lines, in our words. Not started before the new editor is merged. No new package.

| # | A person can | Proof |
|---|---|---|
| G1 | See one task on its page, in Tasks and on its day, and tick it anywhere | Tick in each of the three places in turn, reload, one row in the database, ticked in all three |
| G2 | Open a label, such as "mom", and see every open task with it, wherever it was written. The list keeps itself up to date | Add a task with the label on a page, it is in the list without a reload; tick it in the list, it is ticked on the page |
| G3 | Tell "by Friday" from "planned for today". Nothing is called late unless it had a deadline and the deadline has passed. Other unfinished tasks are "left over" | A task without a deadline from three days ago never shows "overdue" on any screen. `TaskViewsScreen.tsx` line 429 has the word today: check its rule |
| G4 | Look at a page from a list and close it again, and the list is where it was | Same scroll place and same filter after closing, at 390 and 1280, with keyboard and touch |
| G5 | Open today with one key, already filled in | The key works on every screen, never while typing in a box, and is listed in the menu |

- DECISION: G2 is a label list, not a search language. Line 16 (saved search) stays LATER.
- Line 6 stays at two marks and line 14 stays LATER.
- The lead gives them to branches by file, so that no file is in two rows. G3 first: it is small, and it is about shame.
