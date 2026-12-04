# Templates — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/templates` | TFV2-0286 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Module and template previews are paper cards. The coach-made preview uses the ProposalCard pattern (Accept / Edit / Not now).
- No developer words on screen (RULES R11).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-templates.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/templates` (`apps/web/app/(tempo)/templates/page.tsx`, exists on integration; `apps/web/e2e/templates.spec.ts` not on integration) · **Layout:** TempoShell + PageLayout `--wide` + PageHeader · **v3 file:** `docs/design/v3/screens/web/templates.html`
**Built by:** TFV2-0286 (screen) · TFV2-0234, TFV2-0270 (backend) · Card, CardGrid, Badge, SortMenu (TFV2-0100), SearchInput (TFV2-0099), Segmented (TFV2-0098) (shared components) · StateOffline (TFV2-0123, shared component)

### Purpose
A person finds a template, built-in or their own, and uses, edits, duplicates or deletes it.

### Who sees it and when
- A signed-in person who opens Templates from the rail or the command palette (PRD F-04/F-06).
- "Use" goes to Template run (`/templates/run/[id]`); "Edit" goes to the builder (`/templates/builder?id=`); "Edit as a form" goes to the editor (v3).

### Components
- **PageHeader** (shared component): "Templates", subtitle, two actions: "New template" (secondary) and "Ask the coach for a template" (the one primary).
- **Toolbar**: **SearchInput** (TFV2-0099, label sr-only "Search templates" in v3) and **Segmented** (TFV2-0098): All / Built-in / Yours.
- **Section "Built-in"** with a **CardGrid** of **Cards**: name, badge "Built-in" with a lock, one line, what the page holds, "Use" (v3 also "Preview").
- **Section "Yours"**: Cards with name, who made it ("Made with the coach" / "Made by you") and when, "Use", "Edit", and a More menu (**SortMenu** styling, TFV2-0100): Duplicate, Edit as a form, Delete.
- **Help card** (v3): "Need a new shape?" with "Sketch an outline first" and "Build it yourself".
- **UndoToast** (shared component): after delete, Undo for 5 minutes.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Built-ins first, then the person's templates. | TFV2-0286 SPEC + TESTS |
| loading | 4 skeleton cards; v3 sr text "Loading your templates". | TFV2-0286 SPEC |
| empty | Built-ins stay. Yours: "You haven't made a template yet." v3 adds "Sketch an outline first". | TFV2-0286 SPEC; v3 |
| error | "Couldn't load your templates." + Retry. v3 adds "Your data is safe." | TFV2-0286 SPEC; v3 |
| offline | Banner. v3: "You're offline. You can use your templates; new ones save when you're back." | TFV2-0286 SPEC (state, no copy); v3 |
| success | Delete: the card hides at once; Undo toast for 5 minutes; Undo restores it. Duplicate: a copy appears. | TFV2-0286 SPEC + TESTS |
| disabled | n/a. Built-ins have no delete control at all (not a disabled one). | TFV2-0286 DO_NOT |
| filtered | Search "moving" shows only matching cards. Filter "Yours" hides the built-in section. | TFV2-0286 TESTS |
| filtered to nothing | v3: "No templates match that name." | v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0286) — these win where the v3 file differs
| EN | HE |
|---|---|
| Templates | תבניות |
| Built-in | מובנית |
| Yours | שלך |
| Use | שימוש |
| Edit | עריכה |
| Duplicate | שכפול |
| Delete | מחיקה |
| Made with the coach | נוצרה עם המאמן |
| Made by you | נוצרה על ידייך |

### Full string table from `docs/design/v3/screens/web/templates.html` (the ticket cites it as the string source)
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
| `tpl.title` | Templates | תבניות |
| `tpl.sub` | Page shapes you can start from. Built-in ones can be turned off in Modules, but never deleted. | צורות דף שאפשר להתחיל מהן. את המובנות אפשר לכבות במודולים, אבל לא למחוק. |
| `tpl.new` | New template | תבנית חדשה |
| `tpl.ask` | Ask the coach for a template | לבקש תבנית מהמאמן |
| `tpl.q` | Search templates | חיפוש תבניות |
| `tpl.all` | All | הכול |
| `tpl.builtin` | Built-in | מובנית |
| `tpl.yours` | Yours | שלך |
| `tpl.offline` | You're offline. You can use your templates; new ones save when you're back. | אין חיבור כרגע. אפשר להשתמש בתבניות שלך; תבניות חדשות יישמרו כשתחזרי לרשת. |
| `tpl.daily` | Daily page | דף יומי |
| `tpl.daily.d` | Today's page: next up, tasks, time blocks and an energy check-in. | הדף של היום: הבא בתור, משימות, בלוקי זמן ובדיקת אנרגיה. |
| `tpl.daily.a1` | Intention | כוונה |
| `tpl.daily.a2` | Tasks and time blocks | משימות ובלוקי זמן |
| `tpl.daily.a3` | Energy check-in | בדיקת אנרגיה |
| `tpl.use` | Use | שימוש |
| `tpl.preview` | Preview | תצוגה מקדימה |
| `tpl.weekly` | Weekly page | דף שבועי |
| `tpl.weekly.d` | A calm look at the week: what matters, what's fixed, one kind thing. | מבט רגוע על השבוע: מה חשוב, מה קבוע, ודבר טוב אחד בשבילך. |
| `tpl.weekly.a1` | Top three | שלושת הדברים החשובים |
| `tpl.weekly.a2` | Fixed things this week | דברים קבועים השבוע |
| `tpl.weekly.a3` | One kind thing for you | דבר טוב אחד בשבילך |
| `tpl.project` | Project page | דף פרויקט |
| `tpl.project.d` | One place for a project: status, next steps and notes. | מקום אחד לפרויקט: סטטוס, צעדים הבאים והערות. |
| `tpl.project.a1` | Status | סטטוס |
| `tpl.project.a2` | Next steps as tasks | צעדים הבאים כמשימות |
| `tpl.project.a3` | Notes and links | הערות וקישורים |
| `tpl.plain` | Plain note | פתק פשוט |
| `tpl.plain.d` | A blank page with a title. Nothing else. | דף ריק עם כותרת. לא יותר. |
| `tpl.plain.a1` | Title | כותרת |
| `tpl.plain.a2` | Free writing | כתיבה חופשית |
| `tpl.m1` | Moving day checklist | רשימה ליום המעבר |
| `tpl.bycoach` | Made with the coach | נוצרה עם המאמן |
| `tpl.m1.w` | Sun 11 Oct | א׳ 11 באוק׳ |
| `tpl.m1.d` | Before the van, on the day, and the first night in the new flat. | לפני הטנדר, ביום עצמו, והלילה הראשון בדירה החדשה. |
| `tpl.edit` | Edit | עריכה |
| `tpl.dup` | Duplicate | שכפול |
| `tpl.form` | Edit as a form | עריכה כטופס |
| `tpl.del` | Delete | מחיקה |
| `tpl.m2` | Talk prep | הכנה להרצאה |
| `tpl.byyou` | Made by you | נוצרה על ידייך |
| `tpl.m2.w` | Thu 8 Oct | ה׳ 8 באוק׳ |
| `tpl.m2.d` | Outline, three slides, numbers to check, and a practice run. | מבנה, שלושה שקפים, מספרים לבדיקה וחזרה אחת. |
| `tpl.m3` | Weekly review, my way | סיכום שבועי, בדרך שלי |
| `tpl.m3.w` | Tue 6 Oct | ג׳ 6 באוק׳ |
| `tpl.m3.d` | Based on the Weekly page, with a short look back first. | מבוסס על הדף השבועי, עם מבט קצר אחורה בהתחלה. |
| `tpl.askc.t` | Need a new shape? | צריכה צורה חדשה? |
| `tpl.askc.b` | Tell the coach about the page you keep making by hand, like “a page for planning a trip”. You see a preview first; nothing is saved until you accept. | ספרי למאמן על הדף שאת מכינה שוב ושוב ביד, למשל ״דף לתכנון טיול״. קודם תראי תצוגה מקדימה; שום דבר לא נשמר עד שתאשרי. |
| `tpl.sketch` | Sketch an outline first | לשרטט קודם מבנה |
| `tpl.build` | Build it yourself | לבנות בעצמי |
| `tpl.none` | No templates match that name. | אין תבניות בשם הזה. |
| `tpl.empty.t` | You haven't made a template yet. | עדיין לא יצרת תבנית. |
| `tpl.empty.b` | The built-in ones above are ready to use. When you want your own, ask the coach or sketch a rough outline. | התבניות המובנות למעלה מוכנות לשימוש. כשתרצי משהו משלך, בקשי מהמאמן או שרטטי מבנה גס. |
| `tpl.loading` | Loading your templates | טוענים את התבניות שלך |
| `tpl.error` | Couldn't load your templates. | לא הצלחנו לטעון את התבניות. |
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
| `tpl.q [placeholder]` | Search templates | חיפוש תבניות |
| `tpl.show [aria-label]` | Show | מה להציג |
| `tpl.more [aria-label]` | More for this template | עוד לתבנית הזו |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל במשך |
| `toast.title` | Done | בוצע |
| `state.retried` | Loaded. | נטען. |
| `tpl.deleted` | Template deleted | התבנית נמחקה |
| `tpl.duped` | Copy made | נוצר עותק |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `st.offline`, `more.showing`, `more.of`, `more.all`

### Design tokens used
- Wide page `.tp-page--wide` (max 1280 px). Card grid gap `--tp-space-4`, auto-fill.
- Cards `.tp-card`: `--tp-paper`, 1 px `--tp-line` border, radius `--tp-radius-lg`, padding `--tp-space-4`. Link and button cards lift 1 px (DESIGN §7).
- Primary "Ask the coach for a template" `--tp-accent` / `--tp-on-accent`; "New template" secondary.
- Search input radius `--tp-radius-md`, outline `--tp-line-control` (TFV2-0099). Segmented track `--tp-sunken`, chosen `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098). Menu popover radius `--tp-radius-lg`, glass (TFV2-0100).
- Badges `--tp-text-xs`; dates `.tp-num`. Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Data: `templates.list` (TFV2-0234; scope `all|starter|mine`). Built-ins come from the catalog (TFV2-0270).
- Use → `/templates/run/[id]`. Edit → `/templates/builder?id=[id]`. Edit as a form → `/templates/editor/[id]` (v3).
- Duplicate: `templates.duplicate`. Delete: `templates.remove` (soft) + Undo → `templates.restore` (TFV2-0286 STEPS 3).
- Ask the coach for a template: opens the coach with intent "template"; nothing saved until Accept (v3).
- Search filters by name as the person types. The segmented filter is a radiogroup; arrows swap in RTL.
- More menu: `role="menu"`, arrows, Enter, Esc, focus returns to the trigger. Trigger label "More for this template" (v3).
- Hebrew: logical properties, cards mirror; dates stay LTR.

