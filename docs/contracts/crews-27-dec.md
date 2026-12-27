# The run from 27 December: three crews, four shells, two kinds of testers

State: **GO** by Amit, Sunday 27 December, 11:37 (09:37 UTC), in the planning chat. It replaces section 2, 2a and the pace in 2b of [week-28-dec.md](./week-28-dec.md). The rows, their done checks and the polish rules there still count. Times are Israel time. AMIT = his words. EXTRAPOLATED = filled in by the planning chat, he may change it.

## 1. His words

The question he answered (11:26): "Do you want me to start the three Boat machines with Astra now, and let the lead update the preview and live sites, including their databases, every five hours without your label?" with, just above it, the conditions: only when every test passes and CodeRabbit approves, a copy of the database first, and back to the old version if something breaks.

AMIT, 11:37: "Yes to the above, but with a few caveats." Then, in short:
- "one agent, the Opus agent, controls three different Cloud Room sessions"
- "Each boat session should aim to run for 3 hours straight and then deploy to preview, so basically every hour it pushes"
- Electron "built separately in Cursor": one agent Mac, one Windows, one Linux, one "headless from the same contract". Cursor tests the Expo shells in its iPhone and Android emulators
- "The boat.dev writes the TypeScript and React frontend and backend, and then the shells convert that into the Expo app"
- "set up in my rig a tester. You'll both have the Cursor testers in the cloud, but also the testers on the rig for the full-stack web application"

AMIT, 01:20 the same day: all screens redone first in the newest design, to preview and to the live site. Then "animation sprites and interactivity". Then "artifacts and dashboards, so you can create the custom dashboards for different users".

## 2. Who does what

```
            Opus lead (one, on the server)
      directs, merges, releases, writes no feature
        |               |                |
   Cloudroom        Cloudroom        Cloudroom
   crew A           crew B           crew C
   tempo-boat-a     tempo-boat-b     tempo-boat-c
   ~10 Astra        ~10 Astra        ~10 Astra
        \               |               /
         one pushed branch for each row
                        |
   Cursor cloud:  Mac | Windows | Linux | headless
   Testers:       Cursor cloud (shells, phones)
                  Amit's desktop (whole web app)
```

