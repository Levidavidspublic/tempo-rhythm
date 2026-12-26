# Cloud rows: sign up, brain dump, habits, rooms

Rows 24, 25, 26 and 28 of `docs/contracts/week-28-dec.md`. The drawing is [cloud-rows.html](cloud-rows.html). It is a drawing, not product code. The look comes from [tempo.html](tempo.html).

Open it as `?s=signup&v=email&state=error&t=dark`. The list of `v` and `state` is at the top of the file. Under 700 wide it draws the phone.

Rule above all: the look changes, what a screen can do does not. Paths below start at `apps/web/`. Walk numbers are lines in `scripts/walk/`.
**EXTRAPOLATED** = my guess, not seen in the code or the plan. The Mobbin pages were not seen: looking meant saving a picture. I used the plan's own words.

## Shared parts needed from row 23
- Button in three weights: filled, quiet, words only. One filled per screen.
- One field: sunken well, label above, hint below. Also select, big box, tick box.
- Row: ring or face, two lines, one action at the end. Open row = raised card.
- Tabs of three words, fold, menu (the @ list), dialog (from the bottom on the phone).
- Empty: metronome, one sentence, one button. Loading: still bars. Error: wooden edge, words, a way on.
- Wooden bar with a stop (routine, timer, goal progress, waiting).
- `components/flow/ProposalCard.tsx` is in no row, but row 25 needs a quiet Accept in it. Please put it in row 23 or 25.
- The red menu count in `tempo.html` measures 4.19 by day. Here it is `#9E2C22`, which passes.

## Row 24: sign up and wait
**The row's file list is too short.** The code screen and the waiting screen live in `app/sign-in/**` and `app/sign-up/**`. Please add both.

What exists, and where it goes:
- `app/sign-up/page.tsx`, `SignInForm.tsx`: email, code button, links → `email`, `signin`.
- `app/sign-in/verify/page.tsx`: code, new code, other email → `code`.
- `app/sign-in/page.tsx:29-96`: waiting, paused, welcome back → `waiting`, `welcome`.
- `approval/WaitingForApproval.tsx`: older waiting screen with a name field → `waitname`.
- `auth/AgentSignIn.tsx` → `agent`. `flow/Auth.tsx:16-38`: your name → `name`.
- `approval/AdminApprovals.tsx`: old admin list, not drawn (rows 31, 35).

Looks like HTML now:
- `components/auth/SignInForm.tsx:406`, `:453`: narrow box, plain input.
- `components/auth/AgentSignIn.tsx:48`, `:94`: a second box with a second filled button.
- `components/flow/Auth.tsx:205-213`: bare line and button.
- `components/approval/WaitingForApproval.tsx:43`: outlined box, small centred text.
- `app/sign-up/page.tsx:22-29`: a spinner.

To build:
- Paste: `verify/page.tsx:114-115` cuts "418 206" at six signs, so it fails. Keep digits only. Keep one field `#otp-code`; the walk types in it.
- `waitname` says "a person approves". The app's own words name the owner (`lib/i18n.ts:544`). Keep the app's words.

Walk, `access.ts`: 345 admin signs in, 359 stranger signs up, 367 refused everywhere, 391 gets in by itself, 404 pre-approved, 453 declined stays out, 469 too many tries, 530 wrong password, 538 agent signs in, 682 no code for the agent.

**EXTRAPOLATED:** the metronome says the sentence beside the question. The wooden bar with three stops, with words from both waiting screens; check that "No email is sent when that happens" is true for the beta. A quiet email button while the agent form is open. My words: "Your day is as you left it.", "You are in. One question, then your day.", "What you wrote is still here."

## Row 25: brain dump
What exists, and where it goes (`components/flow/Capture.tsx`):
- Box, sort, review, keep as a note (511-600) → `box`. Help instead of sort → `help`.
- Cards, tick, accept, edit, reject, left as it is → `cards`. Phone: under the box. Desktop: beside it.
- From before, earlier decisions, undo → `before`. One line, one task → `lines`.
- Not drawn, must stay: "This is a lot at once…", the held and stale sort notes, "Clear the box" (takes the place of "Keep only these in the box").

Looks like HTML now:
- `Capture.tsx:516`: plain box, with controls scattered under it. `:279`, `:579`: browser tick boxes.
- `Capture.tsx:260` and `ProposalCard.tsx:319`: every card has a filled button, and so does the list.
- `Capture.tsx:34`, `:642`, `ProposalCard.tsx:141`, `:172`, `:179`: dates as 2026-12-28.

