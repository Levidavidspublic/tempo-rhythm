# Recent activity — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/activity` | TFV2-0143 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- App shell (TempoShell) per DESIGN › App screens: plain rail, paper page, glass top bar with the logo, page title and mascot status (28 px + word).
- No watercolour behind working content. Page titles may carry the woodblock texture; rows, inputs and body never.
- Motion ≤ 250 ms, transform and opacity only. Undo toast rises in 240 ms.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-activity.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/activity` (`apps/web/app/(tempo)/activity/page.tsx` exists on integration; `apps/web/components/activity/activity-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/activity.html`
**Built by:** TFV2-0143 (screen) · TFV2-0097, TFV2-0098 (components) · TFV2-0081 (backend; in the backlog as TFV2-0081a list feed and TFV2-0081b coach undo)

### Purpose
Show everything that changed in the last seven days, by the person or by the coach, with a 5-minute Undo on coach changes.

### Who sees it and when
- Anyone signed in, from the rail ("You" group in APP-FLOW §1).
- It backs the app-wide rule "undo for 5 minutes inside the app" (APP-FLOW §8; PRD F-22 in TFV2-0143 WHY).

### Components
- **Page head** (TFV2-0143 SPEC): "Recent activity", sub "Everything that changed in the last seven days, by you or the coach."
- **Notice** (v3): "Anything the coach changes can be undone here for 5 minutes. After that, ask the coach and it will change it back."
- **Segmented filter** (TFV2-0098): All / By you / By the coach. Dot + word mark the choice.
- **Day groups** (v3): "Today · Monday 12 October", "Yesterday · …", then dates.
- **ListRow** (TFV2-0097): icon, title (what changed), meta (who in words + time in `tp-num`), end slot.
- **End slot** (v3): "Undo" with the time left for a coach change under 5 minutes; "Ask the coach to change it back" after that; an "Open …" link for other rows; "Undone" after undo.
- **Load more** (v3): "Showing 9 of 11", "Show older".
- **UndoToast** (TFV2-0038): undo confirmation.
- **StateEmpty**, **StateLoading**, **StateError**, **StateOffline** (TFV2-0120…0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Rows grouped by day, newest first; each says "By you" or "By the coach", what changed, and the time. | TFV2-0143 GOAL + TESTS; v3 flow 1–2 |
| loading | Skeleton; screen reader hears "Loading recent activity". | v3 |
| empty | "Nothing changed this week." + "When you or the coach change something…" + "Go to Today". | TFV2-0143 SPEC; v3 |
| filtered to nothing | "Nothing here for this filter." | v3 |
| error | "Couldn't load recent activity." + "Your data is safe." + Retry. | TFV2-0143 SPEC; TFV2-0122 |
| offline | Banner "You're offline. You can still read this list; Undo will run when you're back." Undo is queued. | v3 flow 7 |
| success (undo) | Row marked "Undone"; toast "The change was undone." Nothing else moves. | TFV2-0143 SPEC + TESTS; v3 flow 4 |
| disabled | Undo is not shown after 5 minutes, and never on the person's own changes. | TFV2-0143 TESTS + DO_NOT |
| undo countdown | "Undo" with the time left, ticking every second. | v3 flow 3 |
| end of list | "That's everything." | v3 strings |

### Visible strings (EN / HE)

### From the ticket (TFV2-0143) — these win where the v3 file differs
| EN | HE |
|---|---|
| Recent activity | פעילות אחרונה |
| Everything that changed in the last seven days, by you or the coach. | כל מה שהשתנה בשבעת הימים האחרונים, על ידייך או על ידי המאמן. |
| Nothing changed this week. | שום דבר לא השתנה השבוע. |
| Undo | ביטול |
| The change was undone. | השינוי בוטל. שום דבר אחר לא זז. |
| Couldn't load recent activity. | לא הצלחנו לטעון את הפעילות האחרונה. |

### Full string table from `docs/design/v3/screens/web/activity.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגו לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.plan` | Plan | תכנון |
| `nav.dump` | Brain dump | פריקת מחשבות |
| `nav.coach` | Coach | מאמן |
| `rail.you` | You | את |
| `nav.insights` | Insights | תובנות |
| `nav.activity` | Recent activity | פעילות אחרונה |
| `nav.templates` | Templates | תבניות |
| `nav.search` | Search | חיפוש |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.weekend` | Weekend reset | איפוס סוף שבוע |
| `nav.checklist` | Moving checklist | רשימת המעבר |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `nav.you` | You | את |
| `act.title` | Recent activity | פעילות אחרונה |
| `act.sub` | Everything that changed in the last 7 days, by you or by the coach. | כל מה שהשתנה בשבעת הימים האחרונים, על ידייך או על ידי המאמן. |
| `act.rule` | Anything the coach changes can be undone here for 5 minutes. After that, ask the coach and it will change it back. | כל שינוי שהמאמן עושה אפשר לבטל כאן במשך 5 דקות. אחרי זה, בקשי מהמאמן והוא יחזיר את המצב. |
| `act.all` | All | הכול |
| `act.byyou` | By you | על ידייך |
| `act.bycoach` | By the coach | על ידי המאמן |
| `act.offline` | You're offline. You can still read this list; Undo will run when you're back. | אין חיבור כרגע. אפשר לקרוא את הרשימה; ביטול יתבצע כשתחזרי לרשת. |
| `act.d1` | Today · Monday 12 October | היום · יום שני, 12 באוקטובר |
| `act.a1` | Added “Call the bank” to Today | הוסיף את ״להתקשר לבנק״ להיום |
| `toast.undo` | Undo | ביטול |
| `act.left` | left | נותרו |
| `act.a2` | Moved “Draft 3 slides” to Tuesday 13 October | העביר את ״לנסח 3 שקפים״ ליום שלישי, 13 באוקטובר |
| `act.a3` | Ticked “Water the plants” | סימנת את ״להשקות את העציצים״ |
| `act.open.today` | Open Today | פתיחת היום |
| `act.a4` | Filled the Daily template for Monday 12 October | מילא את תבנית היום עבור יום שני, 12 באוקטובר |
| `act.askback` | Ask the coach to change it back | לבקש מהמאמן להחזיר |
| `act.a5` | Edited Weekend reset | ערכת את איפוס סוף שבוע |
| `act.open.page` | Open page | פתיחת הדף |
| `act.d2` | Yesterday · Sunday 11 October | אתמול · יום ראשון, 11 באוקטובר |
| `act.a6` | Built the template “Moving day checklist” after you said yes | בנה את התבנית ״רשימה ליום המעבר״ אחרי שאישרת |
| `act.open.tpl` | Open Templates | פתיחת התבניות |
| `act.a7` | Added 2 observations from your memories | הוסיף 2 תצפיות מהזיכרונות שלך |
| `act.open.ins` | See them | לראות אותן |
| `act.a8` | Created the page Thursday talk | יצרת את הדף הרצאה ביום חמישי |
| `act.a9` | Logged Walk outside | תיעדת הליכה בחוץ |
| `act.d3` | Saturday 10 October | שבת, 10 באוקטובר |
| `act.a10` | Turned a brain dump into 6 tasks after you said yes | הפך פריקת מחשבות ל־6 משימות אחרי שאישרת |
| `act.open.dump` | Open brain dump | פתיחת פריקת המחשבות |
| `act.a11` | Turned off the module Study cards | כיבית את המודול כרטיסיות לימוד |
| `more.showing` | Showing | מוצגים |
| `more.of` | of | מתוך |
| `act.more` | Show older | הצגת ישנים יותר |
| `act.none` | Nothing here for this filter. | אין כאן כלום עבור הסינון הזה. |
| `act.empty.t` | Nothing has changed this week. | שום דבר לא השתנה השבוע. |
| `act.empty.b` | When you or the coach change something, it shows up here, and coach changes can be undone for 5 minutes. | כשאת או המאמן משנים משהו, זה יופיע כאן, ושינויים של המאמן אפשר לבטל במשך 5 דקות. |
| `act.empty.a` | Go to Today | מעבר להיום |
| `act.loading` | Loading recent activity | טוענים את הפעילות האחרונה |
| `act.error` | Couldn't load recent activity. | לא הצלחנו לטעון את הפעילות האחרונה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.search [aria-label]` | Search or jump to (Ctrl K) | חיפוש או מעבר אל (Ctrl K) |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `act.filter [aria-label]` | Show changes | אילו שינויים להציג |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל במשך |
| `toast.title` | Done | בוצע |
| `state.retried` | Loaded. | נטען. |
| `act.undone` | Undone | בוטל |
| `act.undone.toast` | Change undone. Nothing else moved. | השינוי בוטל. שום דבר אחר לא זז. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `st.offline`, `more.all`

