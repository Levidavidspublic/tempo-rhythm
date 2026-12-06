# Search — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/search` | TFV2-0144 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Command palette: a liquid-glass sheet over a scrim, with keyboard-first results and visible focus. Opens in 180 ms.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/search-search.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/search` (`apps/web/app/(tempo)/search/page.tsx`, exists on integration; `components/global-search/search-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/search.html`
**Built by:** TFV2-0144 (screen) · TFV2-0099, TFV2-0097, TFV2-0100 (components) · StateOffline (TFV2-0123, shared component) · no backend ticket in the pack

### Purpose
A person types a word or a half-remembered idea and finds it across pages, tasks and coach chats.

### Who sees it and when
- A signed-in person who opens Search from the rail, the top bar search button, or "Search everything for …" in the command palette (v3 command flow 2; `/search?q=`).
- The box is focused on open (v3 flow 1).

### Components
- **PageHeader** (shared component): "Search", subtitle "Pages, tasks and coach chats, in one place." (v3).
- **SearchInput** (TFV2-0099): labelled box (label sr-only "Search everything" in v3). `dir="auto"`; Escape clears.
- **Kind filter** (v3 `Segmented`, TFV2-0098 — not in this ticket's Depends): All / Pages / Tasks / Chats.
- **Mode filter** (v3 `Segmented`): "Meaning and words" / "Exact words".
- **When filter** (v3 `Select`): Any time / Past week / Past month. The ticket's dependency is SortMenu (TFV2-0100); how it maps is open.
- **Result count** (v3): "7 results", announced.
- **Result groups** (v3 `Section`): Pages, Tasks, Chats, each with a count.
- **ListRow** (TFV2-0097): one result. Title, where it lives, and why it matched as a word ("Same words" / "Related").
- **Recent searches** (v3, `search.recentQueries`): shown when nothing is typed.
- **StateOffline** (TFV2-0123, shared component), with search-specific text.

### States
| State | What shows | Source |
|---|---|---|
| default | Results grouped Pages / Tasks / Chats, with a count. | TFV2-0144 TESTS; v3 flow 3 |
| loading | "Searching". | TFV2-0144 SPEC |
| empty | No query yet: "What are you looking for?" + "Type a word or idea you roughly remember. Tempo searches pages, tasks and coach chats." + recent searches. | TFV2-0144 SPEC + TESTS; v3 flow 5 |
| no results | "Nothing found for" + the query. v3 adds tips, "Search by meaning" and "Ask the coach instead". Also `?results=none`. | TFV2-0144 SPEC + TESTS; v3 |
| error | "Couldn't search right now." + Retry. v3 adds "Your data is safe." | TFV2-0144 SPEC + TESTS; v3 flow 7 |
| offline | "You're offline. Searching pages and tasks on this device; chats return when connected." Results still show for pages and tasks. | TFV2-0144 SPEC; v3 flow 6 |
| success | n/a as a separate state. Results are the default state. | TFV2-0144 SPEC |
| disabled | n/a. No control is disabled. | TFV2-0144 SPEC |
| filtered to nothing | A filter leaves no rows. Not named in the ticket; the no-results copy is the nearest. See OPEN. | v3 flow 4 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0144) — these win where the v3 file differs
| EN | HE |
|---|---|
| What are you looking for? | מה את מחפשת? |
| Type a word or idea you roughly remember. Tempo searches pages, tasks and coach chats. | הקלידי מילה או רעיון שאת זוכרת בערך. Tempo יחפש בדפים, במשימות ובשיחות עם המאמן. |
| Nothing found for | לא נמצא כלום עבור |
| Searching | מחפש |
| Couldn't search right now. | לא הצלחנו לחפש כרגע. |
| You're offline. Searching pages and tasks on this device; chats return when connected. | אין חיבור כרגע. עדיין מחפשים בדפים ובמשימות שבמכשיר. השיחות יחזרו כשתהיי מחוברת. |

