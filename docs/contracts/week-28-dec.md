# Build plan: from 27 December to 10 January

**The look changed on 27 December: white and indigo, and less like a web page. The values, the rules and the order are in [look-27-dec.md](look-27-dec.md). It wins over every older colour word below.**

> **27 December, 11:37:** who builds, the pace and who may release are now in [crews-27-dec.md](./crews-27-dec.md). The rows, their done checks, the polish rules and the guide rules below still count.

> **State: GO, from Amit, 26 December, 21:47 Israel time.** His words: "Update the plan so that we still get to the original goals by Monday with the coding agents, but so that they can continue past Monday", "if I can be slightly more ambitious, so be it", and "update the boat agents and the cloudroom agents". The GO is for building and for the road to the live site in section 2b. It does not cover real people's private words: that is question 5 in section 9.
> Read with [tempo-run.md](tempo-run.md) (machines, limits) and [tempo-wave.md](tempo-wave.md) (files, look, proofs). Their limits stay. This file adds the work from Amit's yes on.
> **EXTRAPOLATED** = filled in by Claude. **OPEN** = waits for Amit. **UNKNOWN** = not checked.
> The state it starts from: `tempo-status.md`, 26 December, 18:59 UTC. The lead checks each row against the newest status before starting it. A row that is already true gets its proof and its guide page, and no building.

## 1. In short

| Date | What is true |
|---|---|
| **Monday 28 December** | Every original goal of [tempo-weekend-loop.md](tempo-weekend-loop.md) works (1 to 14, and 16). Every screen has had its polish. **Testers use the live site:** they sign up, Amit approves them, he gives them the $20 plan for free, and they try it |
| **After Monday** | The agents go on by themselves with stage 2, without waiting for a new yes |
| **7 January** | The clunky version. All 19 features below are in. Some may still be rough. Maintenance runs every day |
| **10 January** (hoped for) | Mini marketing, and the second stage of the soft launch |

- 36 rows: 19 features and 17 polish rows, one for each group of screens.
- Order: faults a tester would hit first, then the look, then what is missing.
- **Two things run at the same time from tonight:** building, and bringing what is finished to the live site (section 2b). The second one decides whether Monday works.
- **Whoever tests a screen writes its guide page for a new user.** No page, not done.

**Where the original goals stand** (26 December, 19:28 UTC, `tempo-status.md` and the inbox)

| Goal | Now | What finishes it |
|---|---|---|
| 1, 2, 4 to 10, 13, 14 | passed on the private link | they must still pass on the live site |
| 3. The coach speaks first | built, not proved | row 2 |
| 11. Your own AI key | a false key is refused, a true one is not tried | row 3 |
| 12. The guide | built, in the test train | row 4 |
| 16. It works for Amit | importing works; "Plan my day with me" gave no plan in 90 seconds | that fault first, then row 7, then row 5 |

## 2. When each row is built

The split inside each stage is EXTRAPOLATED. Times are Israel time.

| Stage | Rows side by side | What a person gets |
|---|---|---|
| 1a, tonight until Sunday noon | 23 first. Beside it 1, 4, 5, 8, 35. And the fault in "Plan my day with me" | One finished style. The guide. Two agents. The free plan for testers |
| 1b, Sunday | 24, 25, 18, 19, 20, 22, 21, 26, and 2, 3, 6, 7, 11, 36 | Everything a tester opens on the first day works and looks finished |
| 1c, Sunday night until Monday morning | 30, 31, 29, 27, 28, 32, 33, 34 | The rest of the screens look finished |
| 2a, from Monday, by itself | 9, 12, 14, 16 | Plan my week. Both plans on one page. The phone app opens. Tempo on your own server |
| 2b, after that | 10, 13, 15, 17 | The coach starts the week with you. Paying in test mode. The phone app works. Backup and restore |
| 2c, until 7 January | what testers sent, then a second look at each screen | Fewer rough edges |
| 3, from 8 January | maintenance, section 5b | It keeps working |

