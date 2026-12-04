# Preferences — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/preferences` | TFV2-0309 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

**Screen-specific:**

- Includes dyslexia mode, text size, language and, once decided, the theme (OPEN).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-preferences.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/preferences` (`apps/web/app/(tempo)/settings/preferences/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/settings-prefs.html`
**Built by:** TFV2-0309 (screen) · TFV2-0306, TFV2-0307 (components) · TFV2-0265, TFV2-0267 (backend) · shared components named in the SPEC: Segmented (TFV2-0098), Switch (TFV2-0116), Select (TFV2-0115), Dial (TFV2-0119)

### Purpose
A person sets how Tempo looks, how the coach behaves and how their week works, and each change saves at once.

### Who sees it and when
- A signed-in person who opens Settings → Preferences (APP-FLOW route table: `/settings/preferences`).
- Defaults always exist, so there is no empty case (v3 header). New people start with the coach dial at 4 (v3 flow 6).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): title "Preferences", sub line, and a quiet status line that says "Saved".
- **SettingsSection** (TFV2-0306): three cards: "How Tempo looks", "How the coach works", "Your week and notices" (v3 flow 1).
- **SettingRow** (TFV2-0307): one row per setting, label and help at the start, control at the end. Stacked rows for the segmented controls.
- **Segmented** (TFV2-0098): Theme (Light / Dark / Match this device), Language (English / עברית), Text size (Small / Medium / Large).
- **Switch** (TFV2-0116): Reading font. Notice switches. "Billing notices" is locked on with `aria-disabled`.
- **Badge** (TFV2-0093): "Follows device" on the Less motion row. It is not a switch.
- **Dial** (TFV2-0119) / **CoachDial** copy (TFV2-0211): coach dial 0–10, number and word (Quiet / Steady / Push).
- **Select** (TFV2-0115): "Week starts on", Sunday / Monday.
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Three cards with current values. No Save button. | TFV2-0309 SPEC + DO_NOT; v3 |
| loading | Skeleton rows; label "Loading your preferences". Cards hidden. | TFV2-0309 TESTS; v3 |
| empty | n/a: defaults always exist. v3 shows the loading skeleton for `?state=empty`. | v3 header |
| error | "Couldn't load your preferences." + "Your settings are safe. Try again in a moment." + Retry. | TFV2-0309 TESTS; v3 |
| offline | Caution banner "You're offline. Changes save when you're back." + "Look and text size change on this device right away." Controls stay usable. | TFV2-0309 TESTS; v3 |
| success | Status line "Saved." after each change. Theme and text size apply at once. Hebrew flips the layout. | TFV2-0309 GOAL + TESTS; v3 flow 2 |
| disabled | Only the Billing notices switch: locked on, `aria-disabled`, help says why. | TFV2-0309 SPEC + DO_NOT |
| dial-moving | Number and word update as the slider moves; the save waits 400 ms (debounce). | TFV2-0309 NUMBERS; TFV2-0267 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0309) — these win where the v3 file differs
| EN | HE |
|---|---|
| Preferences | העדפות |
| How Tempo looks | איך Tempo נראה |
| Theme | ערכת צבעים |
| Light | בהירה |
| Dark | כהה |
| Match this device | כמו במכשיר |
| Language | שפה |
| Text size | גודל טקסט |
| Reading font | גופן קריאה |
| Less motion | פחות תנועה |
| How the coach works | איך המאמן עובד |
| Week starts on | השבוע מתחיל ביום |
| Billing notices | הודעות על תשלום |

### Full string table from `docs/design/v3/screens/web/settings-prefs.html` (the ticket cites it as the string source)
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
| `pr.title` | Preferences | העדפות |
| `pr.sub` | Make Tempo comfortable to read and to use. Changes save as you go. | שיהיה לך נוח לקרוא ולעבוד ב־Tempo. השינויים נשמרים תוך כדי. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | Look and text size change on this device right away. | המראה וגודל הטקסט משתנים במכשיר הזה מיד. |
| `look.title` | How Tempo looks | איך Tempo נראה |
| `theme.label` | Theme | ערכת צבעים |
| `theme.light` | Light | בהירה |
| `theme.dark` | Dark | כהה |
| `theme.system` | Match this device | כמו במכשיר |
| `lang.label` | Language | שפה |
| `lang.help` | Hebrew turns the layout right to left. | בעברית הפריסה עוברת לימין לשמאל. |
| `size.label` | Text size | גודל טקסט |
| `size.help` | Changes text everywhere in Tempo. | משנה את הטקסט בכל Tempo. |
| `size.s` | Small | קטן |
| `size.m` | Medium | בינוני |
| `size.l` | Large | גדול |
| `dys.label` | Reading font | גופן קריאה |
| `dys.help` | A font made for easier reading, with more space between letters. Helpful with dyslexia. | גופן שנבנה לקריאה קלה יותר, עם יותר רווח בין האותיות. עוזר עם דיסלקציה. |
| `switch.off` | Off | כבוי |
| `motion.label` | Less motion | פחות תנועה |
| `motion.help` | Tempo follows your device. When "Reduce motion" is on in your system settings, animations stop and words carry the meaning. | Tempo עוקב אחרי המכשיר שלך. כשהאפשרות ״הפחתת תנועה״ פועלת בהגדרות המערכת, האנימציות נעצרות והמילים נושאות את המשמעות. |
| `motion.badge` | Follows device | לפי המכשיר |
| `coach.title` | How the coach works | איך המאמן עובד |
| `coach.desc` | This is the starting point for every new chat. You can still change it inside a chat. | זו נקודת ההתחלה לכל שיחה חדשה. אפשר עדיין לשנות את זה בתוך שיחה. |
| `dial.label` | How much should the coach push? | כמה שהמאמן ידחוף? |
| `dial.of` | of 10 | מתוך 10 |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דוחף |
| `dial.help` | Quiet: the coach waits for you to ask. Steady: gentle check-ins. Push: more nudges and firmer plans. | שקט: המאמן מחכה שתבקשי. יציב: בדיקות עדינות. דוחף: יותר תזכורות ותוכניות נחרצות יותר. |
| `wk.title` | Your week and notices | השבוע וההתראות שלך |
| `wk.label` | Week starts on | השבוע מתחיל ביום |
| `wk.help` | Used by the calendar and your weekly page. | משמש את לוח השנה ואת הדף השבועי שלך. |
| `wk.sun` | Sunday | ראשון |
| `wk.mon` | Monday | שני |
| `n1.label` | Weekly page is ready | הדף השבועי מוכן |
| `n1.help` | A short notice when your new week is set up. | הודעה קצרה כשהשבוע החדש שלך מוכן. |
| `switch.on` | On | פועל |
| `n2.label` | Replies from the founder | תשובות מהמייסד |
| `n2.help` | When Amit answers something you asked. | כשעמית עונה על משהו ששאלת. |
| `n3.label` | Billing notices | הודעות על תשלום |
| `n3.help` | Always on, so a charge never surprises you. You'll hear 3 days, 1 day and 1 hour before any plan change. | תמיד פועל, כדי שחיוב אף פעם לא יפתיע אותך. תקבלי הודעה 3 ימים, יום אחד ושעה אחת לפני כל שינוי במסלול. |
| `loading` | Loading your preferences | טוען את ההעדפות שלך |
| `error.title` | Couldn't load your preferences. | לא הצלחנו לטעון את ההעדפות. |
| `error.body` | Your settings are safe. Try again in a moment. | ההגדרות שלך בטוחות. נסי שוב בעוד רגע. |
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
| `saved` | Saved. | נשמר. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Cards `--tp-paper`, border `--tp-line`, radius `--tp-radius-lg`, padding `--tp-space-5` (TFV2-0306).
- Segmented track `--tp-sunken`, chosen chip `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Switch shows the word "On" / "Off", never colour alone (TFV2-0116). Locked switch keeps the same look plus the help line.
- Badge `--tp-info-wash` / `--tp-info` ("Follows device").
- Dial number `--tp-font-mono` in a `.tp-num` LTR span; word beside it.
- Help text `--tp-text-sm`, `--tp-ink-muted`. Status line `--tp-ink-muted`.
- Offline banner `--tp-caution-wash` / `--tp-caution`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Load: `profiles.getPrefs`. Any change: `profiles.updatePrefs({ key, value })`, optimistic, saves on change (v3 header). Dial: `profiles.setCoachDial({ value })`, debounced 400 ms (TFV2-0267; TFV2-0309 NUMBERS).
- No Save button (TFV2-0309 DO_NOT). The "Saved." line is a `role="status"` live region.
- Segmented controls are radiogroups. Arrow keys move the choice and swap direction in RTL (TFV2-0098).
- Switch is `role="switch"` with `aria-checked`. Billing notices: `aria-disabled="true"`; pressing it does nothing; the help line explains (TFV2-0309 SPEC).
- Dial: `input[type=range]` 0–10, `aria-valuetext` "{value} of 10, {word}" (TFV2-0119).
- Less motion: a badge and help text that say where to change the device setting (v3 flow 5).
- Hebrew: choosing עברית flips the page to RTL at once (TFV2-0309 TESTS). Logical properties only. Slider direction flips in RTL (TFV2-0119).

