# Modules — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/modules` | TFV2-0275 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-modules.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/modules` (`apps/web/app/(tempo)/modules/page.tsx`, exists on integration; `apps/web/e2e/modules.spec.ts` not on integration) · **Layout:** TempoShell + PageLayout + PageHeader · **v3 file:** `docs/design/v3/screens/web/modules.html`
**Built by:** TFV2-0275 (screen) · TFV2-0271, TFV2-0272, TFV2-0273, TFV2-0274 (components) · Section, SettingsSection (shared components) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees every module and scheduled job, turns any of them on or off, and can switch on Plain mode to pause all their own modules at once.

### Who sees it and when
- A signed-in person who opens Modules (PRD F-43; components.md §2.13).
- New modules come from the coach; Module preview asks for approval before one goes live (v3 actions).

### Components
- **PageHeader** (shared component): "Modules", subtitle, and the one primary "Ask the coach for a module" (TFV2-0275 DO_NOT).
- **SettingsSection** (shared component) with the **Plain mode** switch row: "Plain mode", a help line, and an On / Off switch with the word.
- **PlainModeBanner** (TFV2-0273): "Plain mode is on." + the explanation. `role="status"`. Sets `html[data-plain]`.
- **Section "Your modules"** (shared component): a count line (v3 "3 modules, 2 on") and a card grid.
- **ModuleCard** (TFV2-0271): icon, name as a link to Module preview, one-line "does", badges ("Made with the coach" / "Made by you", plus a page-type badge in v3), On / Off switch with the word.
- **Section "Scheduled jobs"** with **ScheduledJobRow** (TFV2-0274): name, schedule in mono (LTR), last run and where the result went, On / Off switch. A failed run says "didn't finish. Nothing was changed."
- **Section "Built in"** with ModuleCard in the built-in state: lock badge "Built-in", switch, no delete.
- **ModuleSummary** (TFV2-0272): a dependency of this screen, but it shows on Module preview, not here (see OPEN).
- **UndoToast** (shared component): "turned on" / "turned off" with Undo (TFV2-0275 TESTS).
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Plain switch + three sections: Your modules, Scheduled jobs, Built in. | TFV2-0275 SPEC + TESTS |
| loading | 5 skeleton rows; v3 sr text "Loading your modules". | TFV2-0275 SPEC |
| empty | No user modules or jobs. Built-ins stay. "You haven't made a module yet." + "Talk to the coach". | TFV2-0275 SPEC + TESTS |
| error | "Couldn't load your modules. Your pages are safe." + Retry. | TFV2-0275 SPEC + TESTS |
| offline | Banner "You're offline. Changes save when you're back." Switches apply on reconnect. | TFV2-0275 SPEC + TESTS |
| success | A switch flips: the word changes On ↔ Off and a toast "turned on/off" with Undo shows. | TFV2-0275 TESTS |
| disabled | In Plain mode, user module switches are `aria-disabled`. | TFV2-0275 SPEC; TFV2-0271 |
| plain | `?plain=on`: PlainModeBanner shows; user switches disabled; built-ins and jobs keep working. | TFV2-0275 SPEC; TFV2-0273 |
| failed job run | The job row says the last run didn't finish and nothing was changed. v3 adds "It's off until you turn it back on." | TFV2-0274; v3 flow 5 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0275) — these win where the v3 file differs
| EN | HE |
|---|---|
| Modules | מודולים |
| Your modules | המודולים שלך |
| Scheduled jobs | משימות מתוזמנות |
| Built in | מובנים |
| Plain mode | מצב פשוט |
| You haven't made a module yet. | עוד לא יצרת מודול. |
| Couldn't load your modules. Your pages are safe. | לא הצלחנו לטעון את המודולים. |
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |

