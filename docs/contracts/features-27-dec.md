# New features, approved 27 December 15:46

Approved by the owner: the whole list and its order. This file is the contract. The facts about outside tools come from a study by reading only; nothing was tried. Each is marked CHECK FIRST where a crew must prove it before building on it.

**Read against the code by the lead, 27 December. Where the code says otherwise, section 8 corrects it and wins over the tables. Section 8 also says who builds what and the database-step numbers.**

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

## 6. Added 27 December 16:17, approved by the owner

The same rules and the same gate S. Rows 69 to 72 belong to group 1, rows 73 to 76 to group 2, row 77 to group 4. If time is short before 8 January, rows 73 to 76 wait, not the ones above them.

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 69 | See the one fact that matters first, and whether Tempo kept to their limits (crew A) | Each job result opens with one line, then each limit the person gave, kept or not kept, in words and a sign. A limit Tempo is unsure about says so | Limit 100, result 130: "over your limit" stands before "finished". A limit said unclearly: Tempo asks, it does not tick it | S |
| 70 | Say "less", "more" or "quiet until Monday" (crew A) | Off, few, normal, and a quiet-until date, by words or in Settings. The person can name things that always come through | Set "off", start three messages: none comes, all three wait in the app. The named one still comes. Monday: back to normal | S |
| 71 | Clear an old thing with "Already done" or "Not mine any more" (crew A) | Two buttons on each message, with Undo | Tap one: its follow-ups and repeats stop. Undo: they are back | S |
| 72 | Park a side thought and stay where they were (crew A) | One button during a task. The evening mode shows what was parked, with keep or drop | Park one in the middle of a task: the same step and timer are there. In the evening it shows | S |
| 73 | Get one small step when a job is stuck (crew A) | A "Your turn" card for each blocked job: one step, with the link, words and details ready. "Done" and "Still stuck" | Block a test job: one step shows. "Done": the job goes on. "Still stuck": a smaller step, not the same one again | M |
| 74 | Be ready before an appointment (crew A) | A card one hour before: why, what to bring, what to ask, when to leave. Only from the event and the person's own Tempo data. An unknown thing stays empty | A test event: the card comes in time and each fact names its source. No address: Tempo asks for the travel time | M |
| 75 | Send a link, a text or a picture to Tempo and get a short task (crew B) | Paste on the web first, the phone's share menu with row 66. One task, one first step, waits for a yes | A picture of a made-up letter gives the right date and one step. An unclear date: Tempo asks | M |
| 76 | Answer the morning message, and the plan changes (crew A) | Email answers, three actions only: done, move, smaller step | Each answer changes the right task once and sends one line back, with a way to undo it. A forged sender, a second copy and an old message change nothing. Nothing private is in the mail | M |
| 77 | Let a trusted person see only what they choose | Later, and only after its own security look. One task or goal, view only, an end date, a stop button. Never mood, health or missed things | A second account sees that one thing and nothing else. Stop: access ends at once | L |

Row 76 opens a new door into Tempo, so its security look comes before preview, not after.

## 7. What Muse, Perplexity and Headspace teach us (27 December, 16:40)

Seen as pictures on Mobbin: all Muse flows there, and a selection of Perplexity and Headspace. Ideas only: no words, art, characters, layout or colours of theirs. The look stays white and indigo. **Never a model, by the owner's decision: Slack, Pipedrive, Toggl Track.** Slack above all: many channels, counters and unread marks are the opposite of what Tempo wants.

### 7a. Four new rows

| Nr | What a person can do afterwards | Smallest version | Done check | Size |
|---|---|---|---|---|
| 78 | Get the whole day on one page, to read, hear or print (group 2, crew A) | Made from Tempo's own data: the first step, fixed times, near deadlines, one thing that can wait. Off until wanted. If the day changes later, one message, not many | A test day: one printed A4 page, nothing cut off. Read aloud works. Move an event after it was made: one message says what changed. A day with nothing in it says so kindly | M |
| 79 | Take a pause of one to three minutes, or say "something is on my mind" (group 2, crew C) | A breathing pause that also works with sound off and with motion off, and a talk with one question at a time, by voice or typing. Ends with "back to where I was" | Start it during a task: the same step waits afterwards. A crisis sentence takes the crisis path at once. Nothing from the talk goes into Memory without a yes. No score, no name for a feeling the person did not give, never called therapy | M |
| 80 | Work with a calm sound (group 3, crew C) | Three sounds made by code in the browser (brown, pink, rain-like), a volume, an end time | Plays 25 minutes without a gap, fades out, stops when the voice talks and comes back. No file from outside, no claim that it helps attention | S |
| 81 | Tell Tempo how to work in one project (group 3, crew B) | A project has its own short instructions, files and links. The coach uses them there and nowhere else | Project A says "explain in simple steps". Ask the same in A and in B: only A follows it. A file in A is never quoted in B. An instruction hidden in a file is not obeyed | M |

