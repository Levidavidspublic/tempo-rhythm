# Privacy — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/privacy` | TFV2-0310 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-privacy.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/privacy` (`apps/web/app/(tempo)/settings/privacy/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/settings-privacy.html`
**Built by:** TFV2-0310 (screen) · TFV2-0306, TFV2-0307, TFV2-0311 (components) · no backend ticket in Depends · shared components named in the SPEC: Switch (TFV2-0116), Notice (TFV2-0092)

### Purpose
A person controls usage data, asks for a copy of everything, and can delete their account with a 30-day grace period.

### Who sees it and when
- A signed-in person who opens Settings → Privacy.
- After asking to delete, the same person sees a pending notice at the top with the final date and Restore, for 30 days (v3 flow 4; TFV2-0310 NUMBERS).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): "Privacy" and one sub line.
- **Notice, pending deletion** (TFV2-0092): the final date and a "Restore my account" button. Shown only while deletion is pending.
- **SettingsSection** (TFV2-0306): "Usage data", "Your data", "Leave Tempo".
- **SettingRow** (TFV2-0307) + **Switch** (TFV2-0116): "Help improve Tempo". Off by default.
- **SettingRow** + secondary button: "Download a copy of everything" → "Request my copy". The button becomes a status line after the request.
- **SettingRow** + ghost link: "Privacy policy" → "Read it" (`/privacy`).
- **SettingRow `tone=danger`** + danger-ghost button: "Delete my account".
- **ConfirmDialog** (TFV2-0311): "Delete your account?" Lists what goes, a tick box, and a danger button that only works after the tick. The destructive button is not the accent. v3 builds it as a MobileSheet. See OPEN.
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123). **UndoToast** (TFV2-0038) for the toasts.

### States
| State | What shows | Source |
|---|---|---|
| default | Three cards. Usage data Off. Export button. Delete row. | TFV2-0310 SPEC; v3 |
| loading | Skeleton; label "Loading your privacy settings". | TFV2-0310 TESTS; v3 |
| empty | n/a: there is always something to show. v3 shows the skeleton for `?state=empty`. | v3 header |
| error | "Couldn't load your privacy settings." + "Nothing was changed or shared. Try again in a moment." + Retry. | v3 |
| offline | Caution banner + "Export and delete need a connection, so they wait until you're back." | TFV2-0310 TESTS; v3 |
| success | Usage data on: toast "Thank you. Usage data is on." Off: "Usage data is off." | TFV2-0310 TESTS; v3 dictionary |
| disabled | The confirm's delete button stays disabled (`aria-disabled`) until the box is ticked: "Tick this to turn on the delete button." | TFV2-0310 SPEC |
| export requested | The button becomes a status line: "We're putting your file together. A link will arrive at {email}." | v3 header + dictionary |
| deletion pending | Notice at top: "Your account will be deleted on {date}." + Restore. Toast "Account set to delete in 30 days" with Undo. | TFV2-0310 TESTS; v3 flow 4 |
| restored | Notice hides. Toast "Welcome back. Your account is restored." | TFV2-0310 TESTS; v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0310) — these win where the v3 file differs
| EN | HE |
|---|---|
| Privacy | פרטיות |
| Help improve Tempo | לעזור לשפר את Tempo |
| Download a copy of everything | להוריד עותק של הכול |
| Request my copy | לבקש עותק |
| Leave Tempo | לעזוב את Tempo |
| Delete my account | למחוק את החשבון שלי |
| Delete your account? | למחוק את החשבון שלך? |
| Tick this to turn on the delete button. | סמני כאן כדי להפעיל את כפתור המחיקה. |
| Restore my account | לשחזר את החשבון |