### Full string table from `docs/design/v3/screens/web/modules.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `rail.you` | Yours | שלך |
| `nav.modules` | Modules | מודולים |
| `nav.memory` | What Tempo remembers | מה Tempo זוכר |
| `nav.nags` | Nags | נדנודים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `md.title` | Modules | מודולים |
| `md.sub` | Modules change how Tempo looks and what it does for you. Turn any of them off. Nothing new goes live until you approve it. | מודולים משנים איך Tempo נראה ומה הוא עושה בשבילך. אפשר לכבות כל אחד מהם. שום דבר חדש לא עולה לפני שתאשרי. |
| `md.ask` | Ask the coach for a module | לבקש מהמאמן מודול |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | Switches you flip now will apply as soon as you reconnect. | מתגים שתזיזי עכשיו יופעלו ברגע שהחיבור יחזור. |
| `plain.bannerT` | Plain mode is on. | מצב פשוט פועל. |
| `plain.bannerB` | Your own modules are paused, so Tempo looks the way it did on day one. Built-in pages and scheduled jobs work as usual. Turn it off to bring everything back as it was. | המודולים שלך מושהים, ו־Tempo נראה כמו ביום הראשון. הדפים המובנים והמשימות המתוזמנות עובדים כרגיל. כבי אותו כדי להחזיר הכול כמו שהיה. |
| `plain.label` | Plain mode | מצב פשוט |
| `plain.help` | Pauses every module you or the coach made, in one tap. Useful on a hard day, or when something looks wrong. Nothing is deleted. | משהה בנגיעה אחת כל מודול שאת או המאמן יצרתם. שימושי ביום קשה, או כשמשהו נראה לא נכון. שום דבר לא נמחק. |
| `switch.off` | Off | כבוי |
| `yours.title` | Your modules | המודולים שלך |
| `yours.count` | modules, 2 on | מודולים, 2 פועלים |
| `m.water` | Water | מים |
| `m.waterDoes` | Adds a water tracker to Today, goal 6 glasses. No reminders. | מוסיף מעקב מים להיום, יעד של 6 כוסות. בלי תזכורות. |
| `badge.coach` | Made with the coach | נוצר עם המאמן |
| `badge.daily` | Daily pages | דפים יומיים |
| `switch.on` | On | פועל |
| `m.monday` | Gentle Monday | יום שני רך |
| `m.mondayDoes` | New Monday pages start with at most 3 tasks, a short walk and one quiet hour. | דפי יום שני חדשים מתחילים עם 3 משימות לכל היותר, הליכה קצרה ושעה שקטה אחת. |
| `badge.template` | Template | תבנית |
| `m.wind` | Evening wind-down | התכנסות לערב |
| `m.windDoes` | Adds a short wind-down checklist to the bottom of daily pages. | מוסיף רשימה קצרה להתכנסות בתחתית הדפים היומיים. |
| `badge.you` | Made by you | נוצר על ידך |
| `empty.title` | You haven't made a module yet. | עוד לא יצרת מודול. |
| `empty.body` | Tell the coach what you'd like Tempo to do, in your own words. For example: "add a water tracker to Today". You'll see exactly what it changes before it goes live. | ספרי למאמן במילים שלך מה היית רוצה ש־Tempo יעשה. למשל: ״להוסיף מעקב מים להיום״. תראי בדיוק מה ישתנה לפני שזה עולה. |
| `empty.action` | Talk to the coach | לדבר עם המאמן |
| `jobs.title` | Scheduled jobs | משימות מתוזמנות |
| `jobs.sub` | Things Tempo does on a schedule. Each run writes into a page. | דברים ש־Tempo עושה לפי לוח זמנים. כל הרצה נכתבת לתוך דף. |
| `j.plan` | Morning plan | תוכנית בוקר |
| `j.planLast` | Last ran today at | רצה לאחרונה היום ב־ |
| `j.planWhere` | wrote a plan into Today | כתבה תוכנית בהיום |
| `j.week` | Sunday week look-back | מבט לאחור ביום ראשון |
| `j.weekLast` | Last ran Sun 11 Oct at | רצה לאחרונה ביום א׳ 11.10 ב־ |
| `j.weekWhere` | wrote into Week 42 | כתבה בשבוע 42 |
| `j.bills` | Bills check | בדיקת חשבונות |
| `j.billsLast` | Last run on Thu 1 Oct didn't finish. Nothing was changed. It's off until you turn it back on. | ההרצה האחרונה ביום ה׳ 1.10 לא הסתיימה. שום דבר לא השתנה. היא כבויה עד שתפעילי אותה שוב. |
| `bi.title` | Built in | מובנים |
| `bi.sub` | Tempo's own page types. You can turn one off, but not delete it. | סוגי הדפים של Tempo עצמו. אפשר לכבות, אבל לא למחוק. |
| `b.daily` | Daily page | דף יומי |
| `b.dailyDoes` | Next up, your tasks, time blocks and energy for one day. | הדבר הבא, המשימות, בלוקי הזמן והאנרגיה ליום אחד. |
| `badge.builtin` | Built-in | מובנה |
| `b.weekly` | Weekly page | דף שבועי |
| `b.weeklyDoes` | A week strip and what each day holds. | פס שבוע ומה כל יום מכיל. |
| `b.project` | Project page | דף פרויקט |
| `b.projectDoes` | Status, next steps and a board for one project. | מצב, צעדים הבאים ולוח לפרויקט אחד. |
| `b.habits` | Habits on Today | הרגלים בהיום |
| `b.habitsDoes` | Shows today's habits on your daily page. Off: they stay on the Habits page only. | מציג את ההרגלים של היום בדף היומי. כבוי: הם נשארים רק בדף ההרגלים. |
| `loading` | Loading your modules | טוען את המודולים שלך |
| `error.title` | Couldn't load your modules. | לא הצלחנו לטעון את המודולים. |
| `error.body` | Your pages are safe and look the same as before. Try again in a moment. | הדפים שלך שמורים ונראים כמו קודם. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `tab.label [aria-label]` | Main | ראשי |
| `plain.on` | Plain mode is on. Your own modules are paused. | מצב פשוט פועל. המודולים שלך מושהים. |
| `plain.off` | Plain mode is off. Your modules are back. | מצב פשוט כבוי. המודולים שלך חזרו. |
| `md.turnedOn` | turned on | הופעל |
| `md.turnedOff` | turned off | כובה |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Section gap `--tp-space-10` (TFV2-0275 SPEC). Card gaps `--tp-space-3`; meta `--tp-text-sm` (TFV2-0271).
- Module cards `--tp-paper`, 1 px `--tp-line` border, radius `--tp-radius-lg`, padding `--tp-space-4` (v3 `.tp-module-card`). Card grid auto-fill from 768.
- Primary "Ask the coach for a module" `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Only one `.tp-btn--primary`.
- Switch: shared switch style; colours not named in the tickets.
- Plain banner: notice in the info tone, `--tp-info-wash` / `--tp-info` (v3 `data-tone="info"`).
- Schedule text `--tp-font-mono` + `.tp-num` (isolated LTR) (TFV2-0274).
- Failed run text: plain words; the ticket names no colour.
- Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Data: `modules.list`, `modules.getPlainMode`, `jobs.list` (TFV2-0275 STEPS 3).
- Module switch: `modules.setEnabled` (optimistic) + Undo toast. Built-ins can be turned off, never deleted.
- Plain mode: `modules.setPlainMode` pauses every user module at once.
- Job switch: `jobs.setEnabled` (optimistic).
- "Ask the coach for a module" / "Talk to the coach": open the coach (v3 `coach.send`).
- Module name links to Module preview.
- Each switch: `role="switch"`, `aria-labelledby` the name, `aria-describedby` the "does" line; the word On / Off is always visible (TFV2-0271).
- PlainModeBanner is a `role="status"` live region (TFV2-0273).
- Never render JSON (TFV2-0275 DO_NOT; TFV2-0274 TESTS).
- Hebrew: `dir` from the locale; switch thumb flips under `[dir="rtl"]`; schedule stays LTR.

### Motion
- Switch: 120 ms (`--tp-dur-fast`) (TFV2-0271). Toast rises 240 ms. All ≤250 ms.
- Reduced motion: instant; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Cards stack full width (TFV2-0271). Job rows full width; schedule may wrap under the name.
- **1280:** rail + centred paper. Cards sit in an auto-fill grid (≥768). Sections separated by `--tp-space-10`.
- Playwright: EN and HE at 390 and 1280 for default, toggle, plain, empty, loading, error, offline (TFV2-0275 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0275 | Modules screen | MVP | |
| TFV2-0271 | ModuleCard | MVP | |
| TFV2-0272 | ModuleSummary | MVP | Used on Module preview |
| TFV2-0273 | PlainModeBanner | MVP | |
| TFV2-0274 | ScheduledJobRow | MVP | Hebrew "On" has a typo |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN modules-1: The ticket's error Hebrew drops the second sentence: EN "Couldn't load your modules. Your pages are safe." vs HE "לא הצלחנו לטעון את המודולים.". v3 has a longer Hebrew body that matches its longer English line. What is the Hebrew for the ticket's "Your pages are safe."? (TFV2-0275 SPEC vs v3)
- OPEN modules-2: ScheduledJobRow's Hebrew for "On" is written "פועل", with an Arabic letter at the end. ModuleCard uses "פועל". Confirm the fix to "פועל". (TFV2-0274 SPEC vs TFV2-0271)
- OPEN modules-3: The ticket names the toast "turned on/off" but gives no copy. v3 has "turned on" / "turned off" after the module name. Confirm. (TFV2-0275 TESTS vs v3)
- OPEN modules-4: Plain mode row help text, section subtitles ("Things Tempo does on a schedule…", "Tempo's own page types…"), and the count line come from v3 only. Confirm them. (v3 vs TFV2-0275 SPEC)
- OPEN modules-5: The module name links to Module preview, but that route takes a draft id (`/modules/preview/[draftId]`). What does a live module open? (TFV2-0271 SPEC vs TFV2-0276 route)
- OPEN modules-6: ModuleSummary (TFV2-0272) is a dependency, but nothing on this screen uses it. Does any part of Modules show it? (TFV2-0275 DEPENDS)
- OPEN modules-7: Is "Habits on Today" its own built-in module or a page-type flag? v3 lists it as a built-in card. (TFV2-0270 OPEN)
- OPEN modules-8: The ticket names no backend ticket for `modules.list`, `modules.getPlainMode`, `jobs.list` and the three setters. Which tickets build them? (TFV2-0275 STEPS 3)
- OPEN modules-9: The v3 error has a longer line ("…look the same as before. Try again in a moment."). The design follows the ticket's shorter copy; confirm. (TFV2-0275 SPEC vs v3)
