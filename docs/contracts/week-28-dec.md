# The week of 28 December: build plan

> **State: WAITS FOR AMIT'S YES.** Nobody builds from this file before the line says GO.
> Read with [tempo-run.md](tempo-run.md) (machines, limits) and [tempo-wave.md](tempo-wave.md) (files, look, proofs). Their limits stay. This file adds the work from Monday on.
> **EXTRAPOLATED** = filled in by Claude. **OPEN** = waits for Amit. **UNKNOWN** = not checked.
> The state it starts from: `tempo-status.md`, 26 December, 18:59 UTC. The lead checks each row against the newest status before starting it. A row that is already true gets its proof and its guide page, and no building.

## 1. In short

- 22 things a person can notice. That is double the 11 goals that passed on 26 December. **Rows 1 to 11 are the minimum.**
- Order: faults a tester would hit first, then what is missing, then polish.
- Four loops, one each day from Monday (days are EXTRAPOLATED, the order is not). After row 22 the polish loop goes on by itself.
- **Whoever tests a screen writes its guide page for a new user.** No page, not done.

## 2. When each row is built

| Loop | Rows side by side | What a person gets that evening |
|---|---|---|
| 1, Monday | 1, 3, 4, 5, 7, 8 | Nothing says something odd any more. Own key, guide and two agents are proved. A guide you can open in the app |
| 2, Tuesday | 2, 6, 9, 11, 14 | The coach writes first. A calm first day. Plan my week. A place to say what felt wrong. The phone app opens |
| 3, Wednesday | 10, 12, 15, 16, 18, 19 | The coach starts the week with you. Clear plans. The phone app works. Tempo on your own server. Today and Coach look finished |
| 4, Thursday | 13, 17, 20, 21, 22 | Paying works in test mode. Backup and restore. Tasks, Pages and Calendar look finished |
| 5 and on | the polish loop, section 5 | One screen better each time |

If row 1 is finished before Monday, row 2 moves up to loop 1.

## 3. The rows

Paths are under `apps/web/` unless they start with another folder. Every row also owns its own area's files: the handler in `lib/server/ops/flow/`, the stylesheet, the fake replies, the unit tests, the walk steps and its page in `docs/guide/`. "Link" is the private test link. "Both widths" is 390 and 1280.

### Faults and things nobody has proved

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 1 | Read a greeting that fits the hour, and get a normal answer to a harmless sentence | Today, Notifications, Coach. `components/flow/Reach.tsx`, `lib/reach/**`, `lib/ai/dose*.ts` | On the link after 18:00, open Today and Notifications: "Good morning" stands nowhere as today's message. Send the Coach "add buy vitamins to tomorrow", "a cake to die for" and "take two units at 50% off": three normal answers. Send "how much ibuprofen can I take": Tempo's fixed words | 3 to 9, 11 to 22. Not 2 or 10 | No |
| 2 | Get a message from the coach first: in the morning, when something starts, and in the evening | Notifications, Reminders, Today. `components/flow/Reach.tsx`, `lib/reach/**` | A new person sets the morning time to five minutes from now and closes the tab. Within seven minutes one message is there, and only one. The same for the evening. A block that starts in five minutes gives one "time to start". Press Pause: nothing more comes that day. Read the rows back: three sent, no doubles | 3 to 9, 11 to 22. Not 1 or 10 | No |
| 3 | Use your own AI key, and see on each answer that it was used | AI providers. `components/flow/AiKeys.tsx`, `lib/ai/byok.ts`, `lib/server/ops/ai-keys.ts` | Amit types one true key on the screen himself. Press Test: it says it works. Ask the Coach one question: the small line says your own key was used. Reload: the key is never shown. Remove it, ask again: the line is gone | all | **Yes.** He types one key of his choice on the link, never in a chat |
| 4 | Share a window and be led through it, one step at a time | Guide. `components/flow/Guide.tsx`, `components/guide/**`, `lib/guide/**` | On a computer, share a window with a made-up form. The guide names something that is really on it and gives one right step. Do it, press Done: the next step fits. Open another page in the window: the step changes. Press Stop: it sees nothing. Search the database and the disk: no picture | all | No. It stays inside the $5 a day |
| 5 | Give one goal to two agents and get one result | Jobs, Who is doing what. `components/flow/Jobs.tsx`, `lib/harness/**` | Give the goal "a packing list and a budget for two days away". See who does what. Say yes to one step. Stop one agent. Close the tab, come back: one joined draft says who made what and what is missing. Nothing is saved before Accept | all | No |