To build: only the open card is raised. "Save and accept" is then filled and "Accept 3" is quiet. The open card must keep its typed words. Accept, Edit and Reject stay visible on closed rows, because the walk presses them there.

Walk, `capture.ts`: 63 cards, nothing saved. 85 reload. 102 accept. 126 and 156 undo, edit, reject. 208 steps. 312-330 help. 448 already there. 505, 684, 879 from before. 645, 670, 733, 787, 922 open card keeps its words.

**EXTRAPOLATED:** dates in words. Box left and cards right on desktop. "Save this" and "Not saved yet. It waits for your yes." show only on the open card; closed rows keep them for screen readers. "Sorted. Your cards are below." stays because the walk reads it, though on desktop they are beside.

## Row 26: habits, goals, routines, focus
What exists, and where it goes:
- `components/habits/Habits.tsx`, `HabitAction.tsx`, `HabitForm.tsx`, `History.tsx` → `today`, `timer`, `one`, `keep`, `week`, `progress`, `new`, `habit`, `dayedit`.
- `components/flow/Life.tsx` → `goals`, `goal`, `goalprogress`, `routines`, `routine`, `focus`, `running`, `movement`.
- `HabitsScreen.tsx`, `HabitSheet.tsx`, `ScreenStates.tsx`, `UndoToast.tsx`, `HabitEnergySuggestions.tsx`: the old Convex screen, not drawn.
- Not drawn, must stay: the choice of exercise and its start and end, and breathwork. Same layout as `movement`.

Looks like HTML now:
- `Life.tsx:52`: form above the list. `:102`, `:211`: outlined tiles, not rows. `:33`, `:218`: browser progress bars.
- `Life.tsx:113`, `:233`, `:395`: empty with no next step. `:226`, `:400`: raw dates. `:335`: browser pop-up.
- `Habits.tsx:79`: 42 boxed buttons. `:97`: raw date in the title. `:335`: bare error. `:339`: one grey bar.

Where I left `tempo.html` for the code's own words: "Start" not "Go on", "3 days a week" not "1 of 3 this week", "Done" with no time. Today's ring is blue, because the row says no red.

Walk, `habits.ts`: 40 amounts, timer, views, smaller day. 397, 620 midnight. 441, 502 larger goal. 538, 642, 670 small day. 586 unchanged save.
**No walk step guards goals, routines or focus.** Whoever builds this row should add them first.

**EXTRAPOLATED:** groups "Active" and "Completed". The open goal beside its list. The wooden bar. My words: "2 of 5 done", "Press a day to change it.", "A new one", "Edit", "First:", "no target day", "Too much today?" (from `tempo.html`).

## Row 28: rooms, and Needs your yes
What exists, and where it goes (`components/rooms/`):
- `RoomView.tsx`, `RoomComposer.tsx` → `room`, `talk`, `mention`. `RoomBrief.tsx` → `about`, `brief`.
- `AgentSetup.tsx` → `setup`, `add`. `RoomList.tsx` → `list`, `new`.
- `ApprovalCard.tsx`, `NeedsYou.tsx` → the card in `room`, and `yes`. Exact input: `&open=1`.

Looks like HTML, or shows raw text now:
- `RoomView.tsx:182`: after a yes or no it shows "Approved · @conductor · paper append" and then JSON. It comes from `insforge/migrations/20261225110000_rooms-agent-apps.sql:94-98`. Turn it into words on screen only. Keep "Approved · @conductor" and "Declined · @conductor": the walk reads them (152, 524).
- `ApprovalCard.tsx:70-87`: can fall back to raw input. `:126`: box with a coloured edge.
- `RoomView.tsx:155`: a box around your messages. `flow/areas/rooms.css:111-118`: outlined boxes.
- `RoomBrief.tsx:113`: a card inside a fold. `RoomComposer.tsx:106`: plain box.
- `RoomList.tsx:180`, `AgentSetup.tsx:112`, `:123`: browser tick boxes. `RoomView.tsx:146`, `NeedsYou.tsx:58`: bare "nothing" lines.

To build: keep the four values of a change word for word (118-129). Shared brief stays a fold. Agent rows stay visible at 390 (80, 184). Stop stays reachable.

Walk, `rooms.ts`: 31 brief, 59 roles, 97 exact change, 147 yes and no, 177 other account, 201 and 239 two tabs, 273 no code in answers, 293 and 567 stop, 319 and 346 no double send, 502 receipt in both tabs.

**EXTRAPOLATED:** the word "agent" after the handle. Round face = person, square wooden stamp = agent. Your own words stay on the left. While something waits, Approve is filled and Send is quiet. In the list only the first waiting card is raised and filled. On the phone a room opens at its end.
