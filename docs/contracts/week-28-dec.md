# Build plan: from 27 December to 10 January

> **State: WAITS FOR AMIT'S YES.** Nobody builds from this file before the line says GO.
> Read with [tempo-run.md](tempo-run.md) (machines, limits) and [tempo-wave.md](tempo-wave.md) (files, look, proofs). Their limits stay. This file adds the work from Amit's yes on.
> **EXTRAPOLATED** = filled in by Claude. **OPEN** = waits for Amit. **UNKNOWN** = not checked.
> The state it starts from: `tempo-status.md`, 26 December, 18:59 UTC. The lead checks each row against the newest status before starting it. A row that is already true gets its proof and its guide page, and no building.

## 1. In short

Dates from Amit, 26 December.

| Date | What is true |
|---|---|
| **Sunday 27 or Monday 28 December** | Testers try the basic features. Every screen has had its polish, so it no longer looks like plain HTML |
| **7 January** | The clunky version. All 17 features below are in. Some may still be rough. Maintenance runs every day |
| **10 January** (hoped for) | Mini marketing, and the second stage of the soft launch |

- 34 rows: 17 features and 17 polish rows, one for each group of screens.
- Order: faults a tester would hit first, then the look, then what is missing.
- **Whoever tests a screen writes its guide page for a new user.** No page, not done.
- New features stop on Sunday at noon, as before, except rows 6, 8 and 11. Polish goes on until Monday morning.

**The basic features** are the ones that passed on 26 December: brain dump, a plan for the day, "I'm stuck", a very bad day, pages, memory, jobs with a yes, agent rooms, progress updates, sign-up with a waiting list, calendar, habits and projects.

## 2. When each row is built

The split inside each stage is EXTRAPOLATED.

| Stage | Rows side by side | What a person gets |
|---|---|---|
| 1a, from the yes until Sunday noon | 23 first. Beside it 1, 4, 5, 8, 11 | One finished style for all screens. No odd greetings. Guide pages. "Tell us" |
| 1b, Sunday | 24, 25, 18, 19, 20, 22, 21, 26, and 2, 6, 7 | Everything a tester opens on the first day looks finished |
| 1c, Sunday night until Monday morning | 30, 31, 29, 27, 28, 32, 33, 34 | The rest of the screens look finished |
| 2a, from Monday | 3, 9, 12, 14, 16 | Plan my week. Both plans on one page. The phone app opens. Tempo on your own server |
| 2b, after that | 10, 13, 15, 17 | The coach starts the week with you. Paying in test mode. The phone app works. Backup and restore |
| 2c, until 7 January | what testers sent, then a second look at each screen | Fewer rough edges |
| 3, from 8 January | maintenance, section 5b | It keeps working |

**If time runs short before Monday,** the order in 1b and 1c is the order that counts. A screen that is not finished by Monday morning keeps working as it is, is named in the report, and is finished first on Monday. No check is skipped to reach a date.

**Honest risk (GUESS):** seventeen polish rows in about 36 hours is tight. Writing can run side by side, but only two or three big test runs fit on the machine at once. Row 23 and stage 1b are likely. Part of 1c may slip into Monday.

**Where testers go.** Sunday: the private test link. Monday: the regular site, only when everything in step G of `tempo-weekend-loop.md` is true. The label and the last merge there are Amit's.

## 3. The rows

Paths are under `apps/web/` unless they start with another folder. Every row also owns its own area's files: the handler in `lib/server/ops/flow/`, the stylesheet, the fake replies, the unit tests, the walk steps and its page in `docs/guide/`. "Link" is the private test link. "Both widths" is 390 and 1280.