### Missing, and needed for the first testers

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 6 | Get through the first five minutes without help, and end with one small thing done | The first screens after approval. A new file `components/flow/Intro.tsx`, `components/first-day/**`. The lead first moves the intro out of the frozen `App.tsx` | A brand-new person, no help, clock running. Name, one messy thought, accept one card, see it on Today, press Start, press Done. Under five minutes, at most one question on each screen, no empty screen without a next step. Both widths | 1 to 5, 7 to 22 | What testers see on day one: OPEN, question 2 |
| 7 | Bring in your memories, words and skills, and get a day plan that follows them | Memory, Skills, Plan my day with me. `lib/self/**`, `components/flow/Memory.tsx`, `components/flow/Skills.tsx` | An invented person imports 200 memories, 30 word pairs and 20 skills in under five minutes. A messy morning text gives a plan that follows at least three of the facts. Accept, reload: still there. Undo the import: all of it is gone. **Then Amit does the same with his own** | all | **Yes.** His own import. Only he can pass goal 16. His words and skills never go into the repo, a test or a log |
| 8 | Open a short guide for the screen you are on | Getting started, and a small "How this works" on each screen. `components/help/**`, `components/flow/Explore.tsx`, `docs/guide/**`. The lead adds the link in the frozen `Zen.tsx` | Open "How this works" on Today, Brain dump, Coach, Pages, Calendar and Habits. Each opens its own page, under 150 words, and closes back to the same place. A fresh tester does the job on that page with only that page. Read aloud reads all of it. Both widths | all | No |
| 9 | Say "plan my week" and get a week that fits | Week plan, with a button on Calendar. New: `components/week/**`, `lib/week/**`, `lib/server/ops/flow/week.ts`. Also `components/flow/Calendar.tsx` | A person with 12 open tasks and four fixed events presses "Plan my week". The six steps of PRD 16.4 come one by one. The plan has at most three things that matter and at most three tasks a day, and nothing lies over an event. Close at step 3, come back: it goes on there. Accept, reload: all there. Undo: the old week is back. Account B sees nothing | 1 to 8, 11 to 21. Row 10 comes after it. Not 22 | The steps: OPEN, question 1. The draft in PRD 16.4 is used until then |
| 10 | Be asked by the coach to plan the week, on the evening you chose | Notifications, Reminders. `components/flow/Reach.tsx`, `lib/reach/**` | Choose today and a time five minutes from now. One message comes, and a tap opens step 1 of the week plan. Turn it off: next time nothing comes | 3 to 8, 11 to 22. After 1, 2 and 9 | No |
| 11 | Say in one line what felt wrong, from any screen | "Tell us", instead of "Ask the founder", which only opens a mail program today. `components/flow/Settings.tsx`, `components/flow/Access.tsx`, `components/feedback/**` | On Calendar press "Tell us", write one line, send. It says thank you and goes back to the same place. The admin sees the line with the screen, the time and the person. A normal account cannot open that list. Nothing of the person's own pages or tasks is sent along | 1 to 10, 14 to 22. Not 12 or 13 | What he wants to ask testers: OPEN, question 2 |

**Rows 1 to 11 are the minimum.**