| Who | Rows, in this order |
|---|---|
| **Crew A** | First what was saved in the pause and is nearly done: "Plan my day with me", 23, 35, 36, 6, 3, 8, and part 1 for the live site (#2341). Then 18, 19, 20, 21, 22. Then 1, 2, 7, 11 |
| **Crew B** | 24, 25, 26, 28, 34 (drawings and saved work are on `cloud/look-*`), then 27, 29, 30, 31, 32, 33. Then every other page a person can open that has no row yet, from the list of routes |
| **Crew C** | 37 (the shared contract), 14, 15. Then 9, 10. Then 38, 39, 40 |
| **Cursor, four agents** | 41 Mac, 42 Windows, 43 Linux, 44 headless. Contract: [shells.md](./shells.md) |
| **Tester on Amit's desktop** | 45 |

New rows. The done check follows the same form as in the week plan.

| Nr | What a person can do afterwards | Files | Done check |
|---|---|---|---|
| 37 | Nothing new to see: web, phone and desktop speak to the server in one way | `packages/core/**` | Types and calls for sign-in, today, tasks, capture and coach come from one place. The web app uses them for Today with no change on the screen. The phone app builds with them |
| 38 | Feel that Tempo answers: small original drawn characters, and things that react to a touch | `components/motion/**`, `public/art/**`, and small hooks in finished screens | Own art only, no other product's character. Starts only for a screen whose look is merged. With reduced motion everything stands still. Nothing repeats in a rhythm. No screen gets slower than 100 ms by it |
| 39 | Choose a ready dashboard that fits you | `components/dash/**`, `lib/dash/**`, one migration | Five ready ones (EXTRAPOLATED: a calm day, a student, a job with many projects, habits and energy, someone who directs agents). Pick one, move a card, reload: it stays. Uses the person's own data only |
| 40 | Say "make me a dashboard for my exams" and get one | the same folders, and the coach's tool list | Drawn from Tempo's own catalogue of parts (PRD F-28), never free code. Shown first, kept only after Accept. Runs on Tempo's model with the same limits. A broken answer never breaks the page |
| 45 | Trust that a brand-new person was here before you | no product files | section 6 |

**Rules for sharing.** One row, one branch, one builder. The lead alone opens the frozen files. Database steps get their numbers from the lead. Screens start from `wave5/tempo-style`, so nobody waits for its merge. A row that two crews could touch belongs to the crew in the table.

**Builders are Astra. Reviewers come from another company:** Cursor's Grok on the machine first, then Opus. Claude builds nothing.

## 3. How many at once

- Start with five builders on each machine. Add one at a time up to ten while at least 2.5 GB is free, up to fifteen if it stays calm (EXTRAPOLATED).
- **Testing is the narrow part, not writing.** At most two heavy commands at once on a machine. The whole check runs on Amit's desktop: under 20 minutes when it is free, 82 minutes when other work ran beside it.
- An empty place with a free row is a fault: fill it.

## 4. The pace

| When | What |
|---|---|
| **Every hour** | Each crew pushes what passed its second look. The lead puts it in one train, runs the whole check, asks CodeRabbit once, and merges it into the work branch |
| **Every 3 hours** | The preview moves to the newest work branch that passed everything. Then the private test link, with a copy of its data first |
| **Every 5 hours** | The live site, if section 5 holds. Else it waits for the next turn, and the report says why |

- Nothing moves just because the clock says so. A train that fails is left out, the next one goes.
- CodeRabbit: one question an hour fits its limits for about two days (50 reviews in a week, then slower). Never `--use-credits` or usage pricing.
- Until the three parts of the December build are in, those parts ARE the releases (week plan, section 2b). At most 280 files each. Part 1 goes first.

## 5. When the lead may release alone

Every line must be true, checked by a script and written into the status file before the merge:
1. All required checks are green on the exact commit.
2. CodeRabbit's state is APPROVED on the exact commit. A green mark is not enough. No open thread.
3. The same commit stood on the preview for at least 30 minutes, and the walk of a brand-new person passed there.
4. A fresh copy of the live database exists, and it was opened once to see that it can be read.
5. The way back is ready: the last good build, and an undo for each database step.
6. No open finding of the kind "one person can see another person's things", lost words, or a wrong answer about medicine or a crisis.

Then the lead adds `release-approved` itself, with a comment: "Added by the build lead on Amit's standing yes of 27 December, 11:37. Conditions 1 to 6: true." It never pretends that Amit looked.

After the release: walk the live site within ten minutes. If signing in, Today, saving or the front page fails, go back at once and tell Amit.

**Database steps** on the preview and the live database: yes, only ones that add, each with an undo, each tried first on a copy.

**Still Amit's alone:** real private words of testers to the AI model (PRD R-09 and section 13.4 are not changed, so new sign-ups stay on the waiting list), payments, prices, any money, keys, his accounts at Apple, Google, Expo and Railway, turning a check off, and deleting anything.

**Stop word:** when Amit says stop or pause, everything stops as on 27 December, 01:22.

## 6. Testers

- **On Amit's desktop:** one tester in a fenced folder. It starts the whole web app and its own throwaway database from the newest work branch, plays a brand-new invented person in a real browser at 390 and 1280, day and night, and writes down what is broken, unclear or ugly. Practice model, or the real one inside the day's limit. It never repairs, never touches a hosted system, and uses at most 6 GB and four processor cores, at low priority. Amit's own work goes first.
- **In Cursor's cloud:** the Mac agent tries the phone app in the iPhone simulator, the Linux agent in the Android emulator, as soon as row 14 is pushed. Each tries its own shell.
- What a tester finds goes to the front of the next hour. The tester who walks a screen also writes its guide page (week plan, section 6).

## 7. How much Astra

- One account feeds everybody. Read the real number every hour: `account/rateLimits/read` of `codex app-server`.
- Known on 27 December: resets came on 26 December at 00:50 and on 27 December at 00:32. The next one is announced for the night to 28 December, by 02:00. After that there is only "for a few days", with no last day. UNKNOWN: how many.
- **While the next reset is announced:** use up to 95 percent before it.
- **When no next reset is announced:** at most 15 percent of the week in one day, until one is.
- Never buy more. Never an API key.

## 8. Machines and money

- Boat had 161 hours at 11:22. Three large machines use 6 an hour, so they last until about Monday 14:00. Amit tops up on Monday. Under 24 hours left: NEEDS AMIT. Under 6: save everything, stop B and C, keep A.
- Cloudroom sessions run on the Boat machines, so they need no cloud sandbox. If Cloud Credits go down by more than 200 a day, stop and look.
- Model answers inside Tempo: at most $20 a day together, $5 until more is needed.
- Cursor: included usage only.

## 9. What Amit hears

At 14:00, 17:00, 20:00 and 23:00, and at once when something is live, broken or needs him. Six short lines: done, being done, next, late, what is live now, what needs him.

## 10. Open, with the guess that stands meanwhile

1. CLOSED, 27 December, 14:32. The Europe rule: **Decided by Amit, 27 December, 14:32: closed for the beta.** Every beta tester is in Israel, so the European standard is not needed for now. Invited testers in Israel may use their own words with DeepInfra in the United States. A page before the first use says where the words go and that it is an AI; only invited people in Israel are let in; the gate comes back before anybody in Europe is let in.
2. CLOSED, 27 December, 15:46. Voice, study tools and the other new features are approved: rows 46 to 68 in [features-27-dec.md](./features-27-dec.md). Security comes first: no row of them starts before gate S there is green. Who builds what is in its section 6.
3. Which five ready dashboards. The guess is in row 39.
