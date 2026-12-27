# New features, approved 27 December 15:46

Approved by the owner: the whole list and its order. This file is the contract. The facts about outside tools come from a study by reading only; nothing was tried. Each is marked CHECK FIRST where a crew must prove it before building on it.

**Read against the code by the lead, 27 December, 16:00.** What the code says otherwise is corrected in section 6, and section 6 wins over the tables. Row numbers 46 to 68 were free and stay.

## 1. The order

1. **Gate S, security.** No row below starts before gate S is green.
2. **Voice** (rows 46 to 48).
3. **Group 1, group 2, group 3, group 4**, in this order. Crews work side by side, but no crew starts a group while a row of the group before it, that it could take, is free.
4. **The phone app** gets the same features once gate S and rows 46 and 47 are done (row 66).

**Gate S is green when all of these are true, each with its proof in the log:**
- every open serious finding of the security look is repaired
- a reviewer who did not write the repair has tried to break it and failed
- all six areas were read again at the newest commit, with no new serious finding
- the outside scanner ran on that commit with nothing of medium weight or worse
- two accounts, A and B: B sees nothing of A, checked by running it

People on security repairs are not taken away for new rows. Work already running (polish, parts 1 to 3 for the live site, shells) goes on. Only dates, commits and numbers of findings go into this public repo, never what they are.

**Time:** voice, group 1 and group 2 aim to be done before the feature stop of 8 January. Group 3 may start earlier if they are done. What is not finished on 8 January waits for the second stage. The first testers do not wait for any row below.

## 2. Rules for every row

- **Tempo asks first.** The table in section 3 holds for every row.
- English only. The crisis path and the fixed medicine sentences stand above every row, also for spoken words.
- No streaks, scores, rankings, red marks or counts of what is late. No timer unless the person asks for one.
- One thing on a screen, stop anywhere, come back to the same place. Reduced motion stands still and still makes sense.
- The model never writes code that runs. It fills in checked data for parts that Tempo owns. Wrong data shows plain text, never a broken page.
- Text in a file, page or recording is information, never an order to the model.
- Every made thing links to the passage it came from. Without a passage it says "not from your source".
- All model, listening and voice use goes through the existing AI budget and its limits. Nobody buys, upgrades or opens an account.
- New packages: licence checked against MIT use, written in the pull request. Unclear licence: do not use it.
- Features only from other products. No words, art, layout or code of theirs.
- Every row is proved at 390 and 1280 wide, by keyboard alone, with a second account that sees nothing, and by a reviewer who did not write it. The tester on the desktop then tries it as a new person and writes the short guide text for it.
- The approved look applies: white and indigo, one big thing, no outlines, one lit button, nothing under 17 pixels.

## 3. What Tempo may do

| Alone | Prepares and asks | Never |
|---|---|---|
| Send messages the person switched on, inside quiet hours and the daily maximum | Any new task, event, page or memory | Pay, buy or move money |
| Read the person's own Tempo data | Moving anything in the day | Contact another person |
| Draft, sort, find a next step | A new repeating job or goal check-in | Delete for good |
| Offer a screen mode, and end it on time | Any write to an outside app | Diagnose, or advise on a dose |
| Slow down when ignored, pause a failing job | Reading a new source | Give itself more rights, or turn on screen view |

One line always says what, why and from where. What can't be undone says so before the yes.

## 4. The rows

If a number is taken, the lead renumbers and says so in the log. Size: S, M, L.

### Voice (crew C)

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 46 | Hear any answer or note read aloud in a good English voice | Pocket TTS as a private service beside the web app, two voices, saved clips, the browser's voice as fallback | Play an answer. Play it again: no new voice request. Stop the service: the browser's voice plays. From outside the server the service can't be reached | M |
| 47 | Tap, talk to the coach, and hear the answer | Record, turn speech into text with Whisper on DeepInfra, send it on the normal path, speak sentence by sentence, stop button | On an iPhone and an Android phone: tap, speak, see the words, hear the answer, press stop: silent at once. A crisis sentence takes the same path as when typed. The sound is not kept | M |
| 48 | Speak hands-free and talk over the coach | The old call moved off Convex, keeping how it handles interruptions, with the voice of row 46 | Speak while it talks: it stops and answers the new words. Use up the daily minutes: the call ends with a kind sentence | L |

CHECK FIRST for 46: speed and memory with at most 2 cores, one text and three at once, while the server does its other work. Weights: use the copy without voice cloning, pin the version, give the credit its licence asks for. Do not use the voices `cosette` and `jean` (not for commercial use). The service takes only text and a voice name from a fixed list, never a web address or a sound file. Goal for 47: first sound within 2.5 seconds on the middle of 20 tries; write down the real number.

