# Today, the look

Today as in the approved drawing `docs/contracts/look/tempo.html`. Built on `wave4/tempo-today-look`, on the shared parts. Awaiting independent review. No operation, table or migration changed.

## Where things are

| File | What |
|---|---|
| `components/flow/Today.tsx` | The page: the coach's word, three things, the day, the rest. And the small day |
| `components/flow/Plan.tsx` | `useDay` (mood, ideas, small day; Plan uses it too), `SmallSteps`, the block editor |
| `components/today/rule.ts` | Where everything stands on the rule. No screen, no clock of its own |
| `components/today/DayRule.tsx` | The rule on the screen, and moving a block |
| `components/today/coach-word.ts` | The coach's one or two sentences. No model is asked |
| `components/today/three.ts` | Which three things, and that they keep their place |
| `components/today/TaskLine.tsx`, `MoodPick.tsx`, `use-message.ts` | A task row and its ink stroke, the five feelings, whether a message waits |

### The rule in another day view

```tsx
<DayRule day="2026-12-27" cal={calendar(zone)} items={items} open={(item) => …} move={(item, startsAtMs) => …} />
```

`items` are `RuleItem`s: id, title, start and end as instants, `kind`, `status`. Without `move` nothing can be moved. `inParts` gives morning, afternoon and evening; by default that is so below 1180 pixels.

## The bar

| Bar | How it works now | Checked by |
|---|---|---|
| B1 | One or two sentences with a reason: the small day, the running timer, all done (it counts what was really done: "You did it." for one), an idea that waits, what is on now, the free time before the next thing, the mood, the next task. With nothing: "What’s one small step?" | `wave-today-look`: ten scenes, each at most two sentences |
| B2 | Rows with thin lines. The first unfinished one is open: its step, Start, "I'm stuck". The step is the saved one, else the next item of its checklist, else a plain one. "2 more" opens the rest. What was added in the last ten minutes stays in sight as "just added" | same file, in a browser |
| B3 | Below | same file, and the walk |
| B4 | One filled button: Start. With no task it is "Add task". The feeling is one small button with five words in it. The small day shows one thing and one step; "Pick another small thing" shows the other two. Under it: "The coach left you a message" (only when one opens: `reachFocus` in `Reach.tsx` decides for the line and for the card), "A reminder is waiting", "1 more thing is waiting", and "Show the full day" | same file, and the walk |
| B5 | All there, below the three things or beside them | the walk's older steps |
| B6 | One stroke on each line of the title, drawn once when it is ticked. The rows keep their places. Reduced motion shows it without drawing it | same file |
| B7 | A grey shape until the day is read, on Today and on Plan. Then the small day or the full one. Today loads 20.6 KB more at 1280 and 20.4 KB more at 390 than before, with what the merged wave brought | same file |
| B8 | Below | same file, and the walk |

**B3, the rule.** A card starts at its time and is as long as its time. A very short one needs room for its words, so its card is taller; the blue line on the wood then still shows the true length. Of things at the same time at most two have a card, never on each other: side by side when both names can be read in half the width, else under each other, on low cards when each name fits beside its time. The rest is behind "+1 more": a list with name, time, the editor and Move. Each keeps its own blue line on the wood. The rule begins an hour before the page was opened, and it does not jump at the next hour. What ended before that is under "Earlier today". Pressing a block opens its editor with Finish, Skip, Reopen and Remove. An event opens the calendar, as before. To move: drag the handle by quarter hours, or press it (or Enter) and type a time. Escape lets go without a move, and so does letting go outside the rule: the block goes back and the page says "Not moved. You let go outside the day." In "Earlier today" and behind "+1 more" the handle only opens the time. The new time comes from the ruler under the top of the card; between two rulers the nearer edge counts, and free time without a ruler counts on from it. A typed time stays on the same side of a clock change as the block, and an unchanged one keeps its instant. While a move is being saved the block stays under the hand; as soon as the saved times are read again, only they count. All places come from instants, so days of 23 and 25 hours are right.

**B8.** S1: `range`, an operation that was there, reads the day on the screen's clock when the plan has another one. The first step then shows on a small day too. S2: a walk step moves a block by keyboard with two zones. A small day waits while a form is open, also when the answer to a low mood comes late, and says so.

## Together with the menu

