# Open Design prompt — Tempo Flow on the Zen design (8 Nov 2026)

## Verdict

Upload the whole `design-pack` folder to Open Design, paste the prompt below, and leave it running. It first rebuilds the coming-soon page **identical** to the reference and lays out the design system, then **stops for your review**. After you approve, it builds the 82 app screens as **HTML** in 6 batches, running the polish loops after each batch. The HTML is the baseline you upload to the converter for TypeScript/React.

## Where to run it / what to attach

- **Where:** Open Design, a new project.
- **Attach:** the whole folder `Downloads\tempo-design-2026-11-08\design-pack\`: `00-READ-ME-FIRST.md`, `PRD-TEMPO-FLOW-SCREENS.md`, `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json`, `tokens.css`, `screens.json`, `VERIFICATION-LOOPS.md`, `screens/` (83 files), `reference/` (HTML, screenshots, logo SVGs), `examples/` (front page, pricing, about, contact, plus the depth recipe) and `verify/`.

## The prompt

Paste from here:

```
You are building Tempo Flow's screens as HTML. Tempo Flow is an ADHD-friendly daily planner and executive-function coach: a Markdown note-taker with a built-in coach, in English and Hebrew (left-to-right and right-to-left). The first user is dyslexic and listens with read-aloud. The look is calm Edo-period Zen: washi paper, sumi ink, wave indigo, sakura, a wooden metronome mascot, and a still T-shaped metronome logo.

STEP 1. READ EVERYTHING FIRST
Read every file before you draw anything, in this order: 00-READ-ME-FIRST.md, PRD-TEMPO-FLOW-SCREENS.md, RULES.md, DESIGN.md, SCHEMA.md, tokens.json, screens.json, VERIFICATION-LOOPS.md, then every file in screens/. Open the pages in reference/ in a browser and scroll through them so you see the motion.
These files are the spec. Authority when they disagree: RULES.md > the screen's spec file > DESIGN.md > PRD > this prompt. Never add a screen, feature, component, state or string that the files do not name. Where a file says OPEN, build what it describes, label it "OPEN" on the page, and do not decide it yourself.

STEP 2. OUTPUT FORMAT: HTML
Each screen is one self-contained HTML file named exactly like its spec file (today-today.html). This HTML will be converted to TypeScript/React later, so:
- semantic elements (header, nav, main, section, form, label, button);
- every colour, size, space, radius, shadow and duration through var(--tp-*) from tokens.css; no hard-coded hex values;
- data-component="Name" on every repeated part, using the component names in SCHEMA.md §4 and the specs;
- strings exactly as in the spec, with data-i18n keys where the spec gives them;
- motion in CSS, plus one small vanilla script for the in-view trigger (add class tf-on when 35% visible) and for live demo states. No frameworks.
For each screen, show every state its spec lists, at 390 px and 1280 px, in English and in Hebrew (a state switcher on the page is fine).

STEP 3. FIRST: THE COMING-SOON PAGE, IDENTICAL, AND THE SYSTEM. THEN STOP
a) Rebuild screens/public-coming-soon.md as HTML that is IDENTICAL to reference/A-ukiyo-e-glass.html: same sections, order, copy, layers, spacing and motion. Then do the Version B skin identical to reference/B-sumi-e.html, and the Hebrew hero identical to reference/A-hebrew-hero.html. Do not redesign or reword anything. Run the "identical" test in that spec.
b) Lay out the design system from DESIGN.md and tokens.json: colours (A light, A dark, B), type, spacing, radius, shadows, liquid glass with its fallback, the logo, the mascot in its four states (still and as scenes), the WaveBand, and every base component in every state, in EN and HE.
Run all four verification loops on both. Then STOP and wait for Amit's review. Do not start any app screen until Amit approves.