### Motion
- Switch thumb and dial thumb move with transform, ≤ 250 ms (TFV2-0116, TFV2-0119). Status line fades in (opacity, `--tp-dur-base` 180 ms). Ease-out `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Reduced motion: all instant. This screen also states that Tempo follows the device setting.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, `--tp-space-4` gutter, tab bar at the bottom. Segmented controls go full width (`--block`) under their label (TFV2-0098). The dial spans the card.
- **1280:** rail + narrow page. Segmented controls sit inline. Cards stack in one column.
- Playwright checks both widths in EN and HE (TFV2-0309 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0309 | Settings preferences screen | MVP | OPEN: week start default |
| TFV2-0306 | SettingsSection | MVP | |
| TFV2-0307 | SettingRow | MVP | |
| TFV2-0265 | preferences get/update + analyticsOptIn (backend) | MVP | OPEN: time zone storage |
| TFV2-0267 | profiles.setCoachDial (backend) | MVP | |

### OPEN
- OPEN prefs-1: Should the week start on Sunday or Monday by default? (TFV2-0309 OPEN; REWRITE-PLAN §4 conflict 10)
- OPEN prefs-2: Where is the person's time zone stored, `users` or `preferences`? This screen has no time-zone row; should it have one? (TFV2-0265 OPEN; conflict 13)
- OPEN prefs-3: Language is on both Profile and Preferences. Which one is the real setting? (TFV2-0308 vs TFV2-0309)
- OPEN prefs-4: v3 adds two notice switches, "Weekly page is ready" and "Replies from the founder". The ticket copy lists only "Billing notices". Keep both? (v3 markup vs TFV2-0309 SPEC)
- OPEN prefs-5: Theme and reading font are device-local today (APP-FLOW; DESIGN §11 key `tempo-dyslexia`). The ticket saves them to the account with `profiles.updatePrefs`. Which is it? (APP-FLOW route table vs TFV2-0309)
- OPEN prefs-6: The Hebrew word for "Push" differs: "דחיפה" in TFV2-0119 and "דוחף" in TFV2-0211. Which one? (TFV2-0119 vs TFV2-0211)
- OPEN prefs-7: What shows if a change fails to save? There is no save-error copy and the change is optimistic. (TFV2-0309 SPEC)
- OPEN prefs-8: `profiles.getPrefs` / `profiles.updatePrefs` are named here, but TFV2-0265 builds `preferences.get` / `preferences.update`. Which names? (TFV2-0309 STEPS 3 vs TFV2-0265 SPEC)
