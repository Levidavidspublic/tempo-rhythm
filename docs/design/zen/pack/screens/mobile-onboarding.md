# Onboarding — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | onboarding | marketing | scenes | yes | yes | `mobile: (auth)/onboarding.tsx` | TFV2-0334 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

**Screen-specific:**

- Same bridge rule as `sign-in-onboarding`: no new step; the metronome scenes play once in the first step's header, then app rules apply.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-onboarding.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(auth)/onboarding.tsx` (exists on integration) · **Layout:** Bare (no tab bar) · **v3 file:** `docs/design/v3/screens/mobile/onboarding.html`
**Built by:** TFV2-0334 (screen) · TFV2-0319 (TabBar + TouchRow), TFV2-0321 (i18n + RTL) · backend: none in the pack (existing `preferences` functions)

### Purpose
A new person is welcomed and sets their first preferences, then lands on Today.

### Who sees it and when
- A person on the phone app after sign-in, before they have finished onboarding (TFV2-0334 GOAL; the backend marks `onboardedAt` when done).
- "Skip" completes the flow and opens Today (TFV2-0334 TESTS).
- The ticket must not change sign-in or sign-up gating (TFV2-0334 DO_NOT).

### Components
- **Welcome view** (TFV2-0334 SPEC): "Welcome to Tempo", "Get started", "Skip".
- **Step indicator** (v3 flow 1): "Step 2 of 5" in words and numbers, with five dots.
- **Radio** choices (components.md §2.8; shared component): language (English / עברית) and reading font (standard / dyslexia-friendly) (v3 step 1).
- **Field** (components.md §2.8): name, optional (v3 step 2).
- **Dial 0–10** (components.md §2.8): starts at 4, steady (v3 step 3).
- **Textarea** (components.md §2.8): first brain dump, optional, `dir="auto"` (v3 step 4).
- **SettingRow + Switch** (components.md §2.8 / §2.9): usage analytics, starts Off (v3 step 5).
- **Button, primary**: "Get started" (ticket) / "Continue" and "Start using Tempo" (v3). Ghost buttons: Back, Skip.
- **StateLoading / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).
- TabBar (TFV2-0319) is a pack dependency, but the Bare layout has no tab bar.

