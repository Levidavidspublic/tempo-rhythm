# Settings — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/settings.tsx` | TFV2-0333 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-settings.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/settings.tsx` (exists on integration) · **Layout:** mobile shell (MobileTopBar; v3 says `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/settings.html`
**Built by:** TFV2-0333 (screen) · TFV2-0319 (TabBar + TouchRow), TFV2-0321 (i18n + RTL) · backend: none in the pack (existing `preferences` functions)

### Purpose
A person changes their profile, preferences, accessibility and language on the phone, and each change applies at once.

### Who sees it and when
- A signed-in person on the phone app. v3 flow 1: opened from the avatar or from More.
- The ticket does not say how it is reached (see OPEN).

### Components
- **MobileTopBar** (components.md §2.17; shared component): back chevron, title "Settings".
- **PageHeader** (components.md §2.1; shared component): "Settings" + subtitle (v3).
- **SettingsSection** + **SettingRow** (components.md §2.9; shared component): label and help at the start, control at the end.
- **TouchRow** (TFV2-0319): rows that open another screen, at least 56 px, chevron flips in RTL.
- **Switch** (components.md §2.8; shared component): shows the word On or Off (TFV2-0333 SPEC + TESTS).
- **Segmented** (components.md §2.4; shared component): language, text size, theme (v3).
- **Field** (components.md §2.8): "What should the coach call you?" (v3).
- **Dial 0–10** (components.md §2.8 / §2.10): number and word, quiet / steady / push (v3 flow 4).
- **MobileSheet** (TFV2-0320; shared component): sign-out confirm and delete-account confirm (v3).
- **Button** (sign out) and **Avatar** (v3).
- **StateLoading / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123). **Notice** for the "starting settings" empty case (v3).
- **TabBar** (TFV2-0319): only if this screen shows the tab bar (see OPEN).