### Full string table from `docs/design/v3/screens/web/settings-privacy.html` (the ticket cites it as the string source)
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
| `pv.title` | Privacy | פרטיות |
| `pv.sub` | Your data is yours. Take it with you, or take it away. | המידע שלך שייך לך. אפשר לקחת אותו איתך, או למחוק אותו. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | Export and delete need a connection, so they wait until you're back. | ייצוא ומחיקה צריכים חיבור, אז הם יחכו עד שתחזרי. |
| `pend.title` | Your account will be deleted on Wed 11 Nov 2026. | החשבון שלך יימחק ביום ד׳ 11.11.2026. |
| `pend.body` | Until then, everything is kept and you can bring it all back. | עד אז הכול נשמר, ואפשר להחזיר הכול. |
| `pend.btn` | Restore my account | לשחזר את החשבון |
| `an.title` | Usage data | נתוני שימוש |
| `an.label` | Help improve Tempo | לעזור לשפר את Tempo |
| `an.help` | Shares which buttons and screens get used, so Amit can see what's confusing. Never what you write or say. Off unless you turn it on. | משתף באילו כפתורים ומסכים משתמשים, כדי שעמית יראה מה מבלבל. אף פעם לא את מה שאת כותבת או אומרת. כבוי, אלא אם תפעילי. |
| `switch.off` | Off | כבוי |
| `data.title` | Your data | המידע שלך |
| `ex.label` | Download a copy of everything | להוריד עותק של הכול |
| `ex.help` | Your pages, tasks, habits, chats and memories, in one ZIP file. We email you a link when it's ready, usually within a few minutes. | הדפים, המשימות, ההרגלים, השיחות והזיכרונות שלך, בקובץ ZIP אחד. נשלח לך קישור במייל כשהוא מוכן, בדרך כלל תוך כמה דקות. |
| `ex.btn` | Request my copy | לבקש עותק |
| `pol.label` | Privacy policy | מדיניות הפרטיות |
| `pol.help` | The full details, in plain words. | כל הפרטים, במילים פשוטות. |
| `pol.btn` | Read it | לקריאה |
| `del.title` | Leave Tempo | לעזוב את Tempo |
| `del.label` | Delete my account | למחוק את החשבון שלי |
| `del.help` | Everything is hidden right away and removed for good after 30 days. Change your mind before then and it all comes back. | הכול מוסתר מיד ונמחק לתמיד אחרי 30 יום. אם תתחרטי לפני כן, הכול חוזר. |
| `del.btn` | Delete my account | למחוק את החשבון שלי |
| `loading` | Loading your privacy settings | טוען את הגדרות הפרטיות שלך |
| `error.title` | Couldn't load your privacy settings. | לא הצלחנו לטעון את הגדרות הפרטיות. |
| `error.body` | Nothing was changed or shared. Try again in a moment. | שום דבר לא השתנה ושום דבר לא שותף. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `ds.title` | Delete your account? | למחוק את החשבון שלך? |
| `ds.body` | This hides everything now and removes it for good after 30 days: | זה מסתיר הכול עכשיו ומוחק לתמיד אחרי 30 יום: |
| `ds.l1` | Your pages, tasks, habits and plans | הדפים, המשימות, ההרגלים והתוכניות שלך |
| `ds.l2` | Your chats with the coach and what Tempo remembers | השיחות שלך עם המאמן ומה ש־Tempo זוכר |
| `ds.l3` | Your plan. Nothing more is charged. | המסלול שלך. לא יהיו עוד חיובים. |
| `ds.tip` | Want a copy first? Request it on this page before you go. | רוצה עותק קודם? אפשר לבקש אותו בדף הזה לפני שאת הולכת. |
| `ds.ok` | I understand. Delete my account in 30 days. | הבנתי. למחוק את החשבון שלי בעוד 30 יום. |
| `ds.need` | Tick this to turn on the delete button. | סמני כאן כדי להפעיל את כפתור המחיקה. |
| `ds.keep` | Keep my account | להשאיר את החשבון |
| `ds.confirm` | Delete my account | למחוק את החשבון שלי |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `sheet.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `switch.on` | On | פועל |
| `an.on` | Thank you. Usage data is on. | תודה. נתוני השימוש פועלים. |
| `an.off` | Usage data is off. | נתוני השימוש כבויים. |
| `ex.sent` | We're putting your file together. A link will arrive at maya.ronen@example.com. | אנחנו מכינים את הקובץ שלך. הקישור יגיע אל maya.ronen@example.com. |
| `deleted` | Account set to delete in 30 days | החשבון יימחק בעוד 30 יום |
| `restored` | Welcome back. Your account is restored. | ברוכה השבה. החשבון שלך שוחזר. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Cards `--tp-paper`, `--tp-line`, `--tp-radius-lg`, padding `--tp-space-5`.
- Danger row label `--tp-danger`. Danger-ghost button: `--tp-danger` text. Confirm button `--tp-danger-wash` ground with `--tp-danger` text and border (never `--tp-accent`) (TFV2-0311).
- Pending notice `--tp-danger-wash` with `--tp-danger` icon (v3 uses tone "danger").
- Switch word "On" / "Off". Help `--tp-text-sm`, `--tp-ink-muted`.
- Confirm sheet `--tp-glass` with `--tp-glass-solid` fallback, `--tp-shadow-modal`, scrim `--tp-scrim`, radius `--tp-radius-xl` at 768+.
- Offline banner `--tp-caution-wash`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `profiles.getPrivacy` (v3 header) → `{ analyticsOptIn, exportStatus, deletion }`.
- Usage data switch: `profiles.updatePrefs({ key: "analyticsOptIn", value })`, optimistic. Default off (TFV2-0310 DO_NOT; TFV2-0265).
- Export: `dsr.requestDataExport({})`. A ZIP is built and a link is emailed (v3 header).
- Delete: opens the confirm. Tick → button enables → `dsr.requestAccountDeletion({})`. Soft delete now, hard delete after 30 days. Never delete at once (TFV2-0310 DO_NOT).
- Restore: `dsr.cancelAccountDeletion({})` from the notice or the toast's Undo, any time in the 30 days.
- Confirm: `role="alertdialog"`, `aria-modal`, focus trapped, Esc closes, focus returns to "Delete my account" (TFV2-0311). The tick box is `aria-describedby` the hint; the delete button too.
- After confirming, focus moves to the pending notice title (v3 script).
- Hebrew: RTL, logical properties. The date in the notice sits in a `.tp-num` LTR span where it uses digits.

### Motion
- Confirm opens in `--tp-dur-slow` 240 ms and closes in `--tp-dur-exit` 160 ms (TFV2-0311). Toast rises 240 ms. Switch thumb ≤ 250 ms. Only transform and opacity.
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** cards stack full width. Stacked rows put the button under the text. The confirm is a bottom sheet with a grabber (v3 MobileSheet).
- **1280:** rail + narrow page. The confirm is a centred dialog (sheet becomes centred at 768 and up, components.md §2.17).
- Playwright checks both widths in EN and HE (TFV2-0310 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0310 | Settings privacy screen | MVP | |
| TFV2-0306 | SettingsSection | MVP | |
| TFV2-0307 | SettingRow | MVP | |
| TFV2-0311 | ConfirmDialog | MVP | |

### OPEN
- OPEN privacy-1: No ticket builds `profiles.getPrivacy`, `dsr.requestDataExport`, `dsr.requestAccountDeletion` or `dsr.cancelAccountDeletion`. The only related ticket is TFV2-0455 (Gen 2). Who builds them for MVP? (TFV2-0310 STEPS 3)
- OPEN privacy-2: ConfirmDialog is "a title, one plain sentence and two buttons". This confirm needs a list, a tip and a tick box. Extend ConfirmDialog, or use MobileSheet (TFV2-0320, Gen 1) like v3? (TFV2-0311 vs v3 markup)
- OPEN privacy-3: v3 gives the pending notice tone "danger", but Notice only has info / caution / success / error. Use "error"? (v3 vs TFV2-0092)
- OPEN privacy-4: `exportStatus` can be "ready", but there is no copy for it. What does the row say when the file is ready? (v3 header)
- OPEN privacy-5: During the 30-day grace, what does the person see on other screens, and after signing in again? Only this page's notice is specified. (TFV2-0310 GOAL; v3 flow 4)
- OPEN privacy-6: The toast "Account set to delete in 30 days" has Undo. Is that Undo the same as Restore (no 5-minute limit), or a 5-minute window like other toasts? (v3 script vs TFV2-0038)