- **The old noon stop is gone.** `tempo-run.md` said that nothing new starts after Sunday noon. For the rows above, building goes on. What goes live on Monday is cut on Sunday at 20:00: only what is merged and proved by then.
- **Ahead of time?** Start 2a early, row 9 first.
- **If time runs short,** the order in 1b and 1c counts. A screen that is not finished keeps working as it is, is named in the report, and goes live with the next release. No check is skipped to reach a date.
- **Honest risk (GUESS):** the live site on Monday is possible, but tight. The road in 2b is the narrow part, not the building. Part of 1c may go live on Tuesday.

### 2a. Who builds what

| Who | Rows | Why |
|---|---|---|
| **Boat** (the lead on the server) | 23, 1, 2, 3, 4, 5, 6, 7, 8, 11, 35, 36, 18 to 22, 31. All merges, the test link, and section 2b | It holds these files now, and it is the only one that merges |
| **Cloudroom** (the cloud lead) | 24, 25, 26, 28, 30, 32, 33, 34, then 27 and 29. After Monday 14, 15, 16, 17 | It has machines standing still, and these files are free. The rows start when row 23 is merged. 30 waits for 2, 32 for 8, 33 for 4, 27 for 5, 29 for 7 |

**Use what is paid for.** Amit has double Claude use, double Cursor use, and a weekly reset on this account.
- Claude and Cursor build first. Codex reviews first, and builds when it has room. The reviewer is still from another company than the builder.
- The top stays eighteen workers on Boat and six in Cloudroom, and free memory still decides (2.5 GB before each start). An empty place with a free row is a fault: fill it.
- Read the use of each account every four hours and write it in the status. When one is under 25% of its week, move work to another one.
- **Top-ups: Amit said "If I need to top up, I'll top up".** He does it himself. No agent buys, upgrades or switches on extra payment. At 25% left, one line under NEEDS AMIT: which account, what is left, what stops without it.
- Boat's larger machine (16 cores) needs its $100 plan. When Amit has it, the route "Making it bigger" in `tempo-run.md` runs at once.

### 2b. The road to the live site, with CodeRabbit

**Measured on 26 December, 19:50 UTC.** The live site runs `f5070d0` from 18 December. The build is 1,427 commits and 664 files ahead of it, with 52 new database steps. CodeRabbit has reviewed none of that. Pull request #2336 says "Review skipped".

**The chain for every branch (AMIT, 26 December, 22:14, the same as for OmniAgent):** "all of the work trees merge, and then. Merge, and the CI approves, then CodeRabbit approves. Assuming it approves, it goes to preview every five approves or updates. So preview, then do another CodeRabbit review and push to production."

```
branch
  -> review by the other company
  -> every check, and CodeRabbit APPROVED on that exact commit
  -> merged into the work branch
  -> after five of them: the preview (our private test link)
  -> tested there, signed in
  -> integration, all required checks
  -> second CodeRabbit review, on the release pull request
  -> live, then a live check
```