- **One paper.** From 940 pixels of page (not of window) Today has two sheets, as in the drawing. The left one is the menu's own paper, made less wide; it lies still and the page scrolls on it. The day is the other. Below that, with the coach open for example, and on a small day, Today lies on the menu's paper like every screen. `useOneColumn` counts the same 940.
- **The feeling** goes into the place that the page's head keeps for it (`day-slot` in `Zen.tsx`). It stands beside the date, or under it when both do not fit. It can never lie on it.
- **Any font.** The date, the headings of the day and the sentence about a drag are as high as their letters, so a fallback font does not stick out of its line. The tests run in four font families.
- **Large letters on a narrow rule.** When a name has no room beside its time, the time stands under it and the card is as high as both; what follows moves down. Below 12 em the hours are "10" instead of "10:00". The gutter has one number, in `today.css`; `DayRule.tsx` reads it from the wood.
- **The habits answer has one door**, `goodJournal` in `Habits.tsx`. An answer that is not good is refused whole.
- **What the lifted card shows is what is saved.** Each move and each scroll draws the new time at once; letting go only takes what was drawn. While a hand has a card the day stays as it was drawn, and the browser may not use the ruler as its scroll anchor.
- **While a card is lifted** a pill says its time over the visible page: at the bottom, or at the top when the hand is low. It and the word about a refused move lie in the page's own grid row (`Float`), so they always end above the dock. Escape ends the lift wherever the focus is.
- **The time form** hangs on the lower edge of the page under 720 pixels, else beside the handle, always whole. It names its card.
- **The height of a card** is read from a real copy of it, once for each size and kind of letters. The card and the copy take their words from one function (`saysOf`), so "tomorrow 0:00" counts too.
- **A refused time** is said where the person is: after a drag at the bottom above the dock, for eight seconds; from the time form inside the form, until the next try or until it closes. About another tab both have Reload. No word floats longer than eight seconds.
- **What is said about a drag** stands in the room of the hint: above the rule, and on a phone under its first part.
- **One list that fails** says so in its own place (`Safe.tsx` round messages and habits, and a check of the answer in `Habits.tsx`). The rest of Today stays.

## What moved

| Before | Now |
|---|---|
| Mood 1 to 5 | "Feeling okay": very low, low, okay, good, very good |
| "1 or 2 keeps it small. 3 to 5 shows the full plan." and the other lines about it | the same in words, inside that button; beside it when a form is open or the mood could not be read |
| "Next up" | the first of "Three things today" |
| "Start this step", "Close" | "Start". The new step takes the place of the old one, so there is nothing to close |
| chips: minutes, energy, project; description | minutes in the row, the description under the step. Energy and project behind the feeling button |
| "Steady" and "Resting" under the metronome | gone from the page. The drawing says it, and "Steady" is still in the bar at the top |
| "Agenda", a block opened Plan | "Your day", a block opens its editor here. "Plan my day" is beside the heading |
| "Drag Move up or down by 15 minutes, or tap to choose a time." | "Drag ⇕ by 15 minutes, or tap it to choose a time." |
| "Planned" on a block | said to a screen reader. On the screen a block has a word only when it is now, over, done or skipped |
| "Intention", "Energy" as sections | behind the feeling button. In practice, which has no feelings, behind "About today" |
| "Tasks" | "Three things today", "2 more". On a phone the heading is only for a screen reader, as the drawing has none there |
| Quick add in a frame with a label and a button | one line to write on, "Add task" at its end. The label is for a screen reader |
| on a phone: Brain dump and Focus above the day, "Earlier today" and "Drag …" above the rule | below it, so the day begins sooner. The hint stands under the first part of the day |
| "Later" | "Left over from before". New beside "Bring to today": Tomorrow, No date, Let it go |
| "Three main things", with Suggest my day | "Ideas for your day". Plan keeps the old heading |
| "Three small things", "Pick any one. It’s fine to stop there." | "One small thing", "It’s fine to stop there." With the others open it is the old sentence |
| a small day hid messages and new tasks | said in words, see B4 |

New: "Earlier today", "Show the full day", "Back to the small day".

## Checks

On the code of this branch with the wave merged in: lint, typecheck, the four scans, `wave-today` and `wave-today-look` (72 pass) exit 0. The walk of `today,capture` at 1280 and 390: 94 pass, exit 0. The walk of `parts`: exit 0. An earlier state of the branch passed the whole test command (5624 pass, 0 fail) and `review.browser.ts` (10 pass).

## Choices

- "Show the full day" does not change the feeling, because the person did not say it changed. It lasts until the page is loaded again. To keep it, there would have to be an operation.
- The filled buttons in the coach's message and in the ideas are quiet on Today only, in `today.css`.
- Morning, afternoon and evening: something belongs where it begins. When the morning runs over noon, only what shares a moment with it stays in the morning.
- The rule makes nine hours fit at 1366 by 768. A longer day scrolls inside its own sheet.
