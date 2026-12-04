# Insights — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/insights` | TFV2-0142 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-insights.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/insights` (`apps/web/app/(tempo)/insights/page.tsx` exists on integration; `apps/web/components/insights/insights-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/insights.html`
**Built by:** TFV2-0142 (screen) · TFV2-0108, TFV2-0109, TFV2-0110 (components) · TFV2-0079, TFV2-0080 (backend)

### Purpose
Show a few gentle patterns in plain words, plus two charts (tasks by weekday, focus minutes by week), each with a one-sentence summary.

### Who sees it and when
- Anyone signed in, from the rail ("You" group in APP-FLOW §1).
- With less than about a week of use, the empty state shows instead of patterns. Nothing is asked of the person (TFV2-0142 SPEC; v3 flow 7).

### Components
- **Page head** (v3): "Insights", sub "Patterns from your last four weeks, in plain words. Nothing here is a score."
- **Range filter** (TFV2-0098 Segmented; v3 only): 2 weeks / 4 weeks / 3 months, default 4 weeks. See OPEN insights-3.
- **Pattern cards** (TFV2-0142 GOAL; v3): "Gentle patterns", up to three. Each has a title, one sentence, and "Based on …".
- **BarChart** (TFV2-0108): "Tasks finished, by weekday". Every bar shows its number and label.
- **LineChart** (TFV2-0109): "Focus minutes, by week". Every point shows its value.
- **ChartSummary** (TFV2-0110): one sentence under each chart, as its `figcaption`.
- **Notice** (v3): "No streaks here. A missed day is just a day…"
- **Coach observations** (v3 only; see OPEN insights-2): "What the coach noticed", each with "From N memories · date", "Ask about this" and "Delete".
- **StateEmpty**, **StateLoading**, **StateError**, **StateOffline** (TFV2-0120…0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Pattern sentences, the bar chart and the line chart, each with a summary. | TFV2-0142 GOAL + TESTS |
| loading | Skeleton; screen reader hears "Loading your insights". | v3 |
| empty | "Patterns need about a week." + "Use Tempo however works for you. Gentle patterns appear here on their own. There is nothing to do." | TFV2-0142 SPEC + TESTS |
| error | "Couldn't load insights." + "Your data is safe." + Retry. | TFV2-0142 SPEC + TESTS; TFV2-0122 |
| offline | Banner "You're offline. Changes save when you're back." Content stays readable. | TFV2-0123; v3 |
| success | n/a, except deleting an observation (v3): "Observation deleted. The coach won't use it." + Undo. | v3 strings |
| disabled | n/a. One primary: none (TFV2-0142 SPEC). | TFV2-0142 SPEC |
| no observations | "No observations right now. New ones may appear on Sunday." | v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0142) — these win where the v3 file differs
| EN | HE |
|---|---|
| Insights | תובנות |
| Patterns need about a week. | לדפוסים צריך בערך שבוע. |
| Use Tempo however works for you. Gentle patterns appear here on their own. There is nothing to do. | השתמשי ב־Tempo איך שנוח לך. דפוסים עדינים יופיעו כאן מעצמם. אין שום דבר שצריך לעשות. |
| Couldn't load insights. | לא הצלחנו לטעון את התובנות. |

