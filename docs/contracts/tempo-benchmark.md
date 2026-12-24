# Tempo benchmark: Thymer first, then Notion

**AMIT, 24 December:** use Thymer as a benchmark and compare it with Tempo. Clean room: "A button does this. Tempo should do this, because it's the closest match."

## Rules

- Write down what a person can do and what happens. Then write Tempo's line in our own words. Then build from Tempo's line only.
- No reverse engineering. No reading of their code, network traffic or files. No copied text, names, art, icons, colours, layouts or measured sizes. No pictures of their screens in this repo.
- The one who clicks through the product does not write the code for that line.
- **UNKNOWN:** Thymer's terms could not be read from here. The supervising chat reads them before it signs in or clicks. If they forbid this use, only the public documents below count.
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
