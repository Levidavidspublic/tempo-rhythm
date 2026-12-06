# Journal — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/journal.tsx` | TFV2-0328 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] In-app motion ≤ 250 ms, transform and opacity only; the mascot never swings here.
- [ ] No watercolour behind content on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-journal.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/journal.tsx` (exists on integration; reuses `apps/mobile/lib/v3/journal.ts`, exists) · **Layout:** mobile shell, stack screen with back (v3 `MobileTabs`, tab bar shows More as current) · **v3 file:** `docs/design/v3/screens/mobile/journal.html`
**Built by:** TFV2-0328 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · no backend ticket in the pack

### Purpose
A person writes a short entry for today and reads past entries.

### Who sees it and when
- Anyone signed in who opens Journal from More (v3 flow 1). How it is reached if More goes is OPEN (mobile-journal-2).
- Nothing is scored, counted or compared. There is no streak (v3 flow 3).

### Components
- **MobileTopBar** (v3): Back, title "Journal", avatar link to Settings.
- **PageHeader** (v3): today's date, "Journal", line "A few lines are plenty. Skip anything you like."
- **New entry / today's entry form** (TFV2-0328 GOAL "new entry"; v3 Form): mood check in words (Low / Okay / Good) as a segmented control, then two optional prompts, then "Save entry" (primary) and a status line saying when the draft was kept.
- **Entries list** (TFV2-0328 GOAL; v3 "Earlier"): newest first; each row has the date, mood word and first line. Tapping opens the entry.
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0328 SPEC; v3).
- **TabBar** (TFV2-0319).

### States
| State | What shows | Source |
|---|---|---|
| default | Today's entry form, then past entries with their first line. | TFV2-0328 GOAL + TESTS; v3 flow 1, 4 |
| loading | Skeleton rows; screen reader hears "Loading your journal" (v3). | TFV2-0328 SPEC; v3 flow 6 |
| empty | "No entries yet." The form still shows; v3: today's entry can be the first. | TFV2-0328 SPEC + TESTS; v3 flow 5 |
| error | "Couldn't load your journal. Your data is safe." and Retry. | TFV2-0328 SPEC |
| offline | Banner "You're offline." Writing still works and saves on the phone (v3). | TFV2-0328 SPEC + TESTS; v3 flow 7 |
| success | Ticket does not list it. v3: "Save entry" saves to the account and the status line says when. No Undo: the entry can be edited again. | v3 flow 2; v3 actions |
| disabled | n/a: every prompt is optional; no control is disabled in the sources. | v3 flow 2 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0328) — these win where the v3 file differs
| EN | HE |
|---|---|
| Journal | יומן |
| No entries yet. | אין רשומות עדיין. |
| Couldn't load your journal. Your data is safe. | לא הצלחנו לטעון את היומן שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/journal.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Journal | יומן |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Keep writing. It saves on your phone and syncs when you're back. | אפשר להמשיך לכתוב. זה נשמר בטלפון ויסונכרן כשהחיבור יחזור. |
| `date.eyebrow` | Monday, 12 October | יום שני, 12 באוקטובר |
| `page.title` | Journal | יומן |
| `page.sub` | A few lines are plenty. Skip anything you like. | כמה שורות זה הרבה. אפשר לדלג על כל דבר. |
| `load.label` | Loading your journal | טוענים את היומן שלך |
| `err.title` | Couldn't load your journal. | לא הצלחנו לטעון את היומן שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `h.today` | Today's entry | הרשומה של היום |
| `mood.q` | How was today, overall? | איך היה היום, בסך הכול? |
| `mood.low` | Low | נמוך |
| `mood.okay` | Okay | בסדר |
| `mood.good` | Good | טוב |
| `q1.label` | What took energy today? | מה לקח אנרגיה היום? |
| `q1.text` | The morning felt rushed. Calling the bank kept sitting in my head until I finally did it. | הבוקר הרגיש לחוץ. השיחה לבנק ישבה לי בראש עד שסוף סוף עשיתי אותה. |
| `q2.label` | One small thing that went well | דבר קטן אחד שהלך טוב |
| `opt` | Optional. | לא חובה. |
| `save` | Save entry | שמירת הרשומה |
| `draft` | Draft kept on your phone at | הטיוטה שמורה בטלפון מ־ |
| `empty.title` | No past entries yet. | עוד אין רשומות קודמות. |
| `empty.body` | Today's can be the first. There is no right way to do this, and no streak to keep. | הרשומה של היום יכולה להיות הראשונה. אין דרך נכונה לעשות את זה, ואין רצף לשמור עליו. |
| `h.past` | Earlier | קודם |
| `p1.text` | Packed two boxes. Felt lighter than I expected. | ארזתי שתי קופסאות. הרגשתי קלה יותר ממה שציפיתי. |
| `p1.date` | Sun 11 Oct | ראשון 11 באוק׳ |
| `p2.text` | Lunch with Dana. We laughed about the old flat. | ארוחת צהריים עם דנה. צחקנו על הדירה הישנה. |
| `p2.date` | Sat 10 Oct | שבת 10 באוק׳ |
| `p3.text` | Tired. Did the minimum, and that was enough. | עייפה. עשיתי את המינימום, וזה הספיק. |
| `p3.date` | Fri 9 Oct | שישי 9 באוק׳ |
| `tab.today` | Today | היום |
| `tab.tasks` | Tasks | משימות |
| `tab.coach` | Coach | מאמן |
| `tab.notes` | Notes | פתקים |
| `tab.more` | More | עוד |
| `more.title` | More | עוד |
| `more.journal` | Journal | יומן |
| `more.habits` | Habits | הרגלים |
| `more.calendar` | Calendar | לוח שנה |
| `more.routines` | Routines | שגרות |
| `more.templates` | Templates | תבניות |
| `more.settings` | Settings | הגדרות |
| `top.back [aria-label]` | Back | חזרה |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `q2.ph [placeholder]` | Even something tiny counts. | גם משהו זעיר נחשב. |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `saved` | Saved at | נשמר ב־ |
| `saved.local` | Saved on your phone at | נשמר בטלפון ב־ |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`

