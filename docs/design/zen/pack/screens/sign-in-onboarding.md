# Onboarding — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | onboarding | marketing | scenes | yes | yes | `web: (bare)/onboarding` | TFV2-0061 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Auth layout: one paper card (radius 20, soft card shadow) centred on the washi ground. The ground keeps its paper-fibre grain only; no watercolour (RULES H5).
- Card top: the logo (30 px T-metronome) next to the brand text, then the title in Newsreader 500 (page-title texture allowed), then the lede in muted ink.
- Above the title sits a 64 px metronome in `steady`, still, no swing (`small-still`). On link-sent and approval-pending it is `resting` with its tea.
- One main button (indigo in A, vermilion in B). Everything else is an outline pill or a text link.
- Motion: the card fades in and rises 8 px in 240 ms on load. No scenes, no wave.

**Screen-specific:**

- **Onboarding is the bridge** (DESIGN › App screens): it may use marketing motion. No new step is added: the five steps of the 2 Nov spec stay as they are.
- The header of step 1 introduces the metronome: the four scenes (steady → wobbly with the wave → leaning → resting) play once, in a row, above the step's content, using the landing's line "The metronome shows how you're doing. Tempo's job is to keep it steady." They never block the step. (EXTRAPOLATED: placement and reuse of the landing line.)
- Watercolour is allowed behind step headings. The mascot in later steps is `steady` and still. The last step lands on Today, where app rules take over.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] Scenes start at 35% in view and play once; nothing loops a steady rhythm.
- [ ] The wave appears only in its allowed place on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/sign-in-onboarding.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/onboarding` (`apps/web/app/(bare)/onboarding/page.tsx` + `apps/web/components/onboarding/OnboardingFlow.tsx`, both exist on integration) · **Layout:** Auth (bare, no app shell) · **v3 file:** `docs/design/v3/screens/web/onboarding.html`
**Built by:** TFV2-0061 (screen) · TFV2-0020 (EN/HE baseline + RTL) · Dial (shared component, named in SPEC)

### Purpose
A new person sets language and reading font, a name for the coach, the coach dial, a first brain dump and privacy, in five short steps.

### Who sees it and when
- A person who has just signed in for the first time and has not finished onboarding (TFV2-0061 GOAL; APP-FLOW §1 lists `/onboarding`).
- A refresh mid-flow resumes on the saved step (TFV2-0061 TESTS).
- "Start using Tempo" on step 5 sends them to `/today` (TFV2-0061 STEPS 2).

### Components
- **AuthCard** (TFV2-0052, via the bare Auth layout): brand "Tempo", the step content, foot.
- **Progress line** "Step {n} of 5", in words and numbers (TFV2-0061 SPEC).
- **Step 1, Radio groups** (TFV2-0118; v3): Language (English / עברית, "Right to left") and Reading font (Standard / Dyslexia-friendly, each with a one-line description). Both apply at once.
- **Step 2, Field** (v3): "Your name (optional)", help "Only the coach uses it, to talk to you." Optional.
- **Step 3, Dial** (TFV2-0119, shared component): 0–10, number and word (Quiet 0–3, Steady 4–7, Push 8–10). Starts at 4.
- **Step 4, Textarea** (TFV2-0114; v3): "Brain dump (optional)", help "One thought per line, or all in one line. Both work."
- **Step 5, Switch** (TFV2-0116; v3): "Share usage analytics", default Off. Plus the privacy text and the "not a therapist" line.
- **Buttons:** Back (from step 2), "Skip for now" (optional steps), primary "Continue" / "Start using Tempo" on step 5 (TFV2-0061 SPEC; v3 flow 7).
- **Error alert** and **Offline banner** (v3 `StateError`, `StateOffline`; TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Step 1 with "Step 1 of 5", language and font choices, Continue. | TFV2-0061 SPEC; v3 |
| loading | While the profile loads: not described. | OPEN onboarding-5 |
| empty | Name and brain dump left blank: allowed; "Skip for now" moves on. | TFV2-0061 SPEC; v3 flow 3, 5 |
| saving | Primary button reads "Saving…", disabled. | TFV2-0061 SPEC; v3 `?state=saving` |
| error | "Couldn't save this step. What you entered is still here." The entered text stays. | TFV2-0061 SPEC + TESTS |
| offline | Banner "You're offline. Your choices are kept and save when you're back." Choices are kept. | TFV2-0061 SPEC; v3 flow 8 |
| success | Step 5 "Start using Tempo" saves and goes to `/today`. | TFV2-0061 STEPS 2 + TESTS |
| disabled | Primary button while saving. Back is hidden on step 1. | v3 flow 1, 8 |
| resume | A refresh opens the saved step. `?step=1..5` opens a step directly. | TFV2-0061 TESTS; v3 header |
| Hebrew chosen | `dir="rtl"` at once and all copy flips. | TFV2-0061 TESTS |
| dyslexia font chosen | Reading font changes at once. | v3 flow 2 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0061) — these win where the v3 file differs
| EN | HE |
|---|---|
| Step {n} of 5 | שלב {n} מתוך 5 |
| Continue | המשך |
| Start using Tempo | להתחיל להשתמש ב-Tempo |
| Saving… | שומרים… |
| Couldn't save this step. What you entered is still here. | לא הצלחנו לשמור את השלב הזה. מה שכתבת עדיין כאן. |

### Full string table from `docs/design/v3/screens/web/onboarding.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `step` | Step | שלב |
| `of` | of | מתוך |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | Your choices are kept and save when you're back. | הבחירות שלך נשמרות ויישמרו כשהחיבור יחזור. |
| `err.title` | Couldn't save this step. | לא הצלחנו לשמור את השלב הזה. |
| `err.body` | What you entered is still here. Try Continue again. | מה שכתבת עדיין כאן. נסו ללחוץ שוב על המשך. |
| `s1.title` | Welcome. Let's set Tempo up for you. | ברוכים הבאים. בואו נתאים את Tempo בשבילך. |
| `s1.lede` | Five short steps. You can change all of this later in Settings. | חמישה שלבים קצרים. אפשר לשנות הכול אחר כך בהגדרות. |
| `lang.legend` | Language | שפה |
| `lang.he.hint` | Right to left | מימין לשמאל |
| `font.legend` | Reading font | גופן קריאה |
| `font.std` | Standard | רגיל |
| `font.std.hint` | Calm, roomy text. | טקסט רגוע ומרווח. |
| `font.dys` | Dyslexia-friendly | ידידותי לדיסלקציה |
| `font.dys.hint` | Heavier letter bottoms and more space between letters. | תחתית אותיות כבדה יותר ויותר רווח בין האותיות. |
| `s2.title` | What should the coach call you? | איך המאמן יקרא לך? |
| `s2.lede` | A first name or a nickname. You can skip this. | שם פרטי או כינוי. אפשר לדלג. |
| `name.label` | Your name | השם שלך |
| `optional` | (optional) | (לא חובה) |
| `name.help` | Only the coach uses it, to talk to you. | רק המאמן משתמש בו, כדי לפנות אליך. |
| `s3.title` | How much should the coach push? | כמה המאמן ידחוף? |
| `s3.lede` | Quiet waits for you to ask. Steady checks in now and then. Push nudges more often. | שקט מחכה שתבקשו. יציב בודק מדי פעם. דוחף מזכיר לעתים קרובות יותר. |
| `dial.label` | Coach dial | חוגת המאמן |
| `dial.of` | of 10 | מתוך 10 |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דוחף |
| `dial.help` | You can change this any time, even in the middle of a chat. | אפשר לשנות בכל רגע, גם באמצע שיחה. |
| `s4.title` | What's on your mind right now? | מה יש לך בראש עכשיו? |
| `s4.lede` | Get it out of your head. Messy is fine. It becomes your first page in Inbox, and the coach can help sort it. | להוציא את זה מהראש. מבולגן זה בסדר. זה יהפוך לדף הראשון שלך בתיבת הדואר הנכנס, והמאמן יכול לעזור לסדר. |
| `dump.label` | Brain dump | שפיכת מחשבות |
| `dump.help` | One thought per line, or all in one line. Both work. | מחשבה בכל שורה, או הכול בשורה אחת. שתי הדרכים עובדות. |
| `s5.title` | Your privacy | הפרטיות שלך |
| `s5.lede` | Tempo remembers only what helps the coach help you. You can see every memory, forget any of them, and export them all. | Tempo זוכר רק מה שעוזר למאמן לעזור לך. אפשר לראות כל זיכרון, למחוק כל אחד, ולייצא את כולם. |
| `an.label` | Share usage analytics | שיתוף נתוני שימוש |
| `an.help` | Which screens get used, never what you write or say. Off unless you turn it on. | באילו מסכים משתמשים, אף פעם לא מה שכותבים או אומרים. כבוי אלא אם מדליקים. |
| `switch.off` | Off | כבוי |
| `s5.note` | The coach is not a therapist. If things get very hard, it stops coaching and shows real places to get help. | המאמן הוא לא מטפל. אם נהיה ממש קשה, הוא מפסיק לאמן ומראה מקומות אמיתיים לקבל עזרה. |
| `back` | Back | חזרה |
| `skipstep` | Skip for now | דילוג לעכשיו |
| `next` | Continue | המשך |
| `dump.ph [placeholder]` | Call the bank. Reply to Noa. Buy milk. That thing for Thursday… | להתקשר לבנק. לענות לנועה. לקנות חלב. הדבר ההוא של יום חמישי… |
| `finish` | Start using Tempo | להתחיל להשתמש ב-Tempo |
| `saving` | Saving… | שומרים… |
| `switch.on` | On | פועל |