### Full string table from `docs/design/v3/screens/web/search.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to search | דלגו לחיפוש |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.search` | Search | חיפוש |
| `nav.notes` | Notes | פתקים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `st.offline` | You're offline. Pages and tasks on this device are still searched. Chats come back when you're online. | אין חיבור כרגע. עדיין מחפשים בדפים ובמשימות שבמכשיר. השיחות יחזרו כשתהיי מחוברת. |
| `h1` | Search | חיפוש |
| `sub` | Pages, tasks and coach chats, in one place. | דפים, משימות ושיחות עם המאמן, במקום אחד. |
| `q.label` | Search everything | חיפוש בכל מקום |
| `f.kind` | Show | להציג |
| `k.all` | All | הכל |
| `k.pages` | Pages | דפים |
| `k.tasks` | Tasks | משימות |
| `k.chats` | Chats | שיחות |
| `f.mode` | Find | למצוא |
| `m.meaning` | Meaning and words | משמעות ומילים |
| `m.words` | Exact words | מילים מדויקות |
| `f.when` | When | מתי |
| `w.any` | Any time | בכל זמן |
| `w.week` | Past week | בשבוע האחרון |
| `w.month` | Past month | בחודש האחרון |
| `results` | results | תוצאות |
| `r.p1` | Moving flat | מעבר דירה |
| `r.p1.m` | Project · 6 pages inside | פרויקט · 6 דפים בפנים |
| `b.words` | Same words | אותן מילים |
| `r.p2` | Moving checklist | רשימת המעבר |
| `r.p2.m` | "…books first, small boxes, ask Yoni about the van…" | "…קודם הספרים, קרטונים קטנים, לשאול את יוני על הטנדר…" |
| `r.p3` | New address, who to tell | כתובת חדשה, למי לספר |
| `r.p3.m` | Note · 22 Sep | פתק · 22 בספט׳ |
| `b.meaning` | Related | קשור |
| `r.t1` | Book the van with Yoni | להזמין טנדר עם יוני |
| `r.t1.m` | Today · Moving flat | היום · מעבר דירה |
| `r.t2` | Buy moving boxes and tape | לקנות קרטונים וסלוטייפ |
| `r.t2.m` | Saturday · Weekend reset | שבת · איפוס סוף שבוע |
| `r.c1` | Planning the moving week | תכנון שבוע המעבר |
| `r.c1.m` | Coach: "Let's put the heavy boxes on Saturday morning." | מאמן: "בואי נשים את הקרטונים הכבדים בשבת בבוקר." |
| `r.c2` | When packing felt like too much | כשהאריזה הרגישה יותר מדי |
| `r.c2.m` | 30 Sep · 14 messages | 30 בספט׳ · 14 הודעות |
| `none.title` | Nothing found for | לא נמצא כלום עבור |
| `none.body` | That happens. Try fewer words, check the spelling, or search by meaning so related ideas show up too. | זה קורה. אפשר לנסות פחות מילים, לבדוק את האיות, או לחפש לפי משמעות כדי שגם רעיונות קשורים יופיעו. |
| `none.meaning` | Search by meaning | לחפש לפי משמעות |
| `none.coach` | Ask the coach instead | לשאול את המאמן במקום |
| `empty.title` | What are you looking for? | מה את מחפשת? |
| `empty.body` | Type a word or a half-remembered idea. Tempo looks through your pages, tasks and coach chats. | הקלידי מילה או רעיון שאת זוכרת בערך. Tempo יחפש בדפים, במשימות ובשיחות עם המאמן. |
| `rc1` | moving | מעבר |
| `rc2` | Thursday talk | ההרצאה של יום חמישי |
| `rc3` | dentist | רופאת שיניים |
| `loading` | Searching | מחפש |
| `error.title` | Couldn't search right now. | לא הצלחנו לחפש כרגע. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `q.ph [placeholder]` | Search pages, tasks and chats | חיפוש בדפים, משימות ושיחות |
| `recent [aria-label]` | Recent searches | חיפושים אחרונים |
| `tab.label [aria-label]` | Main | ראשי |
| `result.one` | result | תוצאה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Input radius `--tp-radius-md`, outline `--tp-line-control` (TFV2-0099). Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.
- Segmented track `--tp-sunken`, chosen chip `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- SortMenu popover radius `--tp-radius-lg`, `--tp-glass` (TFV2-0100).
- Result rows ≥56 px, radius `--tp-radius-sm`, on `--tp-paper` (TFV2-0097). Meta and match words `--tp-text-sm`, `--tp-ink-muted`.
- Group counts and the result count as `.tp-num`.
- No primary button on this screen (TFV2-0144 SPEC).

### Interactions, keyboard and screen reader
- Type → query. The ticket wires `search.all` and `search.recentQueries`. Search must run on the server, not only on the client (TFV2-0144 DO_NOT). v3 debounces 250 ms and saves the query to recent.
- Open a result: page → the page; task → the task sheet; chat → the coach thread at the matching message (v3).
- Clear recent searches with Undo (v3 `search.clearRecent`).
- The count ("7 results") is a live region.
- Toolbar has `role="search"`. Filters are radiogroups; arrows swap in RTL.
- Escape in the box clears it (TFV2-0099).
- Never show raw JSON (TFV2-0144 DO_NOT).
- Hebrew: full mirror. The query box is `dir="auto"`. Dates stay LTR.

### Motion
- Results appear: ≤250 ms (rows drop in once, `--tp-dur-slow` 240 ms, `--tp-ease-out`).
- SortMenu open / close ≤250 ms opacity (TFV2-0100).
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Box full width; filters wrap onto their own rows, Segmented full width. Result rows full width.
- **1280:** rail + centred paper. Box and filters share one toolbar row where they fit.
- Playwright: search → results, no results, empty, at 390 and 1280, EN and HE (TFV2-0144 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0144 | Search screen | MVP | |
| TFV2-0099 | SearchInput | MVP | |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0100 | SortMenu | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN search-1: No backend ticket builds `search.all` or `search.recentQueries`. v3 calls them `search.query` (hybrid vector + full text), `search.rememberQuery` and `search.clearRecent`. Which ticket builds search? (TFV2-0144 SPEC vs v3; no backend in Depends)
- OPEN search-2: The ticket depends on SortMenu, but v3 has no sort. It has a "When" select, a kind filter and a meaning / words switch. What does SortMenu sort, and are the v3 filters in scope? (TFV2-0144 DEPENDS vs v3 flow 4)
- OPEN search-3: v3's filters use Segmented (TFV2-0098), which is not in this ticket's Depends. Add it? (v3 vs TFV2-0144 DEPENDS)
- OPEN search-4: Copy differs. Ticket empty body "Type a word or idea you roughly remember…" vs v3 "Type a word or a half-remembered idea. Tempo looks through…"; ticket offline line vs v3 "Pages and tasks on this device are still searched. Chats come back when you're online." The design follows the ticket; confirm. (TFV2-0144 SPEC vs v3)
- OPEN search-5: The no-results tips, "Search by meaning", "Ask the coach instead", the match words "Same words" / "Related", and the count "{n} results" come from v3 only. Confirm them. (v3 vs TFV2-0144 SPEC)
- OPEN search-6: What shows when a filter leaves a group or the whole list empty? (v3 flow 4; not in TFV2-0144)
