# Tasks — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/(tabs)/tasks.tsx` | TFV2-0326 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-tasks.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/(tabs)/tasks.tsx` (exists on integration; reuses `apps/mobile/components/v3/TaskRow.tsx`, exists) · **Layout:** mobile shell, tab screen (v3 `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/tasks.html`
**Built by:** TFV2-0326 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · TaskRow (shared component, reuse only) · no backend ticket in the pack

### Purpose
A person sees their open tasks, ticks them done and adds new ones.

### Who sees it and when
- Anyone signed in who taps the Tasks tab (TFV2-0319).
- v3: every open task, grouped Today, Coming up, Inbox, then Done today (v3 flow 1).

### Components
- **MobileTopBar** (v3): title "Tasks", a "Search tasks" button, the avatar link to Settings.
- **PageHeader** (v3): "Tasks" and a count line (v3 example "6 open · 1 done today").
- **SearchInput** (v3): "Search tasks". Scope OPEN (mobile-tasks-1).
- **Segmented filter** (v3): All / Today / Coming up / Inbox, choice shown with a dot and a word. Scope OPEN (mobile-tasks-1).
- **Section heads** (v3): Today, Coming up, Inbox, Done today, each with a count in words ("3 open", "1 to sort").
- **TaskRow** (TFV2-0326, shared component; contract must not change): check box, title, meta in words (minutes, due date or time, project link, how an Inbox item was captured).
- **"Add a task"** link (v3) and **floating "+"** (v3 `CaptureButton`): open Capture.
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0326 SPEC; v3).
- **UndoToast** (v3): "Task done", 5:00, Undo.
- **TabBar** (TFV2-0319): Tasks is current.

### States
| State | What shows | Source |
|---|---|---|
| default | Grouped task rows with check boxes; "+" reachable. | TFV2-0326 GOAL; v3 flow 1–3 |
| loading | Skeleton rows; screen reader hears "Loading your tasks" (v3). | TFV2-0326 SPEC; v3 flow 8 |
| empty | "No tasks yet." v3 adds a body and "Capture a thought". | TFV2-0326 SPEC + TESTS; v3 flow 7 |
| error | "Couldn't load your tasks. Your data is safe." and Retry. | TFV2-0326 SPEC; v3 flow 8 |
| offline | Banner "You're offline. Changes save when you're back." Everything stays usable. | TFV2-0326 SPEC + TESTS; v3 flow 8 |
| success | Ticking a task completes it; the check mark pops (180 ms). The open count updates (v3). | TFV2-0326 SPEC + TESTS; v3 flow 4 |
| disabled | n/a: no control is disabled; offline keeps ticking usable. | v3 flow 8 |
| undo | Toast "Task done" with Undo for 5 minutes. | v3 flow 4 |
| filtered-to-nothing | "No tasks match that. Try a shorter word." (v3; only if search/filter is in scope). | v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0326) — these win where the v3 file differs
| EN | HE |
|---|---|
| Tasks | משימות |
| No tasks yet. | אין משימות עדיין. |
| Couldn't load your tasks. Your data is safe. | לא הצלחנו לטעון את המשימות שלך. הנתונים שלך בטוחים. |
| You're offline. Changes save when you're back. | אין חיבור. השינויים נשמרים כשתחזור. |