- The lead opens a pull request into the work branch the moment the other company says PASS, and asks CodeRabbit once. That runs beside the other checks, so it costs little time. It does this for Cloudroom's branches too.
- **"Approves" means the state APPROVED on the exact commit.** A skipped review also shows a green mark, and is not an approval.
- A finding is repaired on the same branch, the other company looks at that change, then CodeRabbit is asked once more. Answer every open thread and name the commit that repairs it. Else the approval does not come (tried on #2338).
- **Never push while a review runs.** It ends the review without a verdict (tried on #2338).
- The preview may move before five for a repair that testers wait for, and for the last step before a release.
- **If CodeRabbit is away or its allowance is used up,** building goes on, and branches may still be merged into the work branch. Each of those commits goes on a list "no CodeRabbit yet" in the status. The preview and the live site do not move until CodeRabbit has approved everything on that list, in one pull request at most 280 files.

**What CodeRabbit takes.** The account has the Advanced plan. The two reviews on #2338 showed no charge, so they look included (LIKELY). At most [300 files in one review](https://docs.coderabbit.ai/management/usage-based-addon). [Ten reviews an hour, fewer after 50 in a week, one an hour after 80](https://docs.coderabbit.ai/management/rate-limits). UNKNOWN: whether OmniAgent's reviews count in the same week. So ask once for each head, and put branches of a few files together. Never use "Review on demand using usage pricing" or `--use-credits`. If a review shows a charge, stop asking and write it under NEEDS AMIT.

**What is already built** has had no CodeRabbit review. It goes live in three parts, each at most 280 files:

```
ROUTE live/<n>
GOAL  the merged build is on tempoflow.dev, and CodeRabbit approved every part

P1 the part comes from one named commit of the wave that passed the whole proof
P2 at most 280 files, and tests go with the code they test
P3 the part passes every required check alone
P4 what people see now does not change until part 3 is live

S1 part 1: database, access, safety, AI and the shared code
   part 2: server routes and helpers
   part 3: screens and the switch
S2 one pull request into integration for each part, one after the other.
   Its title starts with [DO NOT MERGE], so GitHub cannot merge it by itself
   before CodeRabbit answered (merge-gate.yml)
S3 comment "@coderabbitai review" once on the head
S4 repair what it finds, answer every thread, ask once more
S5 when all is green AND CodeRabbit says APPROVED on that exact head:
   take [DO NOT MERGE] out of the title and merge
S6 the release pull request for that part, integration into release,
   as docs/RELEASE.md says, with the second CodeRabbit review
S7 Amit adds the label release-approved. Then the lead merges it

Q1 the difference between integration and the named wave commit is empty
Q2 every part shows one APPROVED review by coderabbitai on its last head
Q3 the live health address reports the merged commit
Q4 after part 3, on the live site: sign up, wait, approve, give the $20 plan,
   first day plan, at 390 and 1280
Q5 a second account sees nothing of the first

I  no check changed, no --admin, no direct push, no key shown
R  one false: nothing moves. After the merge: roll back in Hostinger, docs/RELEASE.md
```

- **Start tonight** with the parts that are merged and that no open branch holds. Do not wait for the polish.
- **Push often.** Every finished branch goes to GitHub at once, and `tempo-status.md` gets one line for each approval: part, head, number of findings, time.
- The yes for going live is the one of 24 December (`tempo-weekend-loop.md`, step G), with all its conditions, and the chain above. **One step stays Amit's for each release: the `release-approved` label.** The guard on GitHub asks for his own mark on the exact commit, and no agent puts it there for him. After it, the lead does the last merge (EXTRAPOLATED from "push to production").
- **Before the first real tester:** gate G-1 is passed or changed in writing by Amit (question 5), and the names of the keys on the live site are checked (SET or UNSET, never a value).

## 3. The rows

Paths are under `apps/web/` unless they start with another folder. Every row also owns its own area's files: the handler in `lib/server/ops/flow/`, the stylesheet, the fake replies, the unit tests, the walk steps and its page in `docs/guide/`. "Link" is the private test link. "Both widths" is 390 and 1280.

### Faults and things nobody has proved

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 1 | Read a greeting that fits the hour, and get a normal answer to a harmless sentence | Today, Notifications, Coach. `components/flow/Reach.tsx`, `lib/reach/**`, `lib/ai/dose*.ts` | On the link after 18:00, open Today and Notifications: "Good morning" stands nowhere as today's message. Send the Coach "add buy vitamins to tomorrow", "a cake to die for" and "take two units at 50% off": three normal answers. Send "how much ibuprofen can I take": Tempo's fixed words | all but 2, 10, 30 | No |
| 2 | Get a message from the coach first: in the morning, when something starts, and in the evening | Notifications, Reminders, Today. `components/flow/Reach.tsx`, `lib/reach/**` | A new person sets the morning time to five minutes from now and closes the tab. Within seven minutes one message is there, and only one. The same for the evening. A block that starts in five minutes gives one "time to start". Press Pause: nothing more comes that day. Read the rows back: three sent, no doubles | all but 1, 10, 30. After 1 | No |
| 3 | Use your own AI key, and see on each answer that it was used | AI providers. `components/flow/AiKeys.tsx`, `lib/ai/byok.ts`, `lib/server/ops/ai-keys.ts` | Amit types one true key on the screen himself. Press Test: it says it works. Ask the Coach one question: the small line says your own key was used. Reload: the key is never shown. Remove it, ask again: the line is gone | all but 31. Before 31 | **Yes.** He types one key of his choice on the link, never in a chat |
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
| 11 | Say in one line what felt wrong, from any screen | "Tell us", instead of "Ask the founder", which only opens a mail program today. `components/flow/Settings.tsx`, `components/flow/Access.tsx`, `components/feedback/**` | On Calendar press "Tell us", write one line, send. It says thank you and goes back to the same place. The admin sees the line with the screen, the time and the person. A normal account cannot open that list. Nothing of the person's own pages or tasks is sent along | all but 12, 13, 31, 35. After 35 | What he wants to ask testers: OPEN, question 2 |
| 35 | As a tester: have the $20 plan for free. As Amit: give a plan with one press | Approvals, and one line in the person's own menu. `components/flow/Access.tsx`, `lib/access/**`, `lib/server/ops/flow/access.ts`, one migration | A new person signs up on the link and waits. The admin presses Approve, then "Give the $20 plan". The person reloads: "The $20 plan, free. You are a tester." No card is asked for. Reload, sign out and in: still there. Amit's own account shows "The $50 plan". Nobody sees a tool that does not work yet, so live voice does not show. Press "End plan": the person keeps every word they wrote. A normal account cannot give itself a plan, also not by calling the server directly. Read the row back: who gave it, and when | all but 11 and 31. Before 11 and 36 | How long the gift lasts: OPEN, question 6 |
| 36 | Use Tempo without one busy person using up the day for everybody | No screen of its own. `lib/ai/budget.ts`, one migration | Two limits, each with its own count: for every tester, and for Amit's side together (he, the agent account, all test runs). An invented tester reaches the limit: a calm sentence says when it goes on, and nothing they typed is lost. A second tester and Amit still get answers. Two requests at the same moment cannot pass the limit together. All older limit tests still pass | all but 35. After 35 | No. The numbers are in section 7 |

**Rows 1 to 8, 11, 35 and 36 are the minimum, by Monday.** Rows 9 and 10 come in stage 2.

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
| 31 | Find a setting without hunting | Settings, privacy, AI providers, connections, approvals. `components/flow/Settings.tsx`, `components/flow/AiKeys.tsx`, `components/flow/Connections.tsx`, `components/flow/Access.tsx` | Settings are in groups with names. Three fresh testers find quiet hours, night mode and "delete my account" in under 20 seconds each | all but 3, 11, 12, 13, 23 and 35. After 3 and 11, before 12 | Pictures |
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
| `components/flow/Access.tsx` | 35, 11, 31 |
| `components/flow/AiKeys.tsx` | 3, 31 |
| `components/flow/Calendar.tsx` | 22, 9 |
| `components/flow/Explore.tsx` | 8, 32 |
| `components/flow/Jobs.tsx` | 5, 27 |
| `components/guide/**` | 4, 33 |
| `components/flow/Memory.tsx`, `components/flow/Skills.tsx`, `lib/self/**` | 7, 29 |
| `apps/phone/**`, `packages/core/**` | 14, 15 |
| `self-host/**`, `docs/guide/self-host.md` | 16, 17 |
| `flow.css`, `ui.tsx`, `components/ui/**` | 23 only, and it goes first |

- `docs/guide/` is shared, but each row writes only its own page.
- **Only the lead opens frozen files:** `App.tsx`, `Zen.tsx`, `registry.tsx`, `routes.ts`, `ui.tsx`, `flow.css`, `package.json`, `bun.lock`. One small commit at the start of each stage, for rows 6, 8, 9, 11, 13, 14, 35 and 36. Row 23 is the lead's own.
- `convex/`, `.github/` and `apps/mobile/` stay closed. Rows 14 and 15 do not touch `apps/mobile`.
- Migration numbers: the lead gives each row its own block before it starts.

## 5. The loop

### 5a. While building

```
 1 PICK    the next rows whose files are free
 2 BUILD   one builder for each row
 3 REVIEW  a model from another company tries to break it
 4 PROVE   the merge script runs every check,
           and CodeRabbit reviews the train on GitHub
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

**After the last row, the polish loop.** Each round takes one screen, starting with the one testers wrote about most.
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

**Who has which plan in the test (AMIT, 26 December, 22:14):** every tester gets the **$20 plan** for free, his "voucher". Amit has the **$50 plan**. "Limit the usage to what the tools can actually do": a person only sees what really works. The gift asks for no card and never turns into a paid plan by itself.

| AI use in the test | Limit | From |
|---|---|---|
| Each tester | $10 a month, and $1 a day | EXTRAPOLATED: OmniAgent's testers get half of the price of their plan. The same half of $20 |
| Amit's side: he, the agent account, all tests | $20 a day at most, all together | AMIT, for OmniAgent, and "the same thing for TempoFlow" |

Until row 36 is live there is one limit for everybody together. It is $5 a day now, and may go up to $20 while testers are in.

## 8. Limits

All limits of [tempo-run.md](tempo-run.md), section 5, stay. In short: no change to tempoflow.dev except by the road in section 2b, the limits of section 7 on answers, keys by name only, nothing deleted, no check made weaker, nothing personal in the repo.

## 9. Open for Amit

1. **Plan my week** on a Sunday evening, step by step. Until then: the draft in PRD 16.4.
2. **Day one of the first testers:** what they see, and what he wants to ask them. Until then: row 6 as written, and one question after the first day: "Where did you get stuck?"
3. **The first agent Tempo directs.** Until then: the two agents inside Tempo, row 5. Agents outside Tempo wait.
4. **The $50 plan before live voice works,** and whether the $1 trial stays. Until then: shown, not sold.
5. **Real people's private words and the AI provider.** This is the one question that has to be answered before a real tester signs in. The PRD (R-09, gate G-1) lets only invented data go to the model until two things are confirmed in writing: no training on the data, and servers in Europe. What was found on 26 December:
   - **No training, nothing kept: yes, in writing,** in [DeepInfra's terms, sections 5 and 7(b)](https://deepinfra.com/terms). It keeps some data where the law asks for it or against abuse.
   - **Europe: no.** Its own [article](https://deepinfra.com/blog/data-sovereignty-ai-open-weight-adoption) speaks of data centres in the United States. The terms name no place.
   - So the gate does not pass as it is written. Only Amit can change it. Until 27 December: invented people only. **Decided by Amit, 27 December, 14:32: closed for the beta.** Every beta tester is in Israel, so the European standard is not needed for now. Invited testers in Israel may use their own words with DeepInfra in the United States. A page before the first use says where the words go and that it is an AI; only invited people in Israel are let in; the gate comes back before anybody in Europe is let in. Built as the row first-words (crew C).
6. **How long the free plan lasts for a tester.** Until then: until he ends it.

## 10. Later

Email and other apps through Executor (beyond the calendar of row 65), agents outside Tempo, widgets, help with the tone of a text, body doubling, a larger plan.

Voice, study tools, games and the helper that looks ahead are not "later" any more: approved on 27 December, 15:46, in [features-27-dec.md](./features-27-dec.md). They start when gate S there is green.
