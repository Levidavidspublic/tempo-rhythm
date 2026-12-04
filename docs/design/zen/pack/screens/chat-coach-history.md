# Chat history — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/history` | TFV2-0223 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Coach panel per DESIGN › App screens: paper sheet. Coach messages sit on paper; the user's on a soft indigo wash (A) or ink-grey wash (B).
- Proposal cards have Accept / Edit / Not now, plus a 5-minute Undo after Accept.
- The crisis card is plain and immediate (RULES R7): no wave, no red alarm, no wobbly mascot.
- Typing dots run an uneven 1.4 s cycle and stop after 20 s. Under reduced motion they become the word "Thinking…" (EXTRAPOLATED).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/chat-coach-history.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/history` (`apps/web/app/(tempo)/history/page.tsx` exists on integration; `apps/web/components/coach/ChatHistoryList.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/coach-history.html`
**Built by:** TFV2-0223 (screen) · TFV2-0207, TFV2-0208 (components)

### Purpose
List every past conversation with the coach, grouped by time, and find one by meaning or by exact words.

### Who sees it and when
- Anyone signed in, from the rail ("You" group in APP-FLOW §1; v3 breadcrumb "Coach › Chat history").
- Tapping a row opens that conversation at `/coach/[threadId]`; "New conversation" opens an empty one (v3 actions; see `chat-coach-thread.md`).

### Components
- **Page head** (TFV2-0223 SPEC): "Chat history", sub "Every conversation with your coach. Search by what it was about, or by the exact words.", button "New conversation".
- **ChatSearch** (TFV2-0208): `role="search"`, label "Search conversations", placeholder "Try “tired” or “lease”", mode toggle "By meaning" / "Exact words" (group label "Search by"). 250 ms debounce.
- **Count** (TFV2-0223 SPEC): "8 conversations" / "1 conversation"; with a query, v3 adds "found".
- **ChatHistoryList** (TFV2-0207): groups "Today" / "Last week" / "Earlier"; rows with title (`dir="auto"`), time or date (`tp-num tp-mono`), last lines clamped to two lines.
- **StateEmpty** ×2 (TFV2-0120): no results, and no conversations. **StateLoading**, **StateError**, **StateOffline** (TFV2-0121…0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Count, groups Today / Last week / Earlier, rows newest first. | TFV2-0223 GOAL; TFV2-0207 |
| loading | Skeleton; screen reader hears "Loading your conversations". | TFV2-0223 SPEC |
| empty | "No conversations yet." + "Talk to the coach". | TFV2-0223 SPEC |
| filtered to nothing | "Nothing matches that yet." + "Clear search". | TFV2-0223 SPEC |
| error | "Couldn't load your conversations." + Retry. After a good retry: "Loaded." | TFV2-0223 SPEC; v3 |
| offline | "You're offline. Your conversations are still here. Search uses exact words until you're back." List stays readable. | TFV2-0223 SPEC |
| success | Search results replace the list while the query is set; count reads "N found". | TFV2-0208; v3 strings |
| disabled | Offline: "By meaning" cannot run; search uses exact words only. | TFV2-0223 SPEC; v3 flow 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0223) — these win where the v3 file differs
| EN | HE |
|---|---|
| Chat history | היסטוריית שיחות |
| Every conversation with your coach. Search by what it was about, or by the exact words. | כל השיחות שלך עם המאמן. אפשר לחפש לפי מה שדיברתן עליו, או לפי המילים המדויקות. |
| New conversation | שיחה חדשה |
| Nothing matches that yet. | עוד אין התאמה. |
| Clear search | ניקוי החיפוש |
| No conversations yet. | עוד אין שיחות. |
| Talk to the coach | לדבר עם המאמן |
| Loading your conversations | טוען את השיחות שלך |
| Couldn't load your conversations. | לא הצלחנו לטעון את השיחות. |
| You're offline. Your conversations are still here. Search uses exact words until you're back. | אין חיבור לרשת. השיחות שלך עדיין כאן. החיפוש עובד לפי מילים מדויקות עד שהחיבור יחזור. |

### Full string table from `docs/design/v3/screens/web/coach-history.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `hist.title` | Chat history | היסטוריית שיחות |
| `hist.sub` | Every conversation with your coach. Search by what it was about, or by the exact words. | כל השיחות שלך עם המאמן. אפשר לחפש לפי מה שדיברתן עליו, או לפי המילים המדויקות. |
| `hist.new` | New conversation | שיחה חדשה |
| `off.title` | You're offline. | אין חיבור לרשת. |
| `off.body` | Your conversations are still here. Search uses exact words until you're back. | השיחות שלך עדיין כאן. החיפוש עובד לפי מילים מדויקות עד שהחיבור יחזור. |
| `hist.searchLabel` | Search conversations | חיפוש בשיחות |
| `hist.meaning` | By meaning | לפי משמעות |
| `hist.words` | Exact words | מילים מדויקות |
| `hist.count` | conversations | שיחות |
| `g.today` | Today | היום |
| `t1.title` | A lighter Monday | יום שני קליל יותר |
| `t1.last` | Coach: Done. "Call the bank" is on Today, and the slides moved to Tuesday. You can undo for five minutes. | מאמן: בוצע. ״להתקשר לבנק״ בהיום, והשקפים עברו ליום שלישי. אפשר לבטל במשך חמש דקות. |
| `t2.title` | Thursday talk, three slides | הרצאה ביום חמישי, שלושה שקפים |
| `t2.last` | You: Can you turn my notes into three slides? Coach: Here is a short outline. Nothing is added until you say yes. | את: אפשר להפוך את הרשימות שלי לשלושה שקפים? מאמן: הנה מתווה קצר. שום דבר לא נוסף עד שתאשרי. |
| `g.week` | Last week | בשבוע שעבר |
| `t3.title` | Moving flat checklist | רשימה למעבר הדירה |
| `t3.time` | Thu 8 Oct | יום ה׳ 8.10 |
| `t3.last` | Coach: I made a checklist for the move and saved it on the Moving flat page. Two of five are already done. | מאמן: הכנתי רשימה למעבר ושמרתי אותה בדף מעבר דירה. שניים מתוך חמישה כבר בוצעו. |
| `t4.title` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `t4.time` | Wed 7 Oct | יום ד׳ 7.10 |
| `t4.last` | You: I keep avoiding this email. Coach: Want a first line you can send as it is? "Hi Dana, a quick question about the lease." | את: אני כל הזמן דוחה את המייל הזה. מאמן: רוצה שורה ראשונה שאפשר לשלוח כמו שהיא? ״היי דנה, שאלה קצרה לגבי החוזה.״ |
| `t5.title` | A hard afternoon | אחר צהריים קשה |
| `t5.time` | Tue 6 Oct | יום ג׳ 6.10 |
| `t5.last` | You: Everything feels like too much. Coach: Let's do one small thing. Ten seconds: put both feet flat on the floor. | את: הכול מרגיש יותר מדי. מאמן: בואי נעשה דבר אחד קטן. עשר שניות: להניח את שתי כפות הרגליים על הרצפה. |
| `g.earlier` | Earlier | מוקדם יותר |
| `t6.title` | My plan every weekday at 8 | התוכנית שלי בכל יום חול ב־8 |
| `t6.time` | Sun 27 Sep | יום א׳ 27.9 |
| `t6.last` | Coach: Every weekday at 08:00 I'll write your plan into Today. You can switch it off any time in Modules. | מאמן: בכל יום חול ב־08:00 אכתוב את התוכנית שלך בהיום. אפשר לכבות את זה בכל רגע במודולים. |
| `t7.title` | Spanish words for the trip | מילים בספרדית לטיול |
| `t7.time` | Mon 21 Sep | יום ב׳ 21.9 |
| `t7.last` | Coach: I made ten flashcards and a short quiz. They're saved on your Spanish page, ready when you are. | מאמן: הכנתי עשרה כרטיסי לימוד ובוחן קצר. הם שמורים בדף ספרדית, מחכים לך. |
| `t8.title` | Yoni's birthday | יום ההולדת של יוני |
| `t8.time` | Fri 18 Sep | יום ו׳ 18.9 |
| `t8.last` | You: Remind me to buy something for Yoni. Coach: Added "Buy Yoni a gift" to Wednesday, 15 minutes. | את: תזכירי לי לקנות משהו ליוני. מאמן: הוספתי ״לקנות מתנה ליוני״ ליום רביעי, 15 דקות. |
| `none.title` | Nothing matches that yet. | עוד אין התאמה. |
| `none.body` | Try fewer words, or switch to By meaning to find conversations about the same idea. | נסי פחות מילים, או עברי ל״לפי משמעות״ כדי למצוא שיחות על אותו רעיון. |
| `none.clear` | Clear search | ניקוי החיפוש |
| `empty.title` | No conversations yet. | עוד אין שיחות. |
| `empty.body` | When you talk with the coach, each conversation is kept here so you can find it again. | כשתדברי עם המאמן, כל שיחה תישמר כאן כדי שתוכלי למצוא אותה שוב. |
| `empty.action` | Talk to the coach | לדבר עם המאמן |
| `loading` | Loading your conversations | טוען את השיחות שלך |
| `error.title` | Couldn't load your conversations. | לא הצלחנו לטעון את השיחות. |
| `error.body` | They're safe. This is a connection problem on our side. | הן שמורות. זו בעיית חיבור אצלנו. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `hist.searchPh [placeholder]` | Try “tired” or “lease” | נסי ״עייפה״ או ״חוזה״ |
| `hist.modeLabel [aria-label]` | Search by | חיפוש לפי |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `hist.count1` | conversation | שיחה |
| `hist.found` | found | נמצאו |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Page `--tp-paper` within the shell. Rows ≥56 px, radius `--tp-radius-sm`; title `--tp-ink`, last lines `--tp-ink-muted`, `--tp-leading-snug`.
- Group headers `--tp-ink-subtle`, `--tp-tracking-label`. Times `--tp-font-mono`.
- Search field `--tp-line-control`, radius `--tp-radius-md`. Mode toggle: track `--tp-sunken`, selected `--tp-accent-wash`.
- "New conversation": see OPEN coach-history-4.
- Open row `aria-current` marked with `--tp-accent-wash`.
- Offline `--tp-caution-wash`; error `--tp-danger`. Empty art `--tp-empty-art`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data and actions: `listThreads`, `searchThreads`, `createThread` (TFV2-0223 STEPS 3). Search runs on the server, never vector search in the client (TFV2-0223 DO_NOT).
- Typing in search waits 250 ms, then updates `?q=&mode=` and the results; the list stays readable while typing (TFV2-0208; v3 actions).
- Mode toggle is a radio group; arrows move it and swap in RTL.
- Row → `/coach/[threadId]`. "New conversation" → `createThread`, then open it. "Clear search" empties the box and restores the list.
- The count is a polite live region, so a screen reader hears the number of results. The open row has `aria-current` (TFV2-0207).
- Hebrew: full mirror; titles `dir="auto"`; times stay LTR.