### States
| State | What shows | Source |
|---|---|---|
| default | Rows for Profile, Preferences, Accessibility, Language (ticket). v3 groups: You, Reading and looks, Coach, Privacy, Plan, Sign out. | TFV2-0333 SPEC + TESTS; v3 flow 1–7 |
| loading | Skeleton rows, screen-reader text "Loading your settings". | TFV2-0333 SPEC; v3 flow 8 |
| empty | Does not apply: defaults always exist. v3 shows the defaults with a notice "These are the starting settings…". The ticket STEPS still say wire empty. | v3 flow 8; TFV2-0333 STEPS |
| error | v3: "Couldn't load your settings. Your data is safe." + Try again. The ticket gives no error copy. | TFV2-0333 SPEC; v3 flow 8 |
| offline | Banner "You're offline." Content stays. v3: changes save when you're back. | TFV2-0333 SPEC + TESTS |
| success | No screen. A change applies at once. v3 shows short confirmations (for example after the name saves). | v3 flow 3; v3 script |
| disabled | Not named by the ticket. | — |
| switch on / off | Switch flips, `aria-checked` updates, the word On or Off shows. | TFV2-0333 TESTS |
| sign-out confirm | Sheet "Sign out of Tempo?" Nothing is lost. Sign out / Stay signed in. | v3 flow 7 |
| delete confirm | Sheet "Delete your account?" explains the 30 days. Delete my account / Keep my account. | v3 flow 5 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0333) — these win where the v3 file differs
| EN | HE |
|---|---|
| Settings | הגדרות |
| Profile | פרופיל |
| Preferences | העדפות |
| Accessibility | נגישות |
| Language | שפה |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/settings.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Settings | הגדרות |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `page.title` | Settings | הגדרות |
| `page.sub` | Every change applies at once. Nothing here can break anything. | כל שינוי חל מיד. שום דבר כאן לא יכול לקלקל כלום. |
| `load.label` | Loading your settings | טוענים את ההגדרות שלך |
| `err.title` | Couldn't load your settings. | לא הצלחנו לטעון את ההגדרות שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | Tempo keeps working with your last settings. | Tempo ממשיכה לעבוד עם ההגדרות האחרונות שלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | These are the starting settings. | אלה הגדרות ההתחלה. |
| `empty.body` | Change anything you like. You can come back here any time. | אפשר לשנות כל מה שתרצי. אפשר לחזור לכאן בכל זמן. |
| `you.title` | You | את |
| `you.name` | Maya Ronen | מאיה רונן |
| `you.call` | What should the coach call you? | איך המאמן יקרא לך? |
| `you.callHelp` | Only the coach uses it, to talk to you. | רק המאמן משתמש בזה, כדי לדבר איתך. |
| `look.title` | Reading and looks | קריאה ומראה |
| `lang.label` | Language | שפה |
| `lang.help` | Hebrew turns the layout right to left. | בעברית הפריסה עוברת מימין לשמאל. |
| `dys.label` | Reading font | גופן קריאה |
| `dys.help` | A font made for easier reading, with more space between letters. Helpful with dyslexia. | גופן שנועד לקריאה קלה יותר, עם יותר רווח בין האותיות. עוזר עם דיסלקציה. |
| `switch.off` | Off | כבוי |
| `size.label` | Text size | גודל טקסט |
| `size.help` | Changes text everywhere in Tempo. | משנה את הטקסט בכל Tempo. |
| `size.s` | Small | קטן |
| `size.m` | Medium | בינוני |
| `size.l` | Large | גדול |
| `theme.label` | Theme | ערכת צבעים |
| `theme.light` | Light | בהירה |
| `theme.dark` | Dark | כהה |
| `theme.system` | Like my phone | כמו בטלפון |
| `coach.title` | Coach | מאמן |
| `dial.label` | How much should the coach push? | כמה המאמן ידחוף? |
| `dial.of` | of 10 | מתוך 10 |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דחיפה |
| `dial.help` | Quiet: the coach waits for you to ask. Steady: gentle check-ins. Push: more nudges and firmer plans. | שקט: המאמן מחכה שתבקשי. יציב: בדיקות עדינות. דחיפה: יותר תזכורות ותוכניות נחרצות יותר. |
| `priv.title` | Privacy | פרטיות |
| `priv.desc` | Your pages, tasks and chats are yours. You decide what leaves your phone. | הדפים, המשימות והשיחות שלך שייכים לך. את מחליטה מה יוצא מהטלפון. |
| `an.label` | Share usage analytics | שיתוף נתוני שימוש |
| `an.help` | Which buttons get tapped, never what you write. Off unless you turn it on. | על אילו כפתורים לוחצים, אף פעם לא מה שאת כותבת. כבוי עד שתפעילי. |
| `export.label` | Download my data | הורדת הנתונים שלי |
| `delete.label` | Delete my account | מחיקת החשבון שלי |
| `plan.title` | Plan | תוכנית |
| `plan.label` | Plan and billing | תוכנית וחיוב |
| `plan.value` | Free | חינמית |
| `out.btn` | Sign out | יציאה |
| `out.title` | Sign out of Tempo? | לצאת מ־Tempo? |
| `out.body` | Nothing is lost. Everything is here when you sign back in with your email. | שום דבר לא הולך לאיבוד. הכול יחכה לך כשתיכנסי שוב עם המייל שלך. |
| `out.go` | Sign out | יציאה |
| `out.stay` | Stay signed in | להישאר מחוברת |
| `del.title` | Delete your account? | למחוק את החשבון שלך? |
| `del.body` | Your account closes today. For 30 days you can sign in and bring everything back. After that, your pages, tasks, chats and memories are erased for good. | החשבון שלך ייסגר היום. במשך 30 יום אפשר להיכנס ולהחזיר הכול. אחרי זה, הדפים, המשימות, השיחות והזיכרונות יימחקו לתמיד. |
| `del.tip` | If you might want your notes, download your data first. | אם ייתכן שתרצי את הפתקים שלך, כדאי להוריד את הנתונים קודם. |
| `del.go` | Delete my account | מחיקת החשבון שלי |
| `del.keep` | Keep my account | להשאיר את החשבון |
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
| `more.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `switch.on` | On | פועל |
| `saved` | Saved. | נשמר. |
| `saved.name` | Saved. The coach will call you | נשמר. המאמן יקרא לך |
| `an.on` | Thank you. Only taps are shared, never what you write. | תודה. משותפות רק לחיצות, אף פעם לא מה שאת כותבת. |
| `an.off` | Usage analytics is off. | שיתוף נתוני השימוש כבוי. |
| `export.note` | We're putting your data together. A download link will arrive by email, usually within an hour. | אנחנו מכינים את הנתונים שלך. קישור להורדה יגיע במייל, בדרך כלל תוך שעה. |
| `del.done` | Your account is closed. You have 30 days to sign in and bring it all back. | החשבון שלך נסגר. יש לך 30 יום להיכנס ולהחזיר הכול. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; section cards `--tp-paper`, radius `--tp-radius-lg`, borders `--tp-line-card`.
- Labels `--tp-ink`; help lines `--tp-ink-muted`; row values `--tp-ink-subtle`.
- Switch track on `--tp-accent`, off `--tp-line-control`. Segmented choice marked by a dot and the word.
- Delete row `--tp-danger`; delete sheet button `--tp-danger` (components.md §2.9 `data-tone=danger`).
- Sheets glass `--tp-glass-solid`, scrim `--tp-scrim`, shadow `--tp-shadow-modal`, top corners `--tp-radius-xl` (TFV2-0320).
- Offline banner `--tp-caution-wash` + `--tp-caution`.
- Spacing `--tp-space-*`; touch `--tp-touch`; TouchRow min 56 px (TFV2-0319).

### Interactions, keyboard and screen reader
- Language and theme: `preferences.update` (the backend has `locale` and `theme`). Hebrew turns the layout RTL at once (v3 flow 3; TFV2-0321).
- The v3 header names `profiles.getMine` / `profiles.updatePrefs` / `profiles.setCoachDial`. These do not exist. The existing file uses `users.getProfile`, `users.updateMyProfile`, `preferences.get/update`, `coach.getSettings`, `coach.setDial`, `users.deleteMyAccount` (see OPEN).
- Name saves on blur (v3). Dial is debounced (v3).
- Sign out and delete each open a confirm sheet. Focus moves into the sheet and returns to the opener on close (TFV2-0320).
- Switch: `role="switch"`, `aria-checked`, visible word On/Off (TFV2-0333 TESTS).
- Segmented: `role="radio"` options; arrow keys swap in RTL (DESIGN §10).
- RTL: chevrons flip (TFV2-0333 SPEC). The email stays LTR.
- Do not add a BYOK section here (TFV2-0333 DO_NOT; that is TFV2-0364).

### Motion
- Allowed: switch thumb slide, button press (120 ms), sheet open 240 ms `--tp-ease-out` and close 160 ms `--tp-ease-in` (TFV2-0320). Max 250 ms.
- Reduced motion: all instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** one column of section cards, top to bottom. Rows are full width. Content keeps room for the tab bar. No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like. TFV2-0319: no tab bar at 768 and up (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0333 | Mobile Settings screen | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | |
| TFV2-0321 | Mobile i18n EN/HE + RTL baseline | Gen 1 | |

### OPEN
- OPEN settings-1: The ticket names four rows (Profile, Preferences, Accessibility, Language). v3 has six groups (You, Reading and looks, Coach, Privacy, Plan, Sign out). Which structure does the design use? The ticket wins unless you say otherwise. (TFV2-0333 SPEC vs v3 flow 1)
- OPEN settings-2: The v3 `profiles.*` functions do not exist. Usage analytics and "Download my data" have no backend (existing code header). Show those rows, hide them, or mark them "coming soon"? (v3 header vs existing code)
- OPEN settings-3: Text size and reading font: v3 saves them to the profile; the existing code keeps them on the phone (DESIGN §11 device-local). Which is right? (v3 vs code header)
- OPEN settings-4: The ticket gives no copy for the error state, the switch rows, sign-out and delete sheets, or the section help lines. Use the v3 copy and its Hebrew? (TFV2-0333 SPEC)
- OPEN settings-5: Offline copy: ticket "You're offline." vs v3 "You're offline. Changes save when you're back." Which wins? (TFV2-0333 SPEC vs v3)
- OPEN settings-6: Should a Notifications row link to the notification preferences screen (TFV2-0429)? No ticket says so. (gap)
- OPEN settings-7: Plan: v3 links to billing; the existing code says billing is not on the phone yet. What does the Plan row do? (v3 flow 6 vs code header)
- OPEN settings-8: How is Settings reached: the avatar, a More sheet (v3), or something else, given four tabs and no More in TFV2-0319? (v3 flow 1 vs TFV2-0319)
- OPEN settings-9: What should this native screen look like at 768–1280? (TFV2-0333 SPEC breakpoints)
