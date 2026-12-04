# Calendar — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/calendar.tsx` | TFV2-0330 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-calendar.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/calendar.tsx` (exists on integration; reuses `apps/mobile/lib/v3/dates.ts`, exists) · **Layout:** mobile shell, stack screen with back (v3 `MobileTabs`, tab bar shows More as current) · **v3 file:** `docs/design/v3/screens/mobile/calendar.html`
**Built by:** TFV2-0330 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · MonthGrid (components.md §2.5, shared component) · no backend ticket in the pack

### Purpose
A person sees their days and the events on the day they pick.

### Who sees it and when
- Anyone signed in who opens Calendar from More (v3 flow 1). How it is reached if More goes is OPEN (mobile-calendar-2).
- It opens on the current week (v3) or month (ticket), with today marked.

### Components
- **MobileTopBar** (v3): Back, title "Calendar", avatar link to Settings.
- **PageHeader** (v3): "Calendar" and a count in words ("7 items this week").
- **Day picker** (TFV2-0330 GOAL: month grid; components.md §2.5 MonthGrid: dots, day number, "3 items" text, `select-day`). v3 shows a week strip instead: 7 days with short name, number and item count, Previous / Next week buttons and the range "12 – 18 October 2026" (OPEN mobile-calendar-1).
- **Legend** (v3): "Fixed: stays where it is" and "Flexible: can move".
- **Day agenda** (TFV2-0330 GOAL; v3 EventBlock list): in time order; each event has start and end time, title, place if any, and Fixed or Flexible. Fixed: solid edge, lock icon, the word "Fixed". Flexible: dashed edge, the word "Flexible".
- **Day empty** (v3): "Nothing planned. A free day is fine." and "Add to calendar".
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0330 SPEC; v3).
- **TabBar** (TFV2-0319).

### States
| State | What shows | Source |
|---|---|---|
| default | Day picker with today marked; the selected day's events below. | TFV2-0330 GOAL + TESTS; v3 flow 2–4 |
| loading | Skeleton rows; screen reader hears "Loading your calendar" (v3). | TFV2-0330 SPEC; v3 flow 7 |
| empty | "No events." v3 (whole week empty) adds a body and "Add to calendar". | TFV2-0330 SPEC + TESTS; v3 flow 7 |
| error | "Couldn't load your calendar. Your data is safe." and Retry. | TFV2-0330 SPEC |
| offline | Banner "You're offline." The calendar stays readable. | TFV2-0330 SPEC + TESTS; v3 flow 7 |
| success | n/a: choosing a day only changes what is shown (no write). | v3 actions |
| disabled | n/a in the sources. | — |
| day with nothing | "Nothing planned. A free day is fine." | v3 flow 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0330) — these win where the v3 file differs
| EN | HE |
|---|---|
| Calendar | לוח שנה |
| No events. | אין אירועים. |
| Couldn't load your calendar. Your data is safe. | לא הצלחנו לטעון את לוח השנה שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/calendar.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Calendar | לוח שנה |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `page.title` | Calendar | לוח שנה |
| `page.sub` | items this week | פריטים השבוע |
| `wk.title` | 12 – 18 October 2026 | 12–18 באוקטובר 2026 |
| `dow.mon` | Mon | ב׳ |
| `dow.tue` | Tue | ג׳ |
| `dow.wed` | Wed | ד׳ |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `legend.fixed` | Fixed: stays where it is | קבוע: נשאר במקום |
| `legend.flex` | Flexible: can move | גמיש: אפשר להזיז |
| `load.label` | Loading your calendar | טוענים את לוח השנה שלך |
| `err.title` | Couldn't load your calendar. | לא הצלחנו לטעון את לוח השנה שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | Nothing on the calendar this week. | אין כלום בלוח השנה השבוע. |
| `empty.body` | A roomy week is a good thing. If something has a time, add it and it shows up here. | שבוע מרווח זה דבר טוב. אם למשהו יש שעה, הוסיפי אותו והוא יופיע כאן. |
| `add` | Add to calendar | הוספה ללוח השנה |
| `d.12` | Monday 12 October | יום שני, 12 באוקטובר |
| `items` | items | פריטים |
| `to` | to | עד |
| `ev.checkin` | Team check-in with Dana | פגישת צוות עם דנה |
| `kind.fixed` | Fixed | קבוע |
| `pl.video` | Video call | שיחת וידאו |
| `ev.slides` | Draft slides for Thursday | לנסח שקפים ליום חמישי |
| `kind.flex` | Flexible | גמיש |
| `ev.dentist` | Dentist | רופאת שיניים |
| `pl.dentist` | Dizengoff 50 | דיזנגוף 50 |
| `ev.yoni` | Call Yoni about the birthday plan | להתקשר ליוני על התוכנית ליום ההולדת |
| `ev.boxes` | Pack the kitchen boxes | לארוז את ארגזי המטבח |
| `ev.lease` | Sign the lease with Dana | לחתום על החוזה עם דנה |
| `pl.agent` | Letting office, Ibn Gabirol 12 | משרד ההשכרה, אבן גבירול 12 |
| `ev.van` | Book the moving van | להזמין משאית להובלה |
| `ev.talk` | Talk at the Design Guild | הרצאה בגילדת העיצוב |
| `pl.studio` | Studio 3, Florentin | סטודיו 3, פלורנטין |
| `ev.move` | Moving day | יום המעבר |
| `pl.home` | New flat, Shenkin 7 | הדירה החדשה, שינקין 7 |
| `free` | Nothing planned. A free day is fine. | שום דבר לא מתוכנן. יום פנוי זה בסדר. |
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
| `wk.prev [aria-label]` | Previous week | השבוע הקודם |
| `wk.next [aria-label]` | Next week | השבוע הבא |
| `day.12.label [aria-label]` | Monday 12 October, 4 items, today | יום שני 12 באוקטובר, 4 פריטים, היום |
| `day.13.label [aria-label]` | Tuesday 13 October, 1 item | יום שלישי 13 באוקטובר, פריט אחד |
| `day.14.label [aria-label]` | Wednesday 14 October, 1 item | יום רביעי 14 באוקטובר, פריט אחד |
| `day.15.label [aria-label]` | Thursday 15 October, 2 items | יום חמישי 15 באוקטובר, 2 פריטים |
| `day.16.label [aria-label]` | Friday 16 October, nothing planned | יום שישי 16 באוקטובר, שום דבר לא מתוכנן |
| `day.17.label [aria-label]` | Saturday 17 October, nothing planned | שבת 17 באוקטובר, שום דבר לא מתוכנן |
| `day.18.label [aria-label]` | Sunday 18 October, 1 item | יום ראשון 18 באוקטובר, פריט אחד |
| `legend.label [aria-label]` | What the labels mean | מה המשמעות של התוויות |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `d.13` | Tuesday 13 October | יום שלישי, 13 באוקטובר |
| `d.14` | Wednesday 14 October | יום רביעי, 14 באוקטובר |
| `d.15` | Thursday 15 October | יום חמישי, 15 באוקטובר |
| `d.16` | Friday 16 October | יום שישי, 16 באוקטובר |
| `d.17` | Saturday 17 October | שבת, 17 באוקטובר |
| `d.18` | Sunday 18 October | יום ראשון, 18 באוקטובר |
| `item` | item | פריט |
| `wk.other` | Other weeks open here once they load. | שבועות אחרים ייפתחו כאן כשייטענו. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; agenda on `--tp-paper`; titles `--tp-ink`; times, places, counts `--tp-ink-muted`.
- Fixed event: solid `--tp-line-strong` edge; Flexible: dashed `--tp-line-strong` edge. The word and icon carry the meaning (components.md §2.5).
- Selected day `--tp-accent-wash` with `aria-pressed`; today marked with `--tp-accent` and the word "today" for screen readers.
- Dates and times `--tp-font-mono` via `tp-num` (TFV2-0330 SPEC).
- Top bar and tab bar glass (`--tp-glass` …; fallback `--tp-glass-solid`). Offline banner `--tp-caution` on `--tp-caution-wash`.
- Spacing `--tp-space-*`; radius `--tp-radius-md`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Choose a day, change week: re-query only. The ticket names no function. Existing `calendar.tsx` uses `api.calendar_events.listInRange`, `create`, `remove`. v3 names `calendar.week` and `calendar.day`; there is no `convex/calendar.ts` (OPEN mobile-calendar-4).
- "Add to calendar": `router.push("/capture")` (v3).
- Screen reader: each day button has a full name, e.g. "Monday 12 October, 4 items, today" (v3). Previous / Next week are named buttons. The agenda is a list named by the day. Loading `role="status"`; error `role="alert"`.
- RTL: weekday header flows from inline-start; Previous / Next arrows flip; dates and times LTR mono (TFV2-0330 SPEC).