STEP 4. THEN THE APP SCREENS, IN BATCHES
After approval, build these batches in order. Work on the screens inside a batch in parallel.
- Batch 1 (alpha, 18): sign-in-sign-in, sign-in-sign-up, sign-in-link-sent, sign-in-approval-pending, sign-in-onboarding, public-landing, public-about, public-changelog, system-offline, system-empty-states, settings-profile, settings-preferences, settings-privacy, settings-memory, settings-memory-import, settings-ask-founder, billing-billing, billing-trial-end.
- Batch 2 (alpha, 11): today-today, today-brain-dump, today-journal, today-insights, today-activity, today-notifications, chat-coach-panel, chat-coach-thread, chat-coach-history, search-search, search-command-palette.
- Batch 3 (alpha, 14): notes-notes-list, notes-page-editor, notes-new-page, notes-daily-note, notes-weekly-page, tasks-tasks-list, tasks-task-sheet, tasks-goals, tasks-goal-detail, tasks-goals-progress, tasks-projects, tasks-project-detail, tasks-project-kanban, tasks-nags.
- Batch 4 (alpha, 13): calendar-calendar, calendar-plan, habits-habits, habits-habit-detail, habits-routines, habits-routine-detail, modules-modules, modules-module-preview, modules-templates, modules-template-builder, modules-template-run, modules-template-editor, modules-template-sketch.
- Batch 5 (MVP mobile, 13): mobile-today, mobile-capture, mobile-coach, mobile-voice-call, mobile-tasks, mobile-notes, mobile-journal, mobile-habits, mobile-calendar, mobile-routines, mobile-templates, mobile-settings, mobile-onboarding.
- Batch 6 (Gen 1 and Gen 2, 13): chat-voice-call, settings-byok, mobile-study-decks, mobile-study-review, mobile-study-test, mobile-study-stats, mobile-enable-push, mobile-notification-prefs, desktop-settings, desktop-onboarding, marketplace-marketplace, marketplace-plugin-detail, billing-family-plan.
Each spec file has a "Design layer (8 Nov)" section on top: it wins over the original 2 Nov text underneath, which holds the purpose, components, states and exact strings.

STEP 5. THE NEW RULES TO GET RIGHT
- Sign-up has two ways in: the free "Ask to join" (the one main button; Amit approves each person) and the secondary "Start now with the $1 trial" (instant access). Approval-pending offers "Skip the wait". Use the exact new strings in those spec files.
- Today is the dashboard. It shows the mascot status with its word, at most 4 big things, and in overwhelm the still wave band on the Next up card with "Make it smaller".
- Inside the app the mascot never swings; it cross-fades between states in 240 ms. Scenes play only on marketing pages and in the onboarding header.
- Nothing loops a steady rhythm, ever. Reduced motion stops everything.
- The logo is always the still T-metronome from reference/tempo-logo-*.svg.

STEP 6. POLISH: RUN THE VERIFICATION LOOPS AFTER EVERY BATCH
After each batch, run the four loops in VERIFICATION-LOOPS.md on every screen in it:
- Loop 1: run verify/verify-polish.mjs on each HTML file if you can run code; otherwise do each of its checks by hand.
- Loop 2: the spec check (every component, state and string).
- Loop 3: the style-guide check (DESIGN.md and RULES.md).
- Loop 4: the polish pass (feel, focus, read-aloud, nothing AI-looking).
Fix everything, then run Loop 1 again. Repeat until one full round finds nothing. If a screen fails the same loop three rounds in a row, stop working on it and list it for Amit with the reason. Only then start the next batch.

STEP 7. QUALITY BAR
If you have anti-slop or impeccable-design skills, follow them. If not, apply their criteria directly: a strict grid on the 4 px scale; depth in planes (glass over watercolour, real shadows), never flat cards on nothing; texture on the ground, the characters and page titles only; no purple gradients, glowing blobs, stock 3D, emoji decoration or stray accent colours. Indigo (A) or vermilion (B) only on the one main action per screen and the focus ring. Every state has a word, never colour alone.

STEP 8. HAND BACK
When every batch is done, hand back:
1. the coming-soon HTML (A, B, Hebrew hero) and the design system;
2. every screen as HTML, named exactly like its spec file;
3. the loop results per batch (Loop 1 output, and what Loops 2–4 found and fixed);
4. a list of anything you changed, anything you could not do, every place you labelled OPEN, and anything that failed three rounds, each with its screen file name.
```

Paste to here.

## What to check

- [ ] It read the whole folder and opened the reference pages before building.
- [ ] Coming soon is identical to the reference (A, B, Hebrew hero) and passed its test.
- [ ] It stopped after coming soon plus the system and waited for your review.
- [ ] Every screen is a separate HTML file named like its spec, using `var(--tp-*)` only.
- [ ] Every screen has every state, at 390 and 1280, in EN and HE.
- [ ] Sign-up and approval-pending show both ways in (free approval, $1 trial).
- [ ] Inside the app the mascot never swings; nothing loops a steady rhythm anywhere.
- [ ] Each batch came back with its loop results and a list of OPEN items.

## Open questions

1. Once you name the HTML→React converter, I'll add a STEP 9 that gets the HTML ready for it.
2. Should Open Design build both themes for every app screen, or only the default theme (A) with B as a token swap? The prompt currently asks for B only on the landing and the system.