### Full string table from `docs/design/v3/screens/web/insights.html` (the ticket cites it as the string source)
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
| `ins.title` | Insights | תובנות |
| `ins.sub.4w` | Patterns from your last four weeks, in plain words. Nothing here is a score. | דפוסים מארבעת השבועות האחרונים שלך, במילים פשוטות. שום דבר כאן אינו ציון. |
| `ins.r2w` | 2 weeks | שבועיים |
| `ins.r4w` | 4 weeks | 4 שבועות |
| `ins.r3m` | 3 months | 3 חודשים |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `ins.pat.h` | Gentle patterns | דפוסים עדינים |
| `ins.pat.n` | noticed | שזוהו |
| `ins.p1.t` | Mornings are your focus time | הבקרים הם זמן הריכוז שלך |
| `ins.p1.b` | 21 of the 38 tasks you finished were started before 11:00. | 21 מתוך 38 המשימות שסיימת התחילו לפני 11:00. |
| `ins.p1.m` | Based on 38 finished tasks | לפי 38 משימות שהסתיימו |
| `ins.p2.t` | Short tasks get done | משימות קצרות נגמרות |
| `ins.p2.b` | Tasks of 25 minutes or less were finished more often than longer ones. Splitting big things up works for you. | משימות של 25 דקות או פחות הסתיימו לעיתים קרובות יותר מארוכות. פירוק דברים גדולים עובד בשבילך. |
| `ins.p2.m` | Based on task sizes | לפי גודל המשימות |
| `ins.p3.t` | Steady is your usual pace | יציב הוא הקצב הרגיל שלך |
| `ins.p3.b` | You chose Steady on 14 of 20 check-ins. Quiet days often came after late nights. | בחרת ״יציב״ ב־14 מתוך 20 בדיקות. ימים שקטים הגיעו לרוב אחרי לילות מאוחרים. |
| `ins.p3.m` | Based on 20 energy check-ins | לפי 20 בדיקות אנרגיה |
| `ins.ch.h` | Your weeks at a glance | השבועות שלך במבט אחד |
| `ins.bar.t` | Tasks finished, by weekday | משימות שהסתיימו, לפי יום בשבוע |
| `d.mon` | Mon | ב׳ |
| `d.tue` | Tue | ג׳ |
| `d.wed` | Wed | ד׳ |
| `d.thu` | Thu | ה׳ |
| `d.fri` | Fri | ו׳ |
| `d.sat` | Sat | ש׳ |
| `d.sun` | Sun | א׳ |
| `ins.bar.s` | Mondays and Thursdays were your fullest days. Weekends stayed light, and that's fine. | ימי שני וחמישי היו המלאים ביותר. סופי השבוע נשארו קלים, וזה בסדר. |
| `ins.line.t` | Focus minutes, by week | דקות ריכוז, לפי שבוע |
| `ins.w39` | Wk 39 | שבוע 39 |
| `ins.w40` | Wk 40 | שבוע 40 |
| `ins.w41` | Wk 41 | שבוע 41 |
| `ins.w42` | Wk 42 so far | שבוע 42 עד כה |
| `ins.line.s` | Focus time peaked at 240 minutes in week 40 and dipped in week 41, the week of the move. Week 42 has only just started. | זמן הריכוז הגיע לשיא של 240 דקות בשבוע 40 וירד בשבוע 41, שבוע המעבר. שבוע 42 רק התחיל. |
| `ins.nostreak.t` | No streaks here | בלי רצפים |
| `ins.nostreak.b` | A missed day is just a day. Coming back is always welcome, and nothing resets. | יום שהתפספס הוא פשוט יום. תמיד אפשר לחזור, ושום דבר לא מתאפס. |
| `ins.obs.h` | What the coach noticed | מה המאמן שם לב |
| `ins.obs.n` | observations | תצפיות |
| `ins.obs.sub` | Every Sunday the coach turns your memories into a few observations. If one doesn't sound right, delete it and the coach stops using it. | בכל יום ראשון המאמן הופך את הזיכרונות שלך לכמה תצפיות. אם משהו לא נשמע נכון, מחקי אותו והמאמן יפסיק להשתמש בו. |
| `ins.o1` | Gym slips after late nights. | האימונים בחדר הכושר נדחים אחרי לילות מאוחרים. |
| `ins.o1.s` | From 6 memories · Sun 11 Oct | מ־6 זיכרונות · א׳ 11 באוק׳ |
| `ins.ask` | Ask about this | לשאול על זה |
| `ins.del` | Delete | מחיקה |
| `ins.o2` | Calls feel easier when they're the first thing after lunch. | קל לך יותר להתקשר כשזה הדבר הראשון אחרי הצהריים. |
| `ins.o2.s` | From 4 memories · Sun 11 Oct | מ־4 זיכרונות · א׳ 11 באוק׳ |
| `ins.o3` | You like to plan the week on Sunday evening, not Monday morning. | את אוהבת לתכנן את השבוע ביום ראשון בערב, לא ביום שני בבוקר. |
| `ins.o3.s` | From 5 memories · Sun 4 Oct | מ־5 זיכרונות · א׳ 4 באוק׳ |
| `ins.obs.none` | No observations right now. New ones may appear on Sunday. | אין תצפיות כרגע. ייתכן שיופיעו חדשות ביום ראשון. |
| `ins.empty.t` | Patterns need about a week. | לדפוסים צריך בערך שבוע. |
| `ins.empty.b` | Use Tempo the way you like. Gentle patterns will show up here on their own. There's nothing you need to do. | השתמשי ב־Tempo איך שנוח לך. דפוסים עדינים יופיעו כאן מעצמם. אין שום דבר שצריך לעשות. |
| `ins.empty.a` | Go to Today | מעבר להיום |
| `ins.loading` | Loading your insights | טוענים את התובנות שלך |
| `ins.error` | Couldn't load your insights. | לא הצלחנו לטעון את התובנות. |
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
| `ins.range [aria-label]` | Time range | טווח זמן |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל במשך |
| `toast.title` | Done | בוצע |
| `state.retried` | Loaded. | נטען. |
| `ins.sub.2w` | Patterns from your last two weeks, in plain words. Nothing here is a score. | דפוסים משבועיים האחרונים, במילים פשוטות. שום דבר כאן אינו ציון. |
| `ins.sub.3m` | Patterns from your last three months, in plain words. Nothing here is a score. | דפוסים משלושת החודשים האחרונים, במילים פשוטות. שום דבר כאן אינו ציון. |
| `ins.deleted` | Observation deleted. The coach won't use it. | התצפית נמחקה. המאמן לא ישתמש בה. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `more.showing`, `more.of`, `more.all`

