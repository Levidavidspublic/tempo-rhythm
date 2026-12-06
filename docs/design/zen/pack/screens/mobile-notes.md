# Notes — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/(tabs)/notes.tsx` | TFV2-0327 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-notes.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/(tabs)/notes.tsx` (exists on integration) · **Layout:** mobile shell, tab screen (v3 `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/notes.html`
**Built by:** TFV2-0327 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · no backend ticket in the pack

### Purpose
A person finds and opens their notes.

### Who sees it and when
- Anyone signed in who taps the Notes tab (TFV2-0319).
- Tapping a note opens it (v3 flow 4).

### Components
- **MobileTopBar** (v3): title "Notes", a "Search notes" button, the avatar link to Settings.
- **PageHeader** (v3): "Notes" and a count (v3 example "24 notes").
- **SearchInput** (v3): "Search notes".
- **Tag filters** (v3): a few tag buttons (pressed / not pressed). Tap again shows all.
- **Note list** (TFV2-0327 GOAL: "list/tree"): v3 shows Pinned, then Recent, newest edit first. Each row: title, then in words what kind of note and when it was last edited, and its tag.
- **Floating "+"** (v3 `CaptureButton`): opens Capture.
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0327 SPEC; v3).
- **TabBar** (TFV2-0319): Notes is current.