### 7b. Better versions of rows we already have

| Row | Add this | Seen in |
|---|---|---|
| 6, first five minutes | Tempo speaks first and asks one short thing at a time. Before it starts it says in three lines what it can do, that it can be wrong, and that the person decides. Connecting an app is an offer for later, never a gate | [Muse, first words](https://mobbin.com/flows/521dff1d-eb2c-4671-93c6-0783820a43b0), [what to know](https://mobbin.com/screens/6f49da05-5008-414f-9614-29f5486eb7ae) |
| 7 and 29, memory | After bringing things in, Tempo says what it kept and what it left out. Two clear parts: how Tempo behaves, and what it knows | [Muse, import](https://mobbin.com/flows/4303b196-3410-46b5-b190-4eedf85fa738) |
| 18, Today | A short path of at most three things, each with a rough length. The present one is big, the rest are thin lines, the done ones fold away. No numbers of other people, no counter | [Headspace, today](https://mobbin.com/screens/7353d7b5-887e-40a3-8cd5-f04fd2ebc28c) |
| 47 and 48, voice | One "Talk" button, always in the same place beside the message box. After the first talk one question: "start with voice next time?" | [Headspace, voice](https://mobbin.com/flows/9ea260a2-ba34-410f-82f8-1bd547c60379) |
| 54, goals | After saving: one small first step, then "remind you, or will you tell me?". A new goal close to an old one: "new, or part of that one?". Each goal has a plain history. No reminder is a good answer, not a gap | [Muse, goal](https://mobbin.com/flows/5aaa272c-b4a4-4337-a378-ba9e9e551158), [goal page](https://mobbin.com/flows/9bc25b7f-6192-426c-8e45-84300a832d86) |
| 56, what Tempo did | Working, waiting for you, done, not done. A job that failed says first what did NOT happen, then what is still the same, then one next step | [Muse, not done](https://mobbin.com/screens/f9bbaa38-6d3e-41ae-ae2a-3c24df226aa4) |
| 58, lessons | "Teach me this step by step" also works on a picture of any screen or page | [Perplexity](https://mobbin.com/screens/c66ae9b6-3348-48a6-a712-69020c975f9a) |
| 64, repeating jobs and ideas | Each job has one page: what it does, what it never does, the next time, the last results, off. Each idea shows what it would switch on before the yes | [Muse, idea](https://mobbin.com/flows/6ad9da4f-d13f-4a28-9fc4-5b78cfb4ad93), [runs](https://mobbin.com/screens/e48840d2-37e8-47da-94f2-eb02cac09652) |
| 66, phone | Widgets: talk, empty your head, the one next step. After the main screens | [Muse, widgets](https://mobbin.com/screens/ed8c24d9-3738-432e-9d7f-6b778bba6aeb) |
| 72, side thought | A side talk is kept apart from the main talk and is easy to throw away | [Muse, side chat](https://mobbin.com/flows/5fa848bb-b2f2-4910-af81-0e88fd497c4c) |
| all questions from Tempo | A few things to tap, always "Skip" and always room for own words. Perplexity asks two at once; Tempo asks one | [Perplexity, question](https://mobbin.com/screens/f721480e-fc00-48b9-b7c8-230aa6a526a2) |
| all finished jobs | One quiet line above the message box that opens the result. No red dot | [Perplexity, done](https://mobbin.com/screens/cd6ffcf2-6ec4-4954-92f5-ee98ea1e3a16) |

### 7c. What not to take

- **Machine words.** Muse shows file names, codes and search terms to the person. In Tempo no screen shows a file path, a code or a tool name. The technical steps are one press deeper, for those who want them.
- **Long grey answers in the chat.** Tempo opens with the one fact that matters (row 69) and folds the rest.
- **A feed to scroll, streaks, a stress score, "407 people are doing this", red dots, a bar that shows how much of the plan is used up.**
- Buying, a wallet, and keeping passwords for other sites.

### 7d. If time is short

Row 78 and the additions to rows 6, 18, 54 and 56 come first: they change what a person feels on day one. Additions to a row that is nearly finished become a small follow-up; nobody starts a finished screen again for them. Rows 79 to 81 may wait for the second stage.


## 8. What the code says, and who builds what (the lead's operational layer)

Read at the work branch of 27 December. This section is the lead's, not the contract's; it never changes a done check, only how the work is run.

### Corrections (unchanged from the first read)

| Row | The contract said | The code says, so this counts |
|---|---|---|
| 46 | A private service beside the web app | The preview and the live site run on Hostinger's Node hosting, where only the web app itself runs. A second service with two cores has no place there. Build and prove it with the self-host and test-link setup first. Until the owner names a place for the hosted sites, those keep the browser's voice, which exists today (`components/chat/ReadAloudButton.tsx`). The rest of the row does not wait |
| 47 | Turn speech into text on DeepInfra | No code for this exists yet. It needs its own kind of cost in the AI budget (per minute of sound), before the first real call. The sound itself is private: the page that says where words go must name it too |
| 48 | The old call moved off Convex | The call lives in `components/coach/voice/**` and `lib/voice-*.ts`, but only the old Coach screen opens it (`components/coach/CoachChat.tsx`), and its server half is in `convex/voice.ts`, which is read-only. So: new server parts on InsForge, the present browser parts kept, and a door from the present Coach. The table of voice leases exists already |
| 51 | The cards that exist today, moved out of `Explore.tsx` | True (`Study`, `components/flow/Explore.tsx`), but a rating is only kept until the page closes, and all cards stand on one page. Ratings and dates need a table of their own |
| 52 | PDF and Word | `lib/sources/extract.ts` refuses both on purpose: no reader has passed the licence rule. The licence check is therefore the first step. Text over 2,000 pieces is cut without a word (`lib/sources/chunk.ts`). Uploads stop at 10 MB |
| 54 | Three active goals at most | Nothing limits goals today. Goals somebody already has stay as they are; the limit counts only for goals with a next step |
| 56 | Joins on Activity | The present Activity is one of the numbers screens in `Explore.tsx`; `components/activity/**` is the old screen and is not used. The list gets its own file |
| 62 | Take a photo of a page | Pictures are kept but not read today. The picture models of the Guide go through the budget already; use that road |
| 78 | The whole day on one page | Built from the same data as Today; no new source. Printing is the browser's own print view of one page, no new package |
| 80 | A calm sound | Made in the browser with the Web Audio API; no file and no package. It fades with the voice of row 46/48 |
| 81 | Project instructions | One short text, files and links on a project; the coach reads them only for that project. An instruction found inside a file is data, never obeyed (same rule as words-from-outside) |

**Phone, until the lead says otherwise:** Expo is connected to this repository (folder `apps/phone`). No build is started, no pull request gets a label that begins with `eas-build`, and no `.eas/workflows` folder is added, because each of them can start a build by itself.

**Never a model for any screen (owner, 27 Dec):** Slack, Pipedrive, Toggl Track. Slack above all — channels, counters and unread marks are the opposite of Tempo.

### Files that two rows want

A row on the right starts only when the row on the left is in the work branch.

| First | Then | Shared |
|---|---|---|
| 19 and the new look of Coach | 46, 47, 48 (then 79) | `Coach.tsx`, `components/chat/**`, `shell/MessageBox.tsx` |
| 2, 10 and 30 | 49, 70, 71 | `Reach.tsx`, `lib/reach/**` |
| the new look of Today (18) | 50, 53, 55, 72, 78 | `Today.tsx`, `Plan.tsx` |
| 9 (week plan) | 53, 63 | what moves blocks in the day |
| 32 (join/look-explore), 8 | 51, 56, 69 | `Explore.tsx` |
| 52 | 57, 62, 75 | `lib/sources/**` |
| 51 and 57 | 58, 59, 60 | the study tables and the checked questions |
| 46 and 57 | 61 | the voice service, the passages |
| 39 | 55 | the choice of what Today shows |
| 1, 5 | 64, 73, 74, 76 | jobs and messages |
| the project screen | 81 | `Tasks.tsx`, `components/projects/**` |

While the owner has not said yes to the drawings of the new look, the rows that change Today and Coach begin with their server parts, their data and their tests, and put the screen on last.

### Who, and the numbers for database steps

Order inside a crew: gate-S repairs first, then voice, then group 1, 2, 3, 4. A row of 7a/7b that only adds to a nearly-finished screen is a small follow-up, never a restart (7d).

| Crew | Rows in order | Steps |
|---|---|---|
| A | 49, 50, 69, 70, 71, 72 (g1); 53, 54, 55, 56, 73, 74, 76, 78 (g2); 63 (g3); 64, 65, 77 (g4) | 20270102100000 to 20270102100900 |
| B | 51, 52, 75 (g1); 57 (g2); 58, 59, 60, 62, 81 (g3) | 20270102110000 to 20270102110900 |
| C | 46, 47, 48 (voice), 79 (g2); 61, 80 (g3); 66, 67, 68 (g4) | 20270102120000 to 20270102120900 |

The 20270101 range is kept for the gate-S repairs (leaving-2 holds 20270101120000 to 120400). Row 77 waits for its own security look; row 76 opens a new door, so its look comes before preview.

Shared by all, opened by the lead only: `components/flow/App.tsx`, `registry.tsx`, `routes.ts`, `ui.tsx`, `flow.css`, `lib/ai/budget.ts`, `lib/ai/provider.ts`, the coach's tool list, `package.json`.