### Design tokens used
- Page `--tp-paper` within the shell. Rows ≥56 px, radius `--tp-radius-sm` (TFV2-0097).
- Who-label `--tp-ink-muted` with an icon; times `--tp-font-mono` (`tp-num`).
- Segmented track `--tp-sunken`, selected `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Undo is a secondary button (`--tp-line-control`); "Undone" uses `--tp-done` + word. Notice `--tp-info-wash`.
- Toast `--tp-glass` / `--tp-glass-solid`. Offline `--tp-caution-wash`; error `--tp-danger`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.
- No primary button on this screen (TFV2-0143 SPEC).

### Interactions, keyboard and screen reader
- Data: `activity.list` (TFV2-0143 SPEC). Undo → `activity.undo({ activityId })`, coach changes only, within 5 minutes (TFV2-0143 SPEC + DO_NOT). See OPEN activity-1.
- Filter: a radio group; arrows move the choice and swap in RTL (TFV2-0098).
- Each row is a link or button with a visible focus ring (TFV2-0097). The Undo button's name includes what it undoes and the time left.
- The countdown is text; it is not announced every second. The toast is `aria-live=polite`.
- Hebrew: full mirror; icon at inline start, end slot at inline end; times stay `.tp-num` LTR (TFV2-0143 SPEC; TFV2-0097).

### Motion
- Row change after undo ≤250 ms (TFV2-0143 SPEC). Toast rises 240 ms, exits 160 ms. Button press 120 ms (DESIGN §7).
- Reduced motion: instant; the countdown does not animate.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Filter full width (`--block`). Rows full width; the end slot wraps under the title when needed. No sideways scroll.
- **1280:** rail + centred paper (max 760); filter inline. Docked coach when open.
- Playwright: filter → undo, plus empty, at 390 and 1280, EN and HE (TFV2-0143 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0143 | Screen: Activity | MVP | |
| TFV2-0081 (0081a) | Activity list feed | MVP | own changes only |
| TFV2-0081 (0081b) | 5-min undo of coach changes | MVP | OPEN: spec UNKNOWN |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0098 | Segmented / Filter | MVP | |

### OPEN
- OPEN activity-1: How are coach changes recorded and undone, and where does the undoable record live? `activity.undo` does not exist, and `activity.list` has no coach rows and no `actor` field. Until this is decided, "By the coach" rows, the filter and Undo have no data. (TFV2-0081b OPEN, conflict #6; TFV2-0081a SPEC)
- OPEN activity-2: The undo toast copy does not match: EN "The change was undone." but HE "השינוי בוטל. שום דבר אחר לא זז." ("…Nothing else moved."). v3 EN is "Change undone. Nothing else moved." Which EN line? (TFV2-0143 SPEC vs v3 strings)
- OPEN activity-3: `activity.list` is capped at 50 rows with no paging; v3 has "Show older" with paginated loading by 5. Is "Show older" in scope? (TFV2-0081a SPEC vs v3 actions)
- OPEN activity-4: After 5 minutes v3 shows "Ask the coach to change it back", which opens the coach. The ticket does not mention it. Keep it? (v3 flow 5 vs TFV2-0143 SPEC)
- OPEN activity-5: Offline Undo is queued and runs on reconnect (v3). The ticket says nothing. What if the 5 minutes run out while offline? (v3 flow 7; gap)
- OPEN activity-6: The v3 file names `activity.listRecent({ days: 7, who, paginationOpts })` and `activity.undo({ id })`; the ticket names `activity.list` and `activity.undo({ activityId })`. The design follows the ticket. Confirm. (TFV2-0143 SPEC vs v3 header)
- OPEN activity-7: Empty title differs: ticket "Nothing changed this week." vs v3 EN "Nothing has changed this week." The design follows the ticket. Confirm. (TFV2-0143 SPEC vs v3)