### States
| State | What shows | Source |
|---|---|---|
| default | Welcome view with "Welcome to Tempo", "Get started" and "Skip". After "Get started", the first preferences step. | TFV2-0334 SPEC + TESTS |
| loading | Skeleton rows, screen-reader text "Getting things ready". | TFV2-0334 SPEC; v3 flow 8 |
| empty | n/a: each step has defaults, so the step shows. | v3 flow 8 |
| error | v3: "Couldn't save that step. What you chose is still here." + Try again. The ticket gives no error copy. | TFV2-0334 SPEC; v3 flow 8 |
| offline | Banner "You're offline." The person can keep going; answers save when back (v3). | TFV2-0334 SPEC + TESTS; v3 flow 8 |
| success | No screen. Finish opens Today. | TFV2-0334 TESTS; v3 flow 7 |
| disabled | Not named by the ticket. | — |
| step 1–5 | One step per view: language + font, name, coach dial, brain dump, privacy (`?step=1..5`). | v3 flow 2–6 |
| skipped | "Skip" ends the flow and opens Today. | TFV2-0334 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0334) — these win where the v3 file differs
| EN | HE |
|---|---|
| Onboarding | תחילת השימוש |
| Welcome to Tempo | ברוכים הבאים ל-Tempo |
| Get started | להתחלה |
| Skip | דלג |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/onboarding.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Keep going. Your answers save when you're back. | אפשר להמשיך. התשובות יישמרו כשהחיבור יחזור. |
| `step` | Step | שלב |
| `of` | of | מתוך |
| `load.label` | Getting things ready | מכינים הכול |
| `err.title` | Couldn't save that step. | לא הצלחנו לשמור את השלב הזה. |
| `err.safe` | What you chose is still here. | מה שבחרת עדיין כאן. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `s1.title` | Welcome. Let's set Tempo up for you. | ברוכה הבאה. בואי נכין את Tempo בשבילך. |
| `s1.lede` | Five short steps, about two minutes. You can change all of this later in Settings. | חמישה שלבים קצרים, בערך שתי דקות. אפשר לשנות הכול אחר כך בהגדרות. |
| `lang.legend` | Language | שפה |
| `lang.en.hint` | Left to right | משמאל לימין |
| `lang.he.hint` | Right to left | מימין לשמאל |
| `font.legend` | Reading font | גופן קריאה |
| `font.std` | Standard | רגיל |
| `font.std.hint` | Calm, roomy text. | טקסט רגוע ומרווח. |
| `font.dys` | Dyslexia-friendly | ידידותי לדיסלקציה |
| `font.dys.hint` | Heavier letter bottoms and more space between letters. | תחתית אותיות כבדה יותר ויותר רווח בין האותיות. |
| `s2.title` | What should the coach call you? | איך המאמן יקרא לך? |
| `s2.lede` | A first name or a nickname. You can leave it empty. | שם פרטי או כינוי. אפשר גם להשאיר ריק. |
| `name.label` | Your name | השם שלך |
| `optional` | (optional) | (לא חובה) |
| `name.help` | Only the coach uses it, to talk to you. | רק המאמן משתמש בזה, כדי לדבר איתך. |
| `s3.title` | How much should the coach push? | כמה המאמן ידחוף? |
| `s3.lede` | Some days you want quiet, some days a nudge. Pick a start; you can turn it any time. | יש ימים שרוצים שקט, ויש ימים שרוצים דחיפה קטנה. בחרי נקודת התחלה; אפשר לשנות בכל זמן. |
| `dial.label` | Coach dial | חוגת המאמן |
| `dial.of` | of 10 | מתוך 10 |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דחיפה |
| `dial.help` | Quiet: the coach waits for you to ask. Steady: gentle check-ins. Push: more nudges and firmer plans. | שקט: המאמן מחכה שתבקשי. יציב: בדיקות עדינות. דחיפה: יותר תזכורות ותוכניות נחרצות יותר. |
| `s4.title` | What's on your mind right now? | מה עובר לך בראש עכשיו? |
| `s4.lede` | Empty your head here. Messy is fine, half sentences are fine. The coach sorts it into tasks and notes later, and asks before changing anything. | רוקני את הראש כאן. בלגן זה בסדר, חצאי משפטים זה בסדר. המאמן ימיין את זה למשימות ופתקים אחר כך, ותמיד ישאל לפני שמשנה משהו. |
| `dump.label` | Brain dump | פריקת מחשבות |
| `dump.help` | Nothing here is shared. You can also skip this and do it later. | שום דבר כאן לא משותף. אפשר גם לדלג ולעשות את זה אחר כך. |
| `s5.title` | Your privacy | הפרטיות שלך |
| `s5.lede` | Here is what Tempo keeps, in plain words. | הנה מה ש־Tempo שומרת, במילים פשוטות. |
| `priv.1` | Your pages, tasks and chats are yours. You can download them or delete them any time. | הדפים, המשימות והשיחות שלך שייכים לך. אפשר להוריד או למחוק אותם בכל זמן. |
| `priv.2` | The coach remembers things you tell it, and you can see and forget each one in Settings. | המאמן זוכר דברים שסיפרת לו, ואפשר לראות ולמחוק כל אחד מהם בהגדרות. |
| `priv.3` | Tempo never sells your data and never shows ads. | Tempo אף פעם לא מוכרת את הנתונים שלך ואף פעם לא מציגה פרסומות. |
| `an.label` | Share usage analytics | שיתוף נתוני שימוש |
| `an.help` | Which buttons get tapped, never what you write. It helps us fix rough spots. Off unless you turn it on. | על אילו כפתורים לוחצים, אף פעם לא מה שאת כותבת. זה עוזר לנו לתקן מקומות לא נוחים. כבוי עד שתפעילי. |
| `switch.off` | Off | כבוי |
| `next` | Continue | המשך |
| `back` | Back | חזרה |
| `skip.now` | Skip for now | לדלג בינתיים |
| `dump.ph [placeholder]` | Email Dana about the lease, book the van, Yoni's birthday… | לכתוב לדנה על החוזה, להזמין משאית, יום ההולדת של יוני… |
| `finish` | Start using Tempo | להתחיל להשתמש ב־Tempo |
| `switch.on` | On | פועל |
| `note.name` | Nice to meet you, | נעים להכיר, |
| `note.noname` | No name is fine. The coach will just say hi. | גם בלי שם זה בסדר. המאמן פשוט יגיד שלום. |
| `note.dump` | Saved. The coach will sort it with you on Today. | נשמר. המאמן ימיין את זה איתך במסך היום. |
| `note.nodump` | That's fine. You can empty your head any time from Capture. | זה בסדר. אפשר לרוקן את הראש בכל זמן דרך הלכידה. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; step card `--tp-paper`, radius `--tp-radius-xl`, shadow `--tp-shadow-card`.
- Title `--tp-font-serif`, `--tp-text-2xl`; body `--tp-ink`; help `--tp-ink-muted`.
- Primary button `--tp-accent` + `--tp-on-accent`; Back and Skip are ghost buttons in `--tp-ink-muted`.
- Step dots: done `--tp-accent`, to come `--tp-line-strong`.
- Switch off `--tp-line-control`, on `--tp-accent`. Offline banner `--tp-caution-wash` + `--tp-caution`.
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Language: `preferences.update` (`locale`), applies at once; Hebrew turns the layout RTL (v3 step 1; TFV2-0321).
- The v3 header names `profiles.*` and `capture.brainDump`. These do not exist. The existing file uses `preferences.update`, `users.updateMyProfile`, `coach.setDial`, `notes.create` (brain dump saved as a page) and `users.completeOnboarding` (see OPEN).
- Finish: `users.completeOnboarding`, then replace the route with Today.
- Progress is saved, so leaving is safe (v3 `@actions`). Back shows from step 2.
- Each step moves focus to its heading. The step indicator is read as words ("Step 2 of 5"), not dots alone.
- Radios are a radio group with a visible label. Each language name carries its own `lang`.
- Hebrew: whole screen RTL; the Back arrow flips.