### Design tokens used
- Ground `--tp-ground`; form and list on `--tp-paper`; text `--tp-ink`; prompts help and status `--tp-ink-muted`.
- Title `--tp-font-serif`; entry text `--tp-font-sans`, `--tp-leading-body`, `--tp-measure`.
- Mood control: current option on `--tp-accent-wash`; outline `--tp-line-control`; radius `--tp-radius-md`.
- "Save entry": `--tp-accent` with `--tp-on-accent`, the one accent.
- Dates and times `--tp-font-mono` via `tp-num`.
- Top bar and tab bar glass (`--tp-glass` …; fallback `--tp-glass-solid`). Offline banner `--tp-caution` on `--tp-caution-wash`.
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Pick mood, write, Save entry: v3 names `journal.getEntry`, `journal.listEntries`, `journal.saveEntry`; there is no `convex/journal.ts`. The existing `journal.tsx` stores entries as notes period pages (`notes.ensurePeriodPage`, `getPeriodPage`, `listPeriodPages`, `getSafe`, `update`) and reads a template (`templates.get`) (OPEN mobile-journal-4).
- Writing autosaves on the phone while typing (v3 flow 2).
- Open a past entry: `router.push("/journal/[date]")` (v3). No such route exists under `apps/mobile/app/(tempo)/` (OPEN mobile-journal-6).
- Back: `router.back()`.
- Screen reader: mood is a radio group; each prompt has a visible label. The save status line is `role="status"`. Loading `role="status"`, error `role="alert"`.
- RTL: entry body `dir="auto"` (TFV2-0328 SPEC). Back arrow flips. Dates LTR.

### Motion
- Rows drop in once, 240 ms; press 120 ms; the status line fades in, 180 ms. Max 250 ms; transform and opacity only.
- Reduced motion: all instant; skeletons still; the caret does not blink.

### Layout at 390 px and 1280 px
- **390:** mobile frame like Today. Header, then the form at full width (mood control, two text areas, Save entry full width, status line), then "Earlier" rows. Room at the bottom for the tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-journal-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0328 | Mobile screen: Journal | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | no More tab (OPEN mobile-journal-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | "Journal" / `יומן`, Back / `חזרה` |

### OPEN
- OPEN mobile-journal-1: Empty copy: ticket "No entries yet." vs v3 "No past entries yet." + body. Offline: ticket "You're offline." vs v3 "You're offline. Keep writing. It saves on your phone …". The ticket wins; keep the v3 second lines? (TFV2-0328 SPEC vs v3)
- OPEN mobile-journal-2: v3 reaches Journal from the More sheet. TFV2-0319 has four tabs and no More. How does a person reach Journal? (TFV2-0319 vs v3 flow 1)
- OPEN mobile-journal-3: What should this native screen show at 1280 px? (TFV2-0328 TESTS vs TFV2-0319)
- OPEN mobile-journal-4: v3 names `journal.*` functions that do not exist; the code keeps entries as notes period pages. Confirm the design follows the existing path. Where is the mood stored? (v3 header vs `convex/` and `journal.tsx`)
- OPEN mobile-journal-5: The ticket lists no success state. Should "Save entry" show a status line ("saved at …") as in v3? (TFV2-0328 SPEC vs v3 flow 2)
- OPEN mobile-journal-6: v3 opens a past entry at `/journal/[date]`; that route does not exist. Build it, or open the entry another way? (v3 actions; route check)
- OPEN mobile-journal-7: No Hebrew for the v3-only copy: header line, "Today's entry", "How was today, overall?", Low / Okay / Good, "What took energy today?", "One small thing that went well", "Optional.", "Save entry", the draft status line, "Earlier", the loading label. Please supply. (v3; TFV2-0328 SPEC)
- OPEN mobile-journal-8: The screen uses the top bar from TFV2-0318 (TempoShell), but Depends lists only TFV2-0319 and TFV2-0321. Add it? (TFV2-0328 DEPENDS; tickets.json)