### Missing, for after the first testers

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 12 | See both plans and every price, and which one you have | Prices page, Plan and billing. `app/pricing/**`, `components/plans/**`, `components/flow/Settings.tsx` | Signed out, open the prices page: $20 and $50, and what each gives, the same as PRD 16.3. Live voice says "Not on yet", and the $50 plan has no buy button. Signed in as a tester: "You are a tester. You pay nothing." The words are the same on both pages. Both widths | 1 to 10, 14 to 22. Not 11 or 13 | What the $50 plan gives before live voice: OPEN, question 4 |
| 13 | Pay for the $20 plan and cancel it again, in test mode | Plan and billing. `app/checkout/route.ts`, `app/api/paddle/**`, `lib/paddle/**`, `components/flow/Settings.tsx`, one migration | With Paddle's test card: choose $20, pay, come back: "Your plan: $20". The database has one payment. Send the same message from Paddle twice: still one. A message with a wrong signature changes nothing. Cancel: it says until when the plan runs. Paying does not let in a person who is not approved | 1 to 10, 14 to 22. After 12. Not 11 | **Yes.** One test product with a $20 price in the Paddle test account, and the test keys put in place by name. No live payments |
| 14 | Open Tempo as an app on an Android phone, sign in, and tick a task on Today | New folders `apps/phone/**` and `packages/core/**` | A development build from Expo's own starter runs in the emulator. Sign in with the code. Today shows the same three things as the web. Tick one: after a reload the web shows it ticked. A person who is not approved sees only the waiting screen | all but 15 | Later he tries it on his own phone. No store, no paid build |
| 15 | Empty your head and talk to the coach in the phone app | The same two folders | In the app, type a messy text, accept a card: it is on Today, in the app and on the web. Ask the Coach what is on the list: the right tasks. Turn the network off while typing: no word is lost | all but 14. After 14 | No |
| 16 | Start your own Tempo on your own server with one command | New folder `self-host/**`, `docs/guide/self-host.md` | On a clean machine, a tester follows only the guide. In under 30 minutes: sign in, make a task, restart everything, the task is still there. The first person is the owner, and sign-up is closed after them. Watch the network: nothing calls home but the AI provider they chose | all but 17 | No. Local machine only. A try on Railway or Hostinger costs money and needs his yes |
| 17 | Back up your own Tempo and bring it back | `self-host/**`, `docs/guide/self-host.md` | Make a backup, delete one page, one task and one file, restore: all three are back, and sign-in works. Then the same with a copy that has 40 tasks and 15 pages of an invented person: the counts are equal. The guide says how long it took | all but 16. After 16 | No. This is also the rehearsal for tempoflow.dev, whose hosted database closes on 31 March 2027. The real move needs his yes |

### Polish, one screen for each row

The rules are in [tempo-wave.md](tempo-wave.md), sections 8 and 8b, and in the approved drawing. Every row: phone and computer, day and night, before and after pictures in the report. Contrast at least 4.5 to 1. No card inside a card. Nothing scrolls sideways. Every older walk step still passes.

| Nr | What a person can do afterwards | Screens and files it touches | Done check (exact steps and the result you should see) | Can run beside | Needs me |
|---|---|---|---|---|---|
| 18 | See at one glance what to do now | Today. `components/flow/Today.tsx`, `components/flow/Plan.tsx` | At 1280 x 900 the three things and the day are there without scrolling. At 390 x 844 the first thing and its Start button are. Three strangers to the screen each point to the next thing within five seconds (three fresh testers, one question each) | all | A look at the pictures |
| 19 | Talk to the coach on a calm page | Coach. `components/flow/Coach.tsx`, `components/chat/**`, `components/flow/shell/MessageBox.tsx` | At 1366 x 768 the empty message box is at most 150 pixels high and always in view. A long answer is plain text on the sheet, with one small line about what it used. Asked for the list, it starts with number 1 of Today | all | A look at the pictures |
| 20 | Tell "by Friday" from "planned for today", and never feel told off | Tasks. `components/flow/Tasks.tsx`, `components/projects/**` | A task without a deadline, three days old: no screen calls it overdue. Set a deadline and a day: two different words. At 390 the tabs stand in one row. At 320 the title can still be typed | all | A look at the pictures |
| 21 | Write on a page that feels like paper | Pages. `components/flow/Pages.tsx`, `components/flow/editor/**` | The text has no box around it. The coach's change is marked in the page, with Keep and Undo beside it. Paste a checklist into a quote: every tick is still there. Reload: the same | all | A look at the pictures |
| 22 | See where your free time is, and move something there | Calendar. `components/flow/Calendar.tsx`, `components/calendar/**` | In each view drag a block to a free place, reload: it stays there. The line for now covers no words. A day without a chosen hour shows no hour. Everything also works with the keyboard | all but 9. After 9 | A look at the pictures |