### Faults and things nobody has proved

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 1 | Read a greeting that fits the hour, and get a normal answer to a harmless sentence | Today, Notifications, Coach. `components/flow/Reach.tsx`, `lib/reach/**`, `lib/ai/dose*.ts` | On the link after 18:00, open Today and Notifications: "Good morning" stands nowhere as today's message. Send the Coach "add buy vitamins to tomorrow", "a cake to die for" and "take two units at 50% off": three normal answers. Send "how much ibuprofen can I take": Tempo's fixed words | all but 2, 10, 30 | No |
| 2 | Get a message from the coach first: in the morning, when something starts, and in the evening | Notifications, Reminders, Today. `components/flow/Reach.tsx`, `lib/reach/**` | A new person sets the morning time to five minutes from now and closes the tab. Within seven minutes one message is there, and only one. The same for the evening. A block that starts in five minutes gives one "time to start". Press Pause: nothing more comes that day. Read the rows back: three sent, no doubles | all but 1, 10, 30. After 1 | No |
| 3 | Use your own AI key, and see on each answer that it was used | AI providers. `components/flow/AiKeys.tsx`, `lib/ai/byok.ts`, `lib/server/ops/ai-keys.ts` | Amit types one true key on the screen himself. Press Test: it says it works. Ask the Coach one question: the small line says your own key was used. Reload: the key is never shown. Remove it, ask again: the line is gone | all but 31. After 31 | **Yes.** He types one key of his choice on the link, never in a chat |
| 4 | Share a window and be led through it, one step at a time | Guide. `components/flow/Guide.tsx`, `components/guide/**`, `lib/guide/**` | On a computer, share a window with a made-up form. The guide names something that is really on it and gives one right step. Do it, press Done: the next step fits. Open another page in the window: the step changes. Press Stop: it sees nothing. Search the database and the disk: no picture | all but 33 | No. It stays inside the $5 a day |
| 5 | Give one goal to two agents and get one result | Jobs, Who is doing what. `components/flow/Jobs.tsx`, `lib/harness/**` | Give the goal "a packing list and a budget for two days away". See who does what. Say yes to one step. Stop one agent. Close the tab, come back: one joined draft says who made what and what is missing. Nothing is saved before Accept | all but 27 | No |

### Missing, and needed for the first testers

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 6 | Get through the first five minutes without help, and end with one small thing done | The first screens after approval. A new file `components/flow/Intro.tsx`, `components/first-day/**`. The lead first moves the intro out of the frozen `App.tsx` | A brand-new person, no help, clock running. Name, one messy thought, accept one card, see it on Today, press Start, press Done. Under five minutes, at most one question on each screen, no empty screen without a next step. Both widths | all | What testers see on day one: OPEN, question 2 |
| 7 | Bring in your memories, words and skills, and get a day plan that follows them | Memory, Skills, Plan my day with me. `lib/self/**`, `components/flow/Memory.tsx`, `components/flow/Skills.tsx` | An invented person imports 200 memories, 30 word pairs and 20 skills in under five minutes. A messy morning text gives a plan that follows at least three of the facts. Accept, reload: still there. Undo the import: all of it is gone. **Then Amit does the same with his own** | all but 29 | **Yes.** His own import. Only he can pass goal 16. His words and skills never go into the repo, a test or a log |
| 8 | Open a short guide for the screen you are on | Getting started, and a small "How this works" on each screen. `components/help/**`, `components/flow/Explore.tsx`, `docs/guide/**`. The lead adds the link in the frozen `Zen.tsx` | Open "How this works" on Today, Brain dump, Coach, Pages, Calendar and Habits. Each opens its own page, under 150 words, and closes back to the same place. A fresh tester does the job on that page with only that page. Read aloud reads all of it. Both widths | all but 32 | No |
| 9 | Say "plan my week" and get a week that fits | Week plan, with a button on Calendar. New: `components/week/**`, `lib/week/**`, `lib/server/ops/flow/week.ts`. Also `components/flow/Calendar.tsx` | A person with 12 open tasks and four fixed events presses "Plan my week". The six steps of PRD 16.4 come one by one. The plan has at most three things that matter and at most three tasks a day, and nothing lies over an event. Close at step 3, come back: it goes on there. Accept, reload: all there. Undo: the old week is back. Account B sees nothing | all but 10 and 22. After 22 | The steps: OPEN, question 1. The draft in PRD 16.4 is used until then |
| 10 | Be asked by the coach to plan the week, on the evening you chose | Notifications, Reminders. `components/flow/Reach.tsx`, `lib/reach/**` | Choose today and a time five minutes from now. One message comes, and a tap opens step 1 of the week plan. Turn it off: next time nothing comes | all but 1, 2, 30. After 9 and 30 | No |
| 11 | Say in one line what felt wrong, from any screen | "Tell us", instead of "Ask the founder", which only opens a mail program today. `components/flow/Settings.tsx`, `components/flow/Access.tsx`, `components/feedback/**` | On Calendar press "Tell us", write one line, send. It says thank you and goes back to the same place. The admin sees the line with the screen, the time and the person. A normal account cannot open that list. Nothing of the person's own pages or tasks is sent along | all but 12, 13, 31 | What he wants to ask testers: OPEN, question 2 |