### Design tokens used
- Card `--tp-paper` on `--tp-ground`; radius `--tp-radius-xl` (20 px) for the card, `--tp-radius-lg` (14 px) for inner cards, `--tp-radius-md` (10 px) for buttons and inputs (TFV2-0061 SPEC).
- Ink `--tp-ink`, muted `--tp-ink-muted`; accent `--tp-accent` with `--tp-on-accent` on the primary button only (TFV2-0061 SPEC).
- Type `--tp-text-md`, `--tp-text-lg`, `--tp-text-xl`; fonts `--tp-font-sans` (Source Sans 3 / Assistant), numbers `--tp-font-mono` (IBM Plex Mono) (TFV2-0061 SPEC).
- Control outlines `--tp-line-control`; dial track `--tp-sunken`; error `--tp-danger`; offline banner `--tp-caution-wash`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch target `--tp-touch`. Spacing `--tp-space-*`.
- No new colours (TFV2-0061 DO_NOT).

### Interactions, keyboard and screen reader
- Language → `preferences.update({ locale })`; the page flips RTL/LTR at once (TFV2-0061 STEPS 3).
- Dial → `coach.setDial`. First brain dump → `notes.create` / `notes.update`. Finish → `users.completeOnboarding`, then `/today`. Reads `users.getProfile` and `coach.getSettings` (TFV2-0061 MUTATES).
- Each step saves on Continue; a refresh resumes on that step (TFV2-0061 STEPS 2 + TESTS).
- Focus moves to each step's heading when the step changes (v3 flow 7).
- Radio groups use arrow keys; arrows swap in RTL. The dial has `aria-valuetext` "{value} of 10, {word}" (TFV2-0119).
- The switch states On / Off in words. The step count is text, not only a bar.
- Hebrew: `lang="he"`, `dir="rtl"`; numbers stay LTR (TFV2-0020).