### Motion
- Card hide on delete and toast rise: ≤250 ms (`--tp-dur-slow` 240 ms; exit 160 ms ease-in). Menu open / close ≤250 ms opacity.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Search full width, Segmented full width below it. Cards stack in one column. Header actions wrap.
- **1280:** rail + wide page. Toolbar on one row. Cards in an auto-fill grid.
- Playwright: EN and HE at 390 and 1280 for default, search, filter, delete + Undo, empty, loading, error, offline (TFV2-0286 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0286 | Templates screen | MVP | |
| TFV2-0234 | Templates list / get return module fields (backend) | MVP | |
| TFV2-0270 | Built-in module catalog (backend) | MVP | OPEN: Habits on Today |
| TFV2-0099 | SearchInput (shared) | MVP | |
| TFV2-0098 | Segmented (shared) | MVP | |
| TFV2-0100 | SortMenu (shared) | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN templates-1: Which built-ins show here? v3 shows Daily page, Weekly page, Project page, Plain note. TFV2-0270 lists Daily, Weekly, Project, Habits on Today. TFV2-0234 says there are 9 static starters. (v3 vs TFV2-0270, TFV2-0234)
- OPEN templates-2: Is "Habits on Today" its own built-in module or a page-type flag? It affects whether it shows as a template. (TFV2-0270 OPEN)
- OPEN templates-3: "Built-in" has two Hebrew forms: "מובנית" (this ticket, feminine for תבנית) and "מובנה" (TFV2-0270). Which goes on template cards? (TFV2-0286 SPEC vs TFV2-0270)
- OPEN templates-4: No backend ticket in the pack builds `templates.remove`, `templates.restore` or `templates.duplicate`. Which tickets build them? (TFV2-0286 STEPS 3)
- OPEN templates-5: v3 has "Preview" on built-in cards, "Edit as a form" in the More menu, and a "Need a new shape?" help card. None are in the ticket. Keep them? (v3 vs TFV2-0286 SPEC)
- OPEN templates-6: Where does "New template" go: the builder with no id, or the sketch screen? (TFV2-0286 SPEC; v3)
- OPEN templates-7: The offline copy, the filtered-to-nothing copy and the empty-state body come from v3 only. Confirm them. (v3 vs TFV2-0286 SPEC)
- OPEN templates-8: The ticket says search "filters by name"; is that done on the client or with a query? v3 reads `listBuiltIn` / `listMine`, the ticket reads `templates.list`. The design follows the ticket; confirm. (TFV2-0286 SPEC vs v3)