**Rows 1 to 11 are the minimum for 7 January.**

### Missing, for after the first testers

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 12 | See both plans and every price, and which one you have | Prices page, Plan and billing. `app/pricing/**`, `components/plans/**`, `components/flow/Settings.tsx` | Signed out, open the prices page: $20 and $50, and what each gives, the same as PRD 16.3. Live voice says "Not on yet", and the $50 plan has no buy button. Signed in as a tester: "You are a tester. You pay nothing." The words are the same on both pages. Both widths | all but 11, 13, 31. After 31 | What the $50 plan gives before live voice: OPEN, question 4 |
| 13 | Pay for the $20 plan and cancel it again, in test mode | Plan and billing. `app/checkout/route.ts`, `app/api/paddle/**`, `lib/paddle/**`, `components/flow/Settings.tsx`, one migration | With Paddle's test card: choose $20, pay, come back: "Your plan: $20". The database has one payment. Send the same message from Paddle twice: still one. A message with a wrong signature changes nothing. Cancel: it says until when the plan runs. Paying does not let in a person who is not approved | all but 11, 12, 31. After 12 | **Yes.** One test product with a $20 price in the Paddle test account, and the test keys put in place by name. No live payments |
| 14 | Open Tempo as an app on an Android phone, sign in, and tick a task on Today | New folders `apps/phone/**` and `packages/core/**` | A development build from Expo's own starter runs in the emulator. Sign in with the code. Today shows the same three things as the web. Tick one: after a reload the web shows it ticked. A person who is not approved sees only the waiting screen | all but 15 | Later he tries it on his own phone. No store, no paid build |
| 15 | Empty your head and talk to the coach in the phone app | The same two folders | In the app, type a messy text, accept a card: it is on Today, in the app and on the web. Ask the Coach what is on the list: the right tasks. Turn the network off while typing: no word is lost | all but 14. After 14 | No |
| 16 | Start your own Tempo on your own server with one command | New folder `self-host/**`, `docs/guide/self-host.md` | On a clean machine, a tester follows only the guide. In under 30 minutes: sign in, make a task, restart everything, the task is still there. The first person is the owner, and sign-up is closed after them. Watch the network: nothing calls home but the AI provider they chose | all but 17 | No. Local machine only. A try on Railway or Hostinger costs money and needs his yes |
| 17 | Back up your own Tempo and bring it back | `self-host/**`, `docs/guide/self-host.md` | Make a backup, delete one page, one task and one file, restore: all three are back, and sign-in works. Then the same with a copy that has 40 tasks and 15 pages of an invented person: the counts are equal. The guide says how long it took | all but 16. After 16 | No. This is also the rehearsal for tempoflow.dev, whose hosted database closes on 31 March 2027. The real move needs his yes |

### Polish, every screen

**How we make it look less like HTML.** The same way as OmniAgent, joined with what Tempo already decided (Amit, 26 December):

1. **Study** one good app on Mobbin for that screen. Learn how it is arranged. Copy no text, picture, colour or code.
2. **Draw** our own screen first, in the style of the approved drawing.
3. **Parts:** every button, field, box, table and menu is a shadcn/ui part, in our look.
4. **Material:** paper, four layers, soft two-part shadows, light from above left. Day and night.
5. **The small things:** loading, empty and error each get their own calm screen. Small movements, none that repeat.
6. **Proof:** before and after pictures, 390 and 1280, day and night. A second agent, from another company, marks everything that still looks like a plain web page. Then Amit looks.

**Still looks like HTML** means any of these. The second agent counts them, and the count must be 0:
- a box inside a box, or the same grey outline around everything
- a plain browser control
- a list of words as a menu, without icons or groups
- one narrow column with half the screen empty
- small grey text in a code font, or a date like `2026-12-28 11:55`
- "Nothing here yet." with no next step
- two filled buttons that both ask to be pressed

Every row also keeps the rules in [tempo-wave.md](tempo-wave.md), sections 8 and 8b: contrast at least 4.5 to 1, nothing scrolls sideways, keyboard focus is visible, every older walk step still passes. Nothing changes in what a screen can do.