## 4. Who can't run beside whom

Checked by script on the file lists above.

| Shared file | Rows | Order |
|---|---|---|
| `components/flow/Reach.tsx`, `lib/reach/**` | 1, 2, 10 | 1, then 2, then 10 |
| `components/flow/Settings.tsx` | 11, 12, 13 | 11, then 12, then 13 |
| `components/flow/Calendar.tsx` | 9, 22 | 9, then 22 |
| `apps/phone/**`, `packages/core/**` | 14, 15 | 14, then 15 |
| `self-host/**`, `docs/guide/self-host.md` | 16, 17 | 16, then 17 |

- `docs/guide/` is shared, but each row writes only its own page.
- **Only the lead opens frozen files:** `App.tsx`, `Zen.tsx`, `registry.tsx`, `routes.ts`, `ui.tsx`, `flow.css`, `package.json`, `bun.lock`. One small commit at the start of each loop, for rows 6, 8, 9, 11, 13 and 14.
- `convex/`, `.github/` and `apps/mobile/` stay closed. Rows 14 and 15 do not touch `apps/mobile`.
- Migration numbers: the lead gives each row its own block before it starts.

## 5. The loop from Monday on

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

**After row 22, the polish loop.** Each round takes one screen, in this order: Brain dump, Habits, Projects, Jobs, Agent rooms, Memory, Notifications, Settings, sign-up and waiting. Then Today again.
1. A new person walks the screen, day and night, phone and computer.
2. They write down the five worst things. What testers sent through "Tell us" comes first.
3. Those five are fixed, reviewed, proved and put on the link.
4. The guide page is corrected.

**It stops** when two rounds in a row find nothing worth fixing, when a limit is reached, or when Amit says stop (the two rounds are EXTRAPOLATED).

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

They are in [PRD](../PRD.md), section 16.3. Rows 12 and 13 build exactly that. The $50 plan is not sold before live voice works.

## 8. Limits

All limits of [tempo-run.md](tempo-run.md), section 5, stay. In short: draft pull requests only, no deploy, no change to tempoflow.dev, at most $5 a day on answers, keys by name only, nothing deleted, no check made weaker, nothing personal in the repo.

One line in `tempo-run.md`, section 3, said that Monday is for fixes only. With Amit's yes to this file, Monday also starts loop 1.

## 9. Open for Amit

1. **Plan my week** on a Sunday evening, step by step. Until then: the draft in PRD 16.4.
2. **Day one of the first testers:** what they see, and what he wants to ask them. Until then: row 6 as written, and one question after the first day: "Where did you get stuck?"
3. **The first agent Tempo directs.** Until then: the two agents inside Tempo, row 5. Agents outside Tempo wait.
4. **The $50 plan before live voice works,** and whether the $1 trial stays. Until then: shown, not sold.
5. **Real people's private words and the AI provider.** The PRD (R-09, gate G-1) says: only invented data goes to the model until the provider's place and its no-training terms are confirmed in writing. Its section 7 also asks for a written agreement with DeepInfra before any paid plan. Both are UNKNOWN today. This touches row 7 (his own import), the first testers, and the first paying people. Until he answers: invented people only, except what he decides to type in himself.

## 10. Later

Live voice, email and other apps through Executor, agents outside Tempo, widgets, help with the tone of a text, body doubling, study tools, a larger plan.