### Design tokens used
- Page `--tp-paper` within the shell; cards `--tp-paper` with a `--tp-line` border, radius `--tp-radius-lg` (v3 `.tp-card`).
- "Based on …" lines and chart summaries `--tp-ink-muted`; summaries at most `--tp-measure` wide (TFV2-0110; v3 `tempo.css`).
- Bars and line in `--tp-accent`; highlighted bar `data-highlight`; track and grid `--tp-sunken` / `--tp-line`. Values in `--tp-font-mono` (`tp-num`) (TFV2-0108, TFV2-0109).
- Segmented track `--tp-sunken`, selected `--tp-accent-wash` (TFV2-0098). Notice `--tp-info-wash`.
- Offline `--tp-caution-wash`; error `--tp-danger`. Empty art `--tp-empty-art`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `analytics.insightsSummary`, `analytics.tasksByWeekday`, `analytics.focusMinutesByWeek` (TFV2-0142 MUTATES). Nothing is written.
- Each chart is `role="img"` with `aria-labelledby` pointing at its summary id (TFV2-0108, TFV2-0109). A chart never renders without a summary (TFV2-0142 DO_NOT).
- Range filter (if kept) is a radio group; arrows swap in RTL.
- Observation actions (if kept): Ask about this → opens the coach with the observation attached; Delete → hides it with a 5-minute Undo (v3 actions).
- Copy never shames. No streaks, scores, grades or comparisons (TFV2-0142 DO_NOT; v3 flow 4).
- Hebrew: full mirror; chart values stay `.tp-num` LTR; bar labels flip (TFV2-0142 SPEC; TFV2-0108).

### Motion
- None on charts (TFV2-0142 SPEC; TFV2-0108, TFV2-0109). Button press 120 ms; an Undo toast rises 240 ms, exits 160 ms (DESIGN §7).
- Reduced motion: instant; no skeleton shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Pattern cards stack. Each chart is full width (TFV2-0108). Segmented control full width. No sideways scroll.
- **1280:** rail + centred paper (max 760). Pattern cards in a grid; charts inline. Docked coach when open.
- Playwright: charts + summaries and empty, at 390 and 1280, EN and HE (TFV2-0142 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0142 | Screen: Insights | MVP | |
| TFV2-0079 | Analytics backend | MVP | OPEN: week start |
| TFV2-0080 | Insights summary backend | MVP | |
| TFV2-0108 | BarChart | MVP | |
| TFV2-0109 | LineChart | MVP | |
| TFV2-0110 | ChartSummary | MVP | |

### OPEN
- OPEN insights-1: Does the week start on Sunday or Monday? It changes the weekday chart order and the weekly focus totals. (TFV2-0079 OPEN, conflict #10; APP-FLOW §9)
- OPEN insights-2: The v3 file shows coach observations (Reflect, F-55) with Ask and Delete + Undo, from `reflect.listObservations`. The ticket's WHY cites F-55 but wires no observation query or delete. Is this section in scope at MVP? (v3 vs TFV2-0142 MUTATES)
- OPEN insights-3: The range filter (2 weeks / 4 weeks / 3 months) is in v3 only. Is it in scope, and do the `analytics.*` queries take a range? (v3 vs TFV2-0142 SPEC)
- OPEN insights-4: TFV2-0080 computes "streaks", but the v3 file says "No streaks here" and the ticket forbids shaming copy. Should streaks appear anywhere on this screen? (TFV2-0080 GOAL vs v3 flow 4)
- OPEN insights-5: Where do the pattern sentences come from: `analytics.insightsSummary` returns plain numbers. Who writes the sentences and the chart summaries, and are they fixed templates? (TFV2-0080 GOAL; TFV2-0110 "never invented here")
- OPEN insights-6: The ticket names `analytics.*`; v3 names `insights.getPatterns`, `insights.tasksByWeekday`, `insights.focusMinutesByWeek`. The design follows the ticket. Confirm. (TFV2-0142 MUTATES vs v3 header)
- OPEN insights-7: Empty and error copy differ from v3 ("Use Tempo the way you like…", "Couldn't load your insights."). The design follows the ticket. Confirm. (TFV2-0142 SPEC vs v3)