### Motion
- Step change and button press only. Press: 1 px down, 98% scale, `--tp-dur-fast`. Dial thumb ≤250 ms (TFV2-0119). Max 250 ms (TFV2-0061 NUMBERS; DESIGN §7).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** card full width inside a `--tp-space-4` gutter. One step per view. Buttons full width; primary last. No sideways scroll.
- **1280:** card centred on the ground, same width rule as the other auth screens.
- Playwright runs every assertion at 390×844 and 1280×800, EN and HE (TFV2-0061 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0061 | Onboarding screen | MVP | |
| TFV2-0020 | EN/HE baseline + RTL | MVP | |
| TFV2-0119 | Dial 0–10 | MVP | shared component |

### OPEN
- OPEN onboarding-1: The ticket uses `(bare)/onboarding` (exists); the v3 file says `(auth)/onboarding`. The ticket wins. Confirm. (TFV2-0061 SCOPE vs v3 header)
- OPEN onboarding-2: The ticket names `users.*`, `coach.*`, `notes.*` and `preferences.update`; the v3 file names `profiles.*` and `inbox.capture`. The design follows the ticket. Confirm. (TFV2-0061 MUTATES vs v3 actions)
- OPEN onboarding-3: The ticket names no save call for reading font, display name, analytics opt-in, or the current step (v3 has `profiles.updatePrefs`, `setDisplayName`, `setOnboardingStep`). Which functions save these? (gap: TFV2-0061 MUTATES)
- OPEN onboarding-4: The dial starts at 4 here, but the dial backend default is 5 (TFV2-0166). Which wins for a person who skips step 3? (TFV2-0061 SPEC vs TFV2-0166 SPEC)
- OPEN onboarding-5: What shows while the profile is loading? Neither source describes it. (gap)
- OPEN onboarding-6: v3 says the first brain dump "becomes your first page in Inbox"; the ticket saves it with `notes.create`. Confirm it becomes an Inbox page. (v3 step 4 vs TFV2-0061 MUTATES)
- OPEN onboarding-7: Which steps allow "Skip for now"? v3 names step 2; the ticket says Back/Skip generally. (TFV2-0061 STEPS 2 vs v3 flow 3)