### Motion
- Step transition ≤250 ms (TFV2-0334 SPEC), using `--tp-dur-slow` 240 ms `--tp-ease-out`; exit 160 ms `--tp-ease-in`. Only transform and opacity. Button press 120 ms.
- Reduced motion: steps swap instantly.

### Layout at 390 px and 1280 px
- **390:** one step fills the screen. Step indicator at the top, content in the middle, Continue (full width) and Back / Skip at the bottom. No tab bar. No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0334 | Mobile Onboarding flow | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | not shown on this Bare screen |
| TFV2-0321 | Mobile i18n EN/HE + RTL baseline | Gen 1 | |

### OPEN
- OPEN onboarding-1: The ticket has a separate welcome view ("Welcome to Tempo", "Get started"). v3 starts straight on step 1 with "Welcome. Let's set Tempo up for you." and "Continue". Is there a welcome view before step 1? (TFV2-0334 SPEC + TESTS vs v3 flow 1)
- OPEN onboarding-2: "Skip" in the ticket ends the whole flow. v3 has "Skip for now" per step. Are both needed, and where does each sit? (TFV2-0334 TESTS vs v3)
- OPEN onboarding-3: How many steps? The ticket says "welcome + first preferences"; v3 has five steps. Keep all five? (TFV2-0334 GOAL vs v3 flow 1)
- OPEN onboarding-4: The usage-analytics switch has no backend (existing code header). Show it, or leave it out? (v3 step 5 vs code)
- OPEN onboarding-5: Reading font is saved on the phone (code) or in the profile (v3)? (v3 `@actions` vs code header)
- OPEN onboarding-6: The ticket's title copy "Onboarding / תחילת השימוש" — is it shown on screen, or only the screen name? (TFV2-0334 SPEC)
- OPEN onboarding-7: The ticket gives no copy for the steps, the error state, Back, Continue or the finish button. Use the v3 copy and its Hebrew? (TFV2-0334 SPEC)
- OPEN onboarding-8: What should this native screen look like at 768–1280? (TFV2-0334 SPEC breakpoints)