### Group 1, small things that help every day

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 49 | Say "ask me Thursday if they replied" and forget it (crew A) | A new kind of message with a date and one line, counted inside the daily maximum | Set one five minutes ahead, close the tab: one message comes. "Not yet" offers a new date, "Done" closes it. Reload: no second one | S |
| 50 | Come back after days away to one small thing (crew A) | After five days: one task, "Keep the rest for later", "Show everything". Deadlines in the next 48 hours always show | 14 old tasks, away seven days: one task, no count, no "overdue". "Show everything" shows 14. Nothing changed in the database | S |
| 51 | Keep study cards that come back at the right time (crew B) | The cards that exist today, moved out of `Explore.tsx`, a fixed schedule in plain code (SM-2), one card on a screen | Two cards, "Again" and "I knew it". Reload: the ratings stay. Test clock one day on: the right card shows | M |
| 52 | Bring in a PDF or Word file (crew B) | Files with real text. Says what was read. Keeps the page of each passage | 12 pages: "12 of 12 pages". Ask about page 9: the source says page 9. A scan without text: a clear sentence, nothing made up. A book over the limit says where it stopped (`chunkText` cuts silently today). A true delete removes the text and its pieces | M |

### Group 2, the executive function agent

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 53 | Press "I'm late" and get a day that still works (crew A) | Fixed events stay, movable blocks get a proposal, a message to copy. Asks for travel time, never guesses | One event, three blocks, 30 minutes late: before and after show. Accept, reload, Undo: the old day is back | M |
| 54 | Have goals that always have one next step (crew A) | One step of 15 minutes or less, a weekly check-in, three active goals at most | "Renew passport": accept the step, it is on Today. Finish it: the next one is proposed, not saved. Skip two check-ins: they come less often | M |
| 55 | See a screen that fits the moment (crew A) | Modes low energy, stuck, studying, evening. Then late and coming back, from 53 and 50 | Start each: the right parts show. "Back to normal" is in the same place, works at once and holds for the day, also after a reload | M |
| 56 | See in one list what Tempo did, will do and why (crew A) | Joins proposals, jobs and messages on Activity. Read only, plus the Undo that exists | Accept a task, run a job, get a message: three plain lines. Undo the task there: gone from Today | M |
| 57 | Turn a file into cards or a quiz (crew B) | 5 or 10 items, shown first, kept after Accept | Make five. Each opens its passage. Drop one, accept four, reload: four. Undo: gone | M |

How 55 works: Tempo's code owns every layout. The model may only name a mode from a fixed list and add one sentence; anything else means normal. Only the middle of Today changes: menu, message box and colours stay. Clear rules start an offer, never a guess about feelings. Tempo offers, the person accepts. One offer at a time. A mode ends at the end of the day.

### Group 3, learn anything and make anything

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 58 | Do a lesson they can touch, on any topic (crew B) | Five steps from six ready parts: choice, number, slider with graph, put in order, sort, step by step. From a file or from a topic with three sources the person picks | "Compound interest": the graph matches a sum done by hand. Wrong answer: "Not yet", a hint, another try. Broken data: plain text | L |
| 59 | Play it (crew B) | One checked set of questions feeds matching, sorting and a boss quiz. Later memory, timeline, sentence, story | Finish each by keyboard and on a phone. Miss one: that card comes sooner in row 51 | M |
| 60 | Watch a short film of it (crew B) | 30 to 90 seconds, six kinds of scenes drawn live in the page, captions, voice of row 46. No video model | Play, stop, open the source of a scene. A bad scene list: plain cards, no crash | L |
| 61 | Hear two voices talk it through (crew C) | About two minutes, text beside it | Two different voices. Tap a line: its passage opens. Close and open: it goes on where it was | M |
| 62 | Take a photo of a page (crew B) | One photo, the person corrects the text | Fix a word, save, make a card. A blurred photo: asks for another | S |
| 63 | Get a study plan up to a date (crew A) | At most one study block a day, around fixed events. One line on Today, off until the person wants it | Exam in ten days. Skip a day: nothing piles up. Undo works | M |

How 58 stays right: code works out numbers, order and groups; the model's own answer is thrown away. Every item needs a passage that exists. A second call answers from the passage alone, and if the two differ the item goes. Too few items left: a shorter lesson. In doubt: "I couldn't confirm this", with the passage. Every item has "This looks wrong", which pauses it. This lowers mistakes; it does not prove truth, and Tempo never says it does.

### Group 4, later