### Motion
- Rows appear once at 240 ms when results arrive. Button press 120 ms (DESIGN §7). Max 250 ms.
- Reduced motion: instant; no skeleton shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. "New conversation" under the title. Search and the mode toggle stack full width. Rows full width. No sideways scroll.
- **1280:** rail + centred paper (max 760); search and toggle on one line. Docked coach when open.
- Playwright: groups, query → results, mode switch, no results → clear, empty, loading, error, offline, at 390 and 1280, EN and HE (TFV2-0223 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0223 | Screen: coach history | MVP | OPEN: meaning search |
| TFV2-0207 | ChatHistoryList | MVP | |
| TFV2-0208 | ChatSearch | MVP | OPEN: meaning mode |

### OPEN
- OPEN coach-history-1: Is "By meaning" search (embeddings) in scope at MVP, or does search use exact words only? (TFV2-0223 OPEN; TFV2-0208 OPEN, §4.12)
- OPEN coach-history-2: `/history` means chat history in code, but completed items in issue #461. Which does this route hold? (APP-FLOW §1 + §9)
- OPEN coach-history-3: The ticket names `listThreads` and `searchThreads`, but no ticket in this pack defines them (TFV2-0165b covers only `createThread`). Which backend tickets build them? (TFV2-0223 STEPS 3; gap)
- OPEN coach-history-4: Is "New conversation" the screen's one primary (accent) button? Neither source says. (gap)
- OPEN coach-history-5: Second lines differ from v3: error body v3 "They're safe. This is a connection problem on our side.", empty body v3 "When you talk with the coach, each conversation is kept here…", no-results body v3 "Try fewer words, or switch to By meaning…". The ticket gives titles only. Use the v3 body lines? (TFV2-0223 SPEC vs v3)
- OPEN coach-history-6: Is there paging ("show older") for a long history? v3 uses a paginated query but shows no control. (v3 header; gap)
