# Notifications — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/notifications` | TFV2-0146 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-notifications.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/notifications` (`apps/web/app/(tempo)/notifications/page.tsx` exists on integration; `apps/web/components/notifications-preferences/notifications-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/notifications.html`
**Built by:** TFV2-0146 (screen) · TFV2-0097 (component) · TFV2-0078 (backend)

### Purpose
List in-app notices, newest first, and let the person mark one or all as read.

### Who sees it and when
- Anyone signed in. APP-FLOW §1 places `/notifications` in the Settings group.
- In-app only. No push or email delivery (TFV2-0146 DO_NOT + OPEN, conflict #11).
- Notices come from: a founder reply, the weekly page being ready, an export being ready, a saved memory, voice minutes, billing (v3 `kind` list).

### Components
- **Page head** (v3): "Notifications", sub "Only things worth knowing. Nothing here needs you right away.", and the "Mark all read" button.
- **Groups** (v3): "Today" and "Earlier".
- **ListRow** (TFV2-0097): icon by kind, one plain sentence (title), time in `tp-num`, and "New" in words when unread (end slot).
- **Preferences row** (v3 `SettingRow`): "Choose what you hear about", "Turn notices on or off in Preferences. Billing notices always stay on.", "Open Preferences".
- **StateEmpty**, **StateLoading**, **StateError**, **StateOffline** (TFV2-0120…0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Rows grouped Today / Earlier, newest first; unread rows say "New". | TFV2-0146 TESTS; v3 flow 1 |
| loading | Skeleton; screen reader hears "Loading your notifications". | v3 |
| empty | "Nothing new. Quiet is good." + "When Amit replies, when your week is ready, or when the coach saves something, it shows here." + link to Preferences. | TFV2-0146 SPEC; v3 flow 5 |
| error | "Couldn't load notifications." + Retry. | TFV2-0146 SPEC; TFV2-0122 |
| offline | Banner "You're offline. Changes save when you're back." Rows stay readable. | TFV2-0146 SPEC |
| success | Opening a row marks it read ("New" goes away) and goes to its link. "Mark all read" clears every "New". Nothing is deleted. | TFV2-0146 TESTS; v3 flow 2–3 |
| disabled | "Mark all read" when nothing is unread: not decided. | OPEN notifications-4 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0146) — these win where the v3 file differs
| EN | HE |
|---|---|
| Notifications | התראות |
| Nothing new. Quiet is good. | אין שום דבר חדש. שקט זה טוב. |
| When Amit replies, when your week is ready, or when the coach saves something, it shows here. | כשעמית עונה, כשהשבוע שלך מוכן, או כשהמאמן שומר משהו, זה יופיע כאן. |
| Couldn't load notifications. | לא הצלחנו לטעון את ההתראות. |
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |

### Full string table from `docs/design/v3/screens/web/notifications.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `rail.set` | Settings | הגדרות |
| `nav.profile` | Profile | פרופיל |
| `nav.prefs` | Preferences | העדפות |
| `nav.integ` | Connections | חיבורים |
| `nav.privacy` | Privacy | פרטיות |
| `nav.billing` | Plan and billing | מסלול ותשלום |
| `nav.notif` | Notifications | התראות |
| `nav.founder` | Ask the founder | לשאול את המייסד |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nt.title` | Notifications | התראות |
| `nt.sub` | Only things worth knowing. Nothing here needs you right away. | רק דברים שכדאי לדעת. שום דבר כאן לא דורש ממך משהו מיד. |
| `nt.readall` | Mark all as read | לסמן הכול כנקרא |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | New notices show up once you reconnect. | התראות חדשות יופיעו כשהחיבור יחזור. |
| `g.today` | Today | היום |
| `n1` | Amit replied to "Voice call cut out". | עמית ענה על ״השיחה הקולית נקטעה״. |
| `new` | New | חדש |
| `n2` | The coach will remember: "Phone calls feel easier before noon." You can change or forget it. | המאמן יזכור: ״קל יותר לעשות שיחות טלפון לפני הצהריים.״ אפשר לשנות את זה או לשכוח. |
| `n3` | Your page for this week is ready: | הדף שלך לשבוע הזה מוכן: |
| `g.earlier` | Earlier | קודם |
| `n4` | Your copy of everything is ready. We emailed you the download link. | העותק של כל המידע שלך מוכן. שלחנו לך במייל את הקישור להורדה. |
| `d.fri` | Fri 9 Oct | יום ו׳ 9.10 |
| `n5` | You had a long talk with the coach. 15 minutes of live voice were left for that day. Push-to-talk always works. | הייתה לך שיחה ארוכה עם המאמן. באותו יום נשארו 15 דקות של שיחה קולית חיה. הודעות קוליות בלחיצה תמיד עובדות. |
| `d.thu` | Thu 8 Oct | יום ה׳ 8.10 |
| `set.label` | Choose what you hear about | לבחור על מה לקבל התראות |
| `set.help` | Turn notices on or off in Preferences. Billing notices always stay on. | אפשר להפעיל או לכבות התראות בהעדפות. הודעות על תשלום תמיד נשארות פועלות. |
| `set.btn` | Open Preferences | לפתוח את ההעדפות |
| `empty.title` | Nothing new. Quiet is good. | אין שום דבר חדש. שקט זה טוב. |
| `empty.body` | When Amit replies, your week is ready, or the coach saves something, it shows up here. | כשעמית עונה, כשהשבוע שלך מוכן, או כשהמאמן שומר משהו, זה יופיע כאן. |
| `loading` | Loading your notifications | טוען את ההתראות שלך |
| `error.title` | Couldn't load your notifications. | לא הצלחנו לטעון את ההתראות. |
| `error.body` | Nothing was missed. Try again in a moment. | שום דבר לא פוספס. נסי שוב בעוד רגע. |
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
| `allread` | All caught up. Everything is marked as read. | הכול מעודכן. כל ההתראות סומנו כנקראו. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Page `--tp-paper` within the shell. Rows ≥56 px, radius `--tp-radius-sm` (TFV2-0097).
- Unread: "New" as a word badge with a bell icon, `--tp-info` on `--tp-info-wash` (v3 `.tp-badge[data-tone="info"]`); read rows `--tp-ink-muted` meta. Never colour alone.
- Times `--tp-font-mono` (`tp-num`).
- "Mark all read" button: see OPEN notifications-1 (primary `--tp-accent` per ticket, or quiet secondary `--tp-line-control` per v3).
- Offline `--tp-caution-wash`; error `--tp-danger`. Empty art `--tp-empty-art`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `notifications.list`. Open a row → `notifications.markRead`, then go to its link. "Mark all read" → `notifications.markAllRead` (optimistic) (TFV2-0146 MUTATES; v3 actions).
- Each row is a link with a visible focus ring. Its accessible name includes "New" when unread (TFV2-0097).
- "Open Preferences" goes to the notification preferences (v3: `settings-prefs#notify`).
- After "Mark all read", a polite status line confirms it. Loading and offline use `role="status"`.
- Hebrew: full mirror; icon at inline start, "New" at inline end; times stay LTR (TFV2-0146 SPEC; TFV2-0097).

### Motion
- Read-state change ≤250 ms, a 120 ms fade on the "New" badge (TFV2-0146 SPEC; DESIGN §7). Button press 120 ms.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. "Mark all read" sits under the title. Rows full width. No sideways scroll.
- **1280:** rail + centred paper (max 760); "Mark all read" at the end of the page head. Docked coach when open.
- Playwright: markRead → markAllRead, plus empty, at 390 and 1280, EN and HE (TFV2-0146 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0146 | Screen: Notifications | MVP | in-app only |
| TFV2-0078 | Notifications backend | MVP | |
| TFV2-0097 | ListRow | MVP | |

### OPEN
- OPEN notifications-1: The ticket makes "Mark all read" the one primary (accent) action; v3 calls it "one quiet button". The ticket wins. Confirm the accent style here. (TFV2-0146 SPEC vs v3 flow 3)
- OPEN notifications-2: Label: ticket "Mark all read" vs v3 "Mark all as read". The design follows the ticket. Confirm. (TFV2-0146 SPEC vs v3)
- OPEN notifications-3: The offline HE line in the ticket ("…כשתחזרי.") differs from the StateOffline default ("…כשתחזרי לרשת."), and v3 adds "New notices show up once you reconnect." Which line? (TFV2-0146 SPEC vs TFV2-0123 vs v3)
- OPEN notifications-4: What does "Mark all read" do when nothing is unread: hidden, disabled, or no-op? (gap)
- OPEN notifications-5: Error copy differs: ticket "Couldn't load notifications." with no second line vs v3 "Couldn't load your notifications." + "Nothing was missed. Try again in a moment." TFV2-0122 adds "Your data is safe." Which body line? (TFV2-0146 SPEC vs v3 vs TFV2-0122)
- OPEN notifications-6: The Preferences link target `settings-prefs#notify` and the "Billing notices always stay on" rule come from v3 only. Confirm both. (v3 flow 4)
- OPEN notifications-7: Does the list cap at 30 (v3 `limit: 30`), and is there any "show older"? (v3 header; gap)