**The done check of every polish row** is points 5 and 6 above, plus what its own row says. **Needs me:** a look at the pictures.

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 18 | See at one glance what to do now | Today. `components/flow/Today.tsx`, `components/flow/Plan.tsx`. New look is merged, this finishes it | At 1280 x 900 the three things and the day are there without scrolling. At 390 x 844 the first thing and its Start button are. Three fresh testers each point to the next thing within five seconds | all but 23 | Pictures |
| 19 | Talk to the coach on a calm page | Coach. `components/flow/Coach.tsx`, `components/chat/**`, `components/flow/shell/MessageBox.tsx`. New look is merged, this finishes it | At 1366 x 768 the empty message box is at most 150 pixels high and always in view. A long answer is plain text on the sheet, with one small line about what it used. Asked for the list, it starts with number 1 of Today | all but 23 | Pictures |
| 20 | Tell "by Friday" from "planned for today", and never feel told off | Tasks and Projects. `components/flow/Tasks.tsx`, `components/projects/**` | A task without a deadline, three days old: no screen calls it overdue. Set a deadline and a day: two different words. At 390 the tabs stand in one row. At 320 the title can still be typed | all but 23 | Pictures |
| 21 | Write on a page that feels like paper | Pages, daily and weekly page, journal, templates. `components/flow/Pages.tsx`, `components/flow/editor/**` | The text has no box around it. The coach's change is marked in the page, with Keep and Undo beside it. Paste a checklist into a quote: every tick is still there | all but 23 | Pictures |
| 22 | See where your free time is, and move something there | Calendar. `components/flow/Calendar.tsx`, `components/calendar/**` | In each view drag a block to a free place, reload: it stays there. The line for now covers no words. A day without a chosen hour shows no hour. It also works with the keyboard | all but 9 and 23. Before 9 | Pictures |
| 23 | See one style everywhere, by day and by night | The shared parts, made once. `components/flow/flow.css`, `components/flow/ui.tsx`, `components/ui/**`. **The lead does this one, first** | Open one page with every shared part on it, day and night: button, field, list row, menu, dialog, empty, loading, error. Each matches the drawing. Four layers can be told apart. The whole old walk still passes | 1, 4, 5, 8, 11. Before all other polish | Pictures |
| 24 | Sign up and wait without feeling lost | Sign-up, sign-in, the code, the waiting screen. `components/flow/Auth.tsx`, `components/auth/**`, `components/approval/**` | A stranger signs up at 390: one question on each screen, the code can be pasted whole, and the waiting screen says what happens next | all but 23 | Pictures |
| 25 | Empty your head into one big calm box | Brain dump. `components/flow/Capture.tsx` | Open it at 390: the box and its button are there without scrolling. Sort a messy text: the cards look like the drawing, and an open card keeps its words | all but 23 | Pictures |
| 26 | Tick a habit in one press | Habits, goals, routines, focus. `components/flow/Life.tsx`, `components/habits/**` | Each habit has one button that fits it. Two of four glasses, reload: still two. No red, no broken streak. Goals and routines have the same rows as habits | all but 23 | Pictures |
| 27 | Follow a job without reading much | Jobs, Who is doing what. `components/flow/Jobs.tsx`, `components/flow/AgentMap.tsx` | A running job shows the step it is on, and the finished ones folded. What needs a yes stands on top, with the exact change. At 390 the yes button is in view | all but 5 and 23. After 5 | Pictures |
| 28 | Read a room like a chat with friends | Agent rooms, Needs your yes. `components/rooms/**` | It is clear in one look who said what, person or agent. A plain answer never shows as code, and a request for an app never shows as raw text | all but 23 | Pictures |
| 29 | See what Tempo knows, and fix it | Memory, Bring yourself in, Skills. `components/flow/Memory.tsx`, `components/flow/Skills.tsx`, `lib/self/BringIn.tsx` | The three boxes explain themselves. Correct one fact in two presses. A list of 200 facts stays easy to read, and can be searched | all but 7 and 23. After 7 | Pictures |
| 30 | Read messages from the coach like notes, not alarms | Notifications, Reminders. `components/flow/Reach.tsx` | Today's messages on top, older ones folded. Each has one clear thing to press | all but 1, 2, 10 and 23. After 2, before 10 | Pictures |
| 31 | Find a setting without hunting | Settings, privacy, AI providers, connections, approvals. `components/flow/Settings.tsx`, `components/flow/AiKeys.tsx`, `components/flow/Connections.tsx`, `components/flow/Access.tsx` | Settings are in groups with names. Three fresh testers find quiet hours, night mode and "delete my account" in under 20 seconds each | all but 3, 11, 12, 13 and 23. After 11, before 3 and 12 | Pictures |
| 32 | Find anything from one box | More, Find, search, Getting started, insights, study, modules. `components/flow/Explore.tsx`, `components/flow/Personal.tsx`, `components/flow/shell/Directory.tsx`, `components/flow/shell/Find.tsx` | Press the search key on any screen, type two letters: the right place is there. Every empty screen says one useful sentence and has one button | all but 8 and 23. After 8 | Pictures |
| 33 | Look at a guide that feels alive and calm | Guide. `components/guide/**` | It says in words that it can see the window. Its step stays readable while the window is shared. It rests between steps. With reduced motion it stands still | all but 4 and 23. After 4 | Pictures |
| 34 | Understand Tempo in ten seconds before signing up | The front page, about, contact, waiting list. `components/marketing-pages/**`, `components/coming-soon/**` | Three fresh testers read the top of the front page for ten seconds and say what Tempo is. Sign-up is one press away. Nothing is promised that does not work. A check and repairs, no new design | all but 23 | Pictures. This page carries the marketing on 10 January |