| Nr | What a person can do afterwards | Notes |
|---|---|---|
| 64 | Have a job repeat, and get up to three ideas a week with a reason | A limit for each job, a pause after three unread results. "Not this" stops a topic. Forgetting a memory removes its ideas |
| 65 | See the real calendar in the plan, read only | One calendar through Executor. Only busy times reach the model |
| 66 | Have the same on the phone (crew C) | Starts right after gate S and rows 46 and 47: read aloud and tap to talk first, then due cards, follow-ups, Today modes. Then what each group adds. App name `dev.tempoflow.phone`, Expo project `tempo-flow` |
| 67 | Let a short night offer a smaller day | Phone only, sleep and steps, read only, off until switched on. The numbers stay on the phone; the server gets only the chosen mode; the model gets nothing. No score, no conclusion about mood or illness |
| 68 | Record a talk, download a film | Before each recording: "Does everyone know they are being recorded?" Text is kept, sound is not |

## 5. How each row runs

One small branch, another reviewer, the hourly train, the desktop tester, then preview. The live site only under the six conditions that already stand. After every group the lead writes for the owner, in plain sentences: what he can try, where, and what is not done.


## 6. What the code says, and who may not run beside whom

Read at the work branch of 27 December (train 113).

### Corrections

| Row | The contract said | The code says, so this counts |
|---|---|---|
| 46 | A private service beside the web app | The preview and the live site run on Hostinger's Node hosting, where only the web app itself runs. A second service with two cores has no place there. Build and prove it with the self-host and test-link setup first. Until the owner names a place for the hosted sites, those keep the browser's voice, which exists today (`components/chat/ReadAloudButton.tsx`). The rest of the row does not wait |
| 47 | Turn speech into text on DeepInfra | No code for this exists yet. It needs its own kind of cost in the AI budget (per minute of sound), before the first real call. The sound itself is private: the page that says where words go must name it too |
| 48 | The old call moved off Convex | The call lives in `components/coach/voice/**` and `lib/voice-*.ts`, but only the old Coach screen opens it (`components/coach/CoachChat.tsx`), and its server half is in `convex/voice.ts`, which is read-only. So: new server parts on InsForge, the present browser parts kept, and a door from the present Coach. The table of voice leases exists already |
| 51 | The cards that exist today, moved out of `Explore.tsx` | True (`Study`, `components/flow/Explore.tsx`), but a rating is only kept until the page closes, and all cards stand on one page. Ratings and dates need a table of their own |
| 52 | PDF and Word | `lib/sources/extract.ts` refuses both on purpose: no reader has passed the licence rule. The licence check is therefore the first step. Text over 2,000 pieces is cut without a word, as the contract says (`lib/sources/chunk.ts`). Uploads stop at 10 MB |
| 54 | Three active goals at most | Nothing limits goals today. Goals somebody already has stay as they are; the limit counts only for goals with a next step |
| 56 | Joins on Activity | The present Activity is one of the numbers screens in `Explore.tsx`; `components/activity/**` is the old screen and is not used. The list gets its own file |
| 62 | Take a photo of a page | Pictures are kept but not read today. The picture models of the Guide go through the budget already; use that road |

**Phone, until the lead says otherwise:** Expo is connected to this repository (folder `apps/phone`). No build is started, no pull request gets a label that begins with `eas-build`, and no `.eas/workflows` folder is added, because each of them can start a build by itself.

### Files that two rows want

A row on the right starts only when the row on the left is in the work branch.

| First | Then | Shared |
|---|---|---|
| 19 and the new look of Coach | 46, 47, 48, in this order | `Coach.tsx`, `components/chat/**`, `shell/MessageBox.tsx` |
| 2, 10 and 30 | 49 | `Reach.tsx`, `lib/reach/**` |
| the new look of Today (18) | 50, 53, 55, in this order | `Today.tsx`, `Plan.tsx` |
| 9 (week plan) | 53, 63 | what moves blocks in the day |
| 32 (join/look-explore), 8 | 51, 56 | `Explore.tsx` |
| 52 | 57, 62 | `lib/sources/**` |
| 51 and 57 | 58, 59, 60 | the study tables and the checked questions |
| 46 and 57 | 61 | the voice service, the passages |
| 39 | 55 | the choice of what Today shows |
| 1, 5 | 64 | jobs and messages |

While the owner has not said yes to the drawings of the new look, the rows that change Today and Coach begin with their server parts, their data and their tests, and put the screen on last.

### Who, and the numbers for database steps

| Crew | Rows in order | Steps |
|---|---|---|
| A | 49, 50, then 53, 54, 55, 56, then 63, then 64, 65 | 20270101100000 to 20270101100900 |
| B | 51, 52, then 57, then 58, 59, 60, 62 | 20270101110000 to 20270101110900 |
| C | 46, 47, 48, then 61, then 66, 67, 68 | 20270101120000 to 20270101120900 |

Shared by all, opened by the lead only: `components/flow/App.tsx`, `registry.tsx`, `routes.ts`, `ui.tsx`, `flow.css`, `lib/ai/budget.ts`, `lib/ai/provider.ts`, the coach's tool list, `package.json`.