### States
| State | What shows | Source |
|---|---|---|
| default | Note titles in a list (v3: Pinned, then Recent). | TFV2-0327 GOAL + TESTS; v3 flow 2–3 |
| loading | Skeleton rows; screen reader hears "Loading your notes" (v3). | TFV2-0327 SPEC; v3 flow 7 |
| empty | "No notes yet." v3 adds a body and "Write a first note". | TFV2-0327 SPEC + TESTS; v3 flow 6 |
| error | "Couldn't load your notes. Your data is safe." and Retry. | TFV2-0327 SPEC |
| offline | Banner "You're offline." Notes stay readable. | TFV2-0327 SPEC + TESTS; v3 flow 7 |
| success | n/a: the screen only lists and opens notes. | TFV2-0327 SPEC (not listed) |
| disabled | n/a: no control is disabled. | TFV2-0327 SPEC |
| filtered-to-nothing | "No notes match that. Try a shorter word, or clear the tag." (v3) | v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0327) — these win where the v3 file differs
| EN | HE |
|---|---|
| Notes | הערות |
| No notes yet. | אין הערות עדיין. |
| Couldn't load your notes. Your data is safe. | לא הצלחנו לטעון את ההערות שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/notes.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Notes | פתקים |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Your notes are here. Edits save when you're back. | הפתקים שלך כאן. עריכות יישמרו כשהחיבור יחזור. |
| `page.title` | Notes | פתקים |
| `page.count` | notes | פתקים |
| `search.label` | Search notes | חיפוש פתקים |
| `tag.work` | work | עבודה |
| `tag.moving` | moving | מעבר |
| `tag.family` | family | משפחה |
| `tag.books` | books | ספרים |
| `load.label` | Loading your notes | טוענים את הפתקים שלך |
| `err.title` | Couldn't load your notes. | לא הצלחנו לטעון את הפתקים שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | No notes yet. | עוד אין פתקים. |
| `empty.body` | Notes are for anything you want to keep: ideas, lists, things people told you. Start with one line. | פתקים הם לכל מה שרוצים לשמור: רעיונות, רשימות, דברים שאנשים סיפרו לך. אפשר להתחיל בשורה אחת. |
| `empty.capture` | Write a first note | לכתוב פתק ראשון |
| `h.pinned` | Pinned | מוצמדים |
| `n.moving` | Moving checklist | רשימת המעבר |
| `n.moving.m` | of 12 done | מתוך 12 בוצעו |
| `tag.moving.h` | #moving | #מעבר |
| `n.talk` | Thursday presentation | המצגת של יום חמישי |
| `n.talk.m` | Project · edited yesterday | פרויקט · נערך אתמול |
| `tag.work.h` | #work | #עבודה |
| `h.recent` | Recent | אחרונים |
| `n.daily` | Monday, 12 October | יום שני, 12 באוקטובר |
| `n.daily.m` | Daily page · edited | דף יומי · נערך ב־ |
| `n.yoni` | Ideas for Yoni's birthday | רעיונות ליום ההולדת של יוני |
| `n.yoni.m` | Note · edited Sunday | פתק · נערך ביום ראשון |
| `tag.family.h` | #family | #משפחה |
| `n.lease` | Lease questions for Dana | שאלות על החוזה לדנה |
| `n.lease.m` | Note · edited Saturday | פתק · נערך בשבת |
| `n.books` | Reading list | רשימת קריאה |
| `n.books.m` | Note · edited 3 Oct | פתק · נערך ב־3 באוק׳ |
| `tag.books.h` | #books | #ספרים |
| `search.none` | No notes match that. Try a shorter word, or clear the tag. | אין פתקים שמתאימים. אפשר לנסות מילה קצרה יותר, או לנקות את התגית. |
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
| `top.search [aria-label]` | Search notes | חיפוש פתקים |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `search.ph [placeholder]` | Search notes | חיפוש פתקים |
| `tags.label [aria-label]` | Filter by tag | סינון לפי תגית |
| `fab.capture [aria-label]` | Capture a thought | לרשום מחשבה |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`

### Design tokens used
- Ground `--tp-ground`; list on `--tp-paper`; titles `--tp-ink`; meta `--tp-ink-muted`; dividers `--tp-line`.
- Tag buttons: `--tp-radius-pill`, outline `--tp-line-control`; pressed on `--tp-accent-wash` with `--tp-ink` text.
- Edit times and counts `--tp-font-mono` via `tp-num`.
- Top bar, tab bar, "+": glass (`--tp-glass`, `--tp-glass-line`, `--tp-glass-edge`, `--tp-shadow-float`; fallback `--tp-glass-solid`).
- Offline banner `--tp-caution` on `--tp-caution-wash`. Spacing `--tp-space-*`; touch `--tp-touch` (rows at least 56 px as TouchRow, TFV2-0319); focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Open a note: `router.push("/page/[id]")` (v3; `apps/mobile/app/(tempo)/page` exists).
- Search and tag filter (v3): re-query the list. Tag tap again clears it.
- "+": `router.push("/capture")` (v3).
- Data: the ticket names no function. Existing `notes.tsx` uses `api.notes.list`. v3 names `pages.listPinned`, `pages.listRecent`, `tags.listUsed`; there is no `pages` or `tags` module in `convex/` (OPEN mobile-notes-4).
- Screen reader: tag buttons are toggles with `aria-pressed`, grouped as "Filter by tag". Loading `role="status"`; error `role="alert"`; offline and no-match `role="status"`.
- RTL: list from inline-start; note titles `dir="auto"` (TFV2-0327 SPEC); chevrons flip.

### Motion
- Rows drop in once, 240 ms; press 120 ms; tag toggle fades colour 120 ms. Max 250 ms; transform and opacity only (TFV2-0327 NUMBERS; DESIGN §7).
- Reduced motion: all instant; skeletons still.

### Layout at 390 px and 1280 px
- **390:** mobile frame like Today. Search, then tag row (wraps), then Pinned and Recent lists. "+" at inline-end above the tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-notes-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0327 | Mobile screen: Notes | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | four tabs; conflicts with v3 and code (OPEN mobile-notes-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |

### OPEN
- OPEN mobile-notes-1: The ticket says "list/tree" and "RTL tree inline-start"; v3 is a flat list (Pinned, Recent) with search and tags. A tree, a flat list, or both? (TFV2-0327 GOAL + SPEC vs v3)
- OPEN mobile-notes-2: TFV2-0319 says four tabs (Today, Coach, Tasks, Notes). v3 and the current code have five (Today, Tasks, Coach, Notes, More). Which is right? (TFV2-0319 vs v3 + code)
- OPEN mobile-notes-3: What should this native screen show at 1280 px? (TFV2-0327 TESTS vs TFV2-0319)
- OPEN mobile-notes-4: v3 names `pages.listPinned`, `pages.listRecent`, `tags.listUsed`; none exist. The code uses `notes.list`. Confirm the design follows the existing function, and whether pinned and tags are available from it. (v3 header vs `convex/notes.ts`)
- OPEN mobile-notes-5: Offline copy: ticket "You're offline." vs v3 "You're offline. Your notes are here. Edits save when you're back." The ticket wins; confirm. Also keep the v3 empty body and "Write a first note"? (TFV2-0327 SPEC vs v3)
- OPEN mobile-notes-6: Are search and tag filters in scope? The ticket does not name them. (TFV2-0327 GOAL vs v3 flow 1, 4)
- OPEN mobile-notes-7: No Hebrew for the v3-only copy: count line, "Search notes", "Pinned", "Recent", meta words ("Daily page", "Note", "Project", "edited …"), "Filter by tag", empty body, "Write a first note", the no-match line, the loading label. Please supply. (v3; TFV2-0327 SPEC)
- OPEN mobile-notes-8: The screen uses the top bar and "+" from TFV2-0318 (TempoShell), but Depends lists only TFV2-0319 and TFV2-0321. Add it? (TFV2-0327 DEPENDS; tickets.json)