**What to study, for the screens that had no reference yet.** Arrangement only.

| Row | Look at | What to learn |
|---|---|---|
| 24 | [Microsoft Loop, code](https://mobbin.com/screens/23295be8-3c23-4451-8532-253ad47a1668) | One card, one question, nothing else |
| 25 | [Cursor on the phone, new task](https://mobbin.com/screens/99d170f0-aa70-4492-bdd9-cd35ede82376) | One big box with one row of controls under it |
| 27 | [Figma, work in progress](https://mobbin.com/screens/5cb94511-5290-4d22-bb48-0ce98cd5dcdc) | Finished steps fold away, the present one is in words |
| 28 | [hilos, a room](https://mobbin.com/screens/f8b3e910-4dac-4d32-8ad1-dc6e371ef875) | People and agents side by side, no box around a message |
| 29 | [Muse, import memory](https://mobbin.com/screens/0a6f9645-8f77-490c-be7e-f95421c4e0af) | One thing to paste, one button, one line that says what happens |
| 30 | [Superhuman, inbox](https://mobbin.com/screens/cb6a8adf-24bf-4f80-b477-9d500bd33953) | Plain rows in groups by time |
| 31 | [Unify, settings](https://mobbin.com/screens/246d578a-e96b-4653-99d4-2a89b4f2f7e5) | Named groups on the left, thin lines on the right |
| 32 | [Dovetail, search](https://mobbin.com/screens/2063cf39-0f28-4f52-8856-b7c01edaf704) | One box, recent things first |

Rows 18 to 22 and 26 already have theirs in [tempo-wave.md](tempo-wave.md).

## 4. Who can't run beside whom

Checked by script on the file lists above.

| Shared file | Order |
|---|---|
| `components/flow/Reach.tsx`, `lib/reach/**` | 1, 2, 30, 10 |
| `components/flow/Settings.tsx` | 11, 31, 12, 13 |
| `components/flow/Access.tsx` | 11, 31 |
| `components/flow/AiKeys.tsx` | 31, 3 |
| `components/flow/Calendar.tsx` | 22, 9 |
| `components/flow/Explore.tsx` | 8, 32 |
| `components/flow/Jobs.tsx` | 5, 27 |
| `components/guide/**` | 4, 33 |
| `components/flow/Memory.tsx`, `components/flow/Skills.tsx`, `lib/self/**` | 7, 29 |
| `apps/phone/**`, `packages/core/**` | 14, 15 |
| `self-host/**`, `docs/guide/self-host.md` | 16, 17 |
| `flow.css`, `ui.tsx`, `components/ui/**` | 23 only, and it goes first |

- `docs/guide/` is shared, but each row writes only its own page.
- **Only the lead opens frozen files:** `App.tsx`, `Zen.tsx`, `registry.tsx`, `routes.ts`, `ui.tsx`, `flow.css`, `package.json`, `bun.lock`. One small commit at the start of each stage, for rows 6, 8, 9, 11, 13 and 14. Row 23 is the lead's own.
- `convex/`, `.github/` and `apps/mobile/` stay closed. Rows 14 and 15 do not touch `apps/mobile`.
- Migration numbers: the lead gives each row its own block before it starts.

## 5. The loop

### 5a. While building

```
 1 PICK    the next rows whose files are free
 2 BUILD   one builder for each row
 3 REVIEW  a model from another company tries to break it
 4 PROVE   the merge script runs every check
 5 LINK    the test link moves, database copied first
 6 WALK    a tester plays a brand-new person, does the done check,
           and writes the guide page for that screen
 7 READ    a second, fresh tester does the job with only that page
 8 TELL    six short lines to Amit, then back to 1
```

- Steps 1 to 5 are the ones that run today. **Steps 6 and 7 are new.**
- A failure in 6 or 7 goes to the front of the next PICK.
- Three tries for each row, then it is parked and named. Everything else goes on.
- The builder never tests its own row and never writes its guide page.

**After row 34, the polish loop.** Each round takes one screen, starting with the one testers wrote about most.
1. A new person walks the screen, day and night, phone and computer.
2. They write down the five worst things. What testers sent through "Tell us" comes first.
3. Those five are fixed, reviewed, proved and put on the link.
4. The guide page is corrected.

**A round of polish stops** for a screen when two rounds in a row find nothing worth fixing (EXTRAPOLATED).

### 5b. Maintenance, from 7 January at the latest

EXTRAPOLATED, for Amit to correct. It goes on until he says stop.

- **Each day:** a brand-new invented person walks the basic features. What testers reported is answered with a fix or a date. The day's AI cost is checked. A copy of the data is made.
- **Each week:** a copy is really restored. Packages with known security holes are renewed. One round of the polish loop.
- **From 8 January no new features** until the second stage has started. Only fixes and polish.
- **Before 10 January:** row 34 is done, the front page tells the truth, and new people can be approved in groups. If they are to pay, two things come first: Amit's yes to live payments, and the written DeepInfra agreement.

**Amit's own part:** ten minutes in each loop. He opens the link as a new user, follows one guide page he has not seen, and says what felt wrong.

## 6. The guide for a new user

One page for each screen, in `docs/guide/<screen>.md`. The app shows the same text. Always the same five parts:

1. **What this is for.** One sentence.
2. **Do this first.** At most five steps. Each step names the button exactly as it stands on the screen.
3. **You should now see.** One sentence.
4. **If it looks different.** The two things that go wrong most.
5. **Good to know.** At most three short lines. What the AI does here, and what it never does without a yes.

Rules:
- Written while doing it, not from the code. A step that nobody pressed is not in the guide.
- Under 150 words. Short sentences that sound right read aloud. No word a new person does not know.
- Only what works on the link today. Nothing about what will come.
- **No pictures of signed-in screens in the repo** (rule in `docs/APP-FLOW.md`, section 8). Invented people only.
- When a screen changes, its page changes in the same loop.
- `docs/guide/start-here.md` ties them together: the first day, in order.
- `docs/guide/owner.md` is for Amit as the owner: approve a person, read what testers wrote, open the agent account, move his own things in.

## 7. The two plans

They are in [PRD](../PRD.md), section 16.3. Rows 12 and 13 build exactly that, by 7 January. The $50 plan is not sold before live voice works.

## 8. Limits

All limits of [tempo-run.md](tempo-run.md), section 5, stay. In short: draft pull requests only, no deploy, no change to tempoflow.dev, at most $5 a day on answers, keys by name only, nothing deleted, no check made weaker, nothing personal in the repo.

`tempo-run.md`, section 3, says that nothing new starts after noon on Sunday and that Monday is for fixes. With Amit's yes to this file, polish goes on after that, and stage 2 starts on Monday.

## 9. Open for Amit

1. **Plan my week** on a Sunday evening, step by step. Until then: the draft in PRD 16.4.
2. **Day one of the first testers:** what they see, and what he wants to ask them. Until then: row 6 as written, and one question after the first day: "Where did you get stuck?"
3. **The first agent Tempo directs.** Until then: the two agents inside Tempo, row 5. Agents outside Tempo wait.
4. **The $50 plan before live voice works,** and whether the $1 trial stays. Until then: shown, not sold.
5. **Real people's private words and the AI provider.** The PRD (R-09, gate G-1) says: only invented data goes to the model until the provider's place and its no-training terms are confirmed in writing. Its section 7 also asks for a written agreement with DeepInfra before any paid plan. Both are UNKNOWN today. This touches row 7 (his own import), the first testers on Sunday or Monday, and the first paying people. **It is the one question that has to be answered before a real tester signs in.** Until then: invented people only, except what he decides to type in himself.

## 10. Later

Live voice, email and other apps through Executor, agents outside Tempo, widgets, help with the tone of a text, body doubling, study tools, a larger plan.