### Full string table from `docs/design/v3/screens/mobile/tasks.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Tasks | משימות |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `page.title` | Tasks | משימות |
| `page.open` | open | פתוחות |
| `page.done` | done today | בוצעו היום |
| `search.label` | Search tasks | חיפוש משימות |
| `filter.all` | All | הכול |
| `filter.today` | Today | היום |
| `filter.upcoming` | Coming up | בקרוב |
| `filter.inbox` | Inbox | תיבה |
| `load.label` | Loading your tasks | טוענים את המשימות שלך |
| `err.title` | Couldn't load your tasks. | לא הצלחנו לטעון את המשימות שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | Nothing waiting. | שום דבר לא מחכה. |
| `empty.body` | No open tasks right now, and that is allowed. When something comes up, write it down and it lands here. | אין משימות פתוחות כרגע, וזה בסדר. כשמשהו יעלה, רשמי אותו והוא יגיע לכאן. |
| `empty.capture` | Capture a thought | לרשום מחשבה |
| `g.today` | Today | היום |
| `g.open` | open | פתוחות |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `tag.work` | work | עבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `page.moving` | Moving checklist | רשימת המעבר |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `tasks.add` | Add a task | הוספת משימה |
| `g.upcoming` | Coming up | בקרוב |
| `task.van` | Book the moving van | להזמין משאית להובלה |
| `due.thu` | Thu 15 Oct | חמישי 15 באוק׳ |
| `task.yoni` | Send Yoni the birthday plan | לשלוח ליוני את התוכנית ליום ההולדת |
| `due.fri` | Fri 16 Oct | שישי 16 באוק׳ |
| `g.inbox` | Inbox | תיבה |
| `g.tosort` | to sort | למיון |
| `task.shelf` | Shelf for the hallway? | מדף למסדרון? |
| `src.voice` | Captured by voice | נלכד בקול |
| `g.done` | Done today | בוצעו היום |
| `task.plants` | Water the plants | להשקות את העציצים |
| `task.donenote` | Done at | בוצע ב־ |
| `search.none` | No tasks match that. Try a shorter word. | אין משימות שמתאימות. אפשר לנסות מילה קצרה יותר. |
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
| `top.search [aria-label]` | Search tasks | חיפוש משימות |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `search.ph [placeholder]` | Search tasks | חיפוש משימות |
| `filter.label [aria-label]` | Show | הצגה |
| `fab.capture [aria-label]` | Capture a thought | לרשום מחשבה |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `task.undone` | Task done | המשימה בוצעה |
| `task.sub` | You can undo for | אפשר לבטל עוד |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`

### Design tokens used
- Ground `--tp-ground`; rows on `--tp-paper`; titles `--tp-ink`; meta and counts `--tp-ink-muted`; row dividers `--tp-line`.
- Check box: outline `--tp-line-control`; ticked `--tp-accent` fill with `--tp-on-accent` mark; done rows `--tp-ink-subtle`. Check pop is the success motion.
- Filter: current option on `--tp-accent-wash` with a dot and the word; others `--tp-ink-muted`.
- Due times and counts `--tp-font-mono` via `tp-num` (TFV2-0326 SPEC).
- Top bar, tab bar, "+", toast: glass (`--tp-glass`, `--tp-glass-line`, `--tp-glass-edge`, `--tp-shadow-float`; fallback `--tp-glass-solid`).
- Offline banner `--tp-caution` on `--tp-caution-wash`. Spacing `--tp-space-*`; radius `--tp-radius-md`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Tick: optimistic complete. The ticket names no function. Existing `tasks.tsx` uses `api.tasks.list`, `api.tasks.toggleCompletion`, `api.tasks.update`. v3 names `tasks.complete`, undo `tasks.reopen`, and `tasks.counts`; these are not in `convex/tasks.ts` (OPEN mobile-tasks-4).
- "+" and "Add a task": `router.push("/capture")` (v3).
- Search and filter (v3): `tasks.list({ filter, search })`.
- Error Retry refetches the list.
- Screen reader: each row is a check box (`role="checkbox"`, `aria-checked`) named by the task title. Filter is a radio group labelled "Show". Loading `role="status"`; error `role="alert"`; offline `role="status"`; no-match line `role="status"`.
- Focus order: top bar, search, filter, groups in order, "+", tab bar.
- RTL: rows flow from inline-start; due times LTR via `tp-num` (TFV2-0326 SPEC). Filter arrow keys swap in RTL (DESIGN §10).

### Motion
- Check mark pops, 180 ms `--tp-dur-base` (TFV2-0326 SPEC). Rows drop in once, 240 ms. Toast rises 240 ms, exits 160 ms. Press 120 ms. Max 250 ms; transform and opacity only.
- Reduced motion: all instant; skeletons still.

### Layout at 390 px and 1280 px
- **390:** same mobile frame as Today: content padding `--tp-space-4` inline, room at the bottom for the tab bar and "+". Search and filter at the top; v3 filter scrolls sideways inside itself only. Groups stack. "+" at inline-end above the tab bar. No page sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-tasks-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0326 | Mobile screen: Tasks | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | four tabs; conflicts with v3 and code (OPEN mobile-tasks-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |

### OPEN
- OPEN mobile-tasks-1: Are v3's search box, filter (All / Today / Coming up / Inbox) and groups (Today, Coming up, Inbox, Done today) in scope? The ticket names only "list + complete toggle + add". (TFV2-0326 GOAL vs v3 flow 1–2)
- OPEN mobile-tasks-2: TFV2-0319 says four tabs (Today, Coach, Tasks, Notes). v3 and the current code have five (Today, Tasks, Coach, Notes, More). Which is right? (TFV2-0319 vs v3 + code)
- OPEN mobile-tasks-3: What should this native screen show at 1280 px? (TFV2-0326 TESTS vs TFV2-0319)
- OPEN mobile-tasks-4: v3 names `tasks.complete`, `tasks.reopen`, `tasks.counts`, `tasks.list({ filter, search })`. Only `tasks.list` exists; the code uses `tasks.toggleCompletion`. Confirm the design follows the existing functions. (v3 header vs `convex/tasks.ts`)
- OPEN mobile-tasks-5: Empty copy: ticket "No tasks yet." vs v3 "Nothing waiting." + body + "Capture a thought". The ticket wins; keep the v3 body and button? (TFV2-0326 SPEC vs v3)
- OPEN mobile-tasks-6: No Hebrew for the v3-only copy: count line, "Search tasks", filter options, group names and counts, meta words ("Captured by voice", "Done at …", "before …"), "Add a task", "Capture a thought", "Task done", "Undo", the no-match line, the loading label. Please supply. (v3; TFV2-0326 SPEC)
- OPEN mobile-tasks-7: The screen uses the top bar and "+" from TFV2-0318 (TempoShell), but Depends lists only TFV2-0319 and TFV2-0321. Add it? (TFV2-0326 DEPENDS; tickets.json)