### Motion
- Agenda rows drop in once when a day is picked, 240 ms; press 120 ms. Max 250 ms; transform and opacity only.
- Reduced motion: all instant; skeletons still.

### Layout at 390 px and 1280 px
- **390:** mobile frame like Today. Header, then the day picker (v3: week strip, 7 days fit 390 without page scroll), legend, then the day agenda. Room for the tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-calendar-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0330 | Mobile screen: Calendar | Gen 1 | OPEN: week start |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | no More tab (OPEN mobile-calendar-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | "Calendar" / `לוח שנה` |

### OPEN
- OPEN mobile-calendar-1: The ticket says month grid (components.md §2.5 MonthGrid); v3 shows a week strip with Previous / Next week. Month grid, week strip, or both? (TFV2-0330 GOAL vs v3 flow 1–2)
- OPEN mobile-calendar-2: v3 reaches Calendar from the More sheet. TFV2-0319 has four tabs and no More. How does a person reach Calendar? (TFV2-0319 vs v3 flow 1)
- OPEN mobile-calendar-3: What should this native screen show at 1280 px? (TFV2-0330 TESTS vs TFV2-0319)
- OPEN mobile-calendar-4: v3 names `calendar.week` and `calendar.day`; they do not exist. The code uses `calendar_events.listInRange`. Does it carry the Fixed / Flexible kind and place the design needs? (v3 header vs `convex/calendar_events.ts`)
- OPEN mobile-calendar-5: Does the week start on Sunday or Monday? The code uses Monday. (TFV2-0330 OPEN; REWRITE-PLAN-v2 §4.10; same question in TFV2-0102)
- OPEN mobile-calendar-6: Empty copy: ticket "No events." vs v3 "Nothing on the calendar this week." + body; offline: ticket "You're offline." vs v3 "You're offline. Changes save when you're back." The ticket wins; keep the v3 extras and the per-day "A free day is fine." line? (TFV2-0330 SPEC vs v3)
- OPEN mobile-calendar-7: No Hebrew for the v3-only copy: count line, week range, Previous / Next week, day names and item counts, the legend, "Fixed" / "Flexible", "to" between times, "Nothing planned. A free day is fine.", "Add to calendar", the loading label. Please supply. (v3; TFV2-0330 SPEC)
- OPEN mobile-calendar-8: The screen uses the top bar from TFV2-0318 (TempoShell), but Depends lists only TFV2-0319 and TFV2-0321. Add it? (TFV2-0330 DEPENDS; tickets.json)
