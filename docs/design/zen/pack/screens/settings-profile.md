# Profile — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/profile` | TFV2-0308 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-profile.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/profile` (`apps/web/app/(tempo)/settings/profile/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/settings-profile.html`
**Built by:** TFV2-0308 (screen) · TFV2-0306, TFV2-0307 (components) · TFV2-0266 (backend) · shared components named in the SPEC: Form (TFV2-0111), Field, Radio (TFV2-0118), Select (TFV2-0115), EmailField (TFV2-0053), FormErrorSummary (no ticket)

### Purpose
A person edits their full name, the name Tempo calls them, their Hebrew address form, their email and their language.

### Who sees it and when
- A signed-in person who opens Settings → Profile (APP-FLOW route table: `/settings/profile`).
- Every signed-in person has a profile, so there is no empty case (v3 header).
- Sign out from here goes back to `/sign-in` (v3 header).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): title "Profile" and one sub line.
- **SettingsSection** (TFV2-0306): two cards. "About you" holds the form. "Signing in" holds the sign-out row.
- **Form** (TFV2-0111): wraps the five fields and the actions.
- **FormErrorSummary** (components.md §2.8; no ticket): appears at the top of the form on a failed save, takes focus, links to each field.
- **Field / TextInput** (TFV2-0113): "Full name" and "What should Tempo call you?". Both `dir="auto"`.
- **Radio** (TFV2-0118): "How should Tempo speak to you in Hebrew?" with "Feminine" / "Masculine". Each shows the Hebrew hint word (v3).
- **EmailField** (TFV2-0053): "Email", `dir="ltr"`, help line says sign-in is by link only.
- **Select** (TFV2-0115): "Language", English / עברית.
- **Button, primary** (TFV2-0032): "Save changes". The one accent action.
- **Button, ghost**: "Undo my edits" (reset). In v3 only, not in the ticket. See OPEN.
- **SettingRow** (TFV2-0307): "Sign out on this device" with a secondary "Sign out" button.
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123).
- **UndoToast** (TFV2-0038): toasts "Saved" and "Signed out. See you soon." (v3 comment and dictionary).

### States
| State | What shows | Source |
|---|---|---|
| default | Both cards. Fields filled from `profiles.getMine`. "Save changes" enabled. | TFV2-0308 SPEC; v3 |
| loading | Skeleton rows; screen-reader label "Loading your profile". Cards hidden. | TFV2-0308 SPEC; v3 |
| empty | n/a: a profile always exists. v3 shows the loading skeleton for `?state=empty`. | v3 header |
| error | "Couldn't load your profile." + "Your details are safe. Try again in a moment." + Retry. | TFV2-0308 SPEC; v3 |
| field-errors | Summary at top ("Two things need a look before saving" / "One thing…"), focused. Error under each field: blank name, blank call-me, malformed email. | TFV2-0308 SPEC + TESTS; v3 |
| offline | Caution banner "You're offline. Changes save when you're back." + "You can keep editing. Nothing is lost." Form stays usable. | TFV2-0308 SPEC; v3 |
| success | Toast "Saved". Email change shows the note "We sent a link to the new address. Your email changes when you open it." Sign out shows a toast. | TFV2-0308 TESTS; v3 |
| disabled | Not named by the ticket. Save while sending is OPEN. | — |
| email-change pending | The email stays the old one until the link is opened. The status note under the form says so. | v3 flow 2; TFV2-0308 DO_NOT |

### Visible strings (EN / HE)

### From the ticket (TFV2-0308) — these win where the v3 file differs
| EN | HE |
|---|---|
| Profile | פרופיל |
| Full name | שם מלא |
| What should Tempo call you? | איך ש־Tempo יקרא לך? |
| How should Tempo speak to you in Hebrew? | איך ש־Tempo ידבר אלייך בעברית? |
| Feminine | בלשון נקבה |
| Masculine | בלשון זכר |
| Email | אימייל |
| Language | שפה |
| Save changes | שמירת השינויים |
| Sign out | יציאה |

### Full string table from `docs/design/v3/screens/web/settings-profile.html` (the ticket cites it as the string source)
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
| `sp.title` | Profile | פרופיל |
| `sp.sub` | Who you are to Tempo. Change anything, any time. | מי את בשביל Tempo. אפשר לשנות הכול, בכל רגע. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | You can keep editing. Nothing is lost. | אפשר להמשיך לערוך. שום דבר לא הולך לאיבוד. |
| `about.title` | About you | עלייך |
| `about.desc` | Only you and the coach see this. | רק את והמאמן רואים את זה. |
| `err.title` | Two things need a look before saving | שני דברים צריכים מבט לפני השמירה |
| `f.name` | Full name | שם מלא |
| `f.name.err` | Add a name. Your first name is enough. | הוסיפי שם. מספיק השם הפרטי. |
| `f.call` | What should Tempo call you? | איך ש־Tempo יקרא לך? |
| `f.call.help` | The coach uses this name. A nickname is fine. | המאמן משתמש בשם הזה. גם כינוי זה בסדר. |
| `f.call.err` | Add the name you'd like to hear. | הוסיפי את השם שנעים לך לשמוע. |
| `f.addr` | How should Tempo speak to you in Hebrew? | איך ש־Tempo ידבר אלייך בעברית? |
| `f.addr.fem` | Feminine | בלשון נקבה |
| `f.addr.masc` | Masculine | בלשון זכר |
| `f.addr.help` | Hebrew changes words for each. English stays the same. | בעברית המילים משתנות לפי הפנייה. באנגלית הכול נשאר אותו דבר. |
| `f.email` | Email | אימייל |
| `f.email.help` | You sign in with a link sent here. There is no password. If you change it, we send a link to the new address, and the change happens when you open it. | את נכנסת עם קישור שנשלח לכאן. אין סיסמה. אם תשני אותו, נשלח קישור לכתובת החדשה, והשינוי יקרה כשתפתחי אותו. |
| `f.email.err` | That email looks incomplete. It should look like name@example.com. | נראה שהאימייל לא שלם. הוא צריך להיראות כמו name@example.com. |
| `f.lang` | Language | שפה |
| `f.lang.help` | For the app and the coach. Hebrew reads right to left. | לאפליקציה ולמאמן. עברית נקראת מימין לשמאל. |
| `save` | Save changes | שמירת השינויים |
| `reset` | Undo my edits | ביטול העריכות שלי |
| `sign.title` | Signing in | כניסה |
| `so.label` | Sign out on this device | יציאה במכשיר הזה |
| `so.help` | Your pages stay safe. Sign back in with a link to your email. | הדפים שלך נשארים בטוחים. אפשר להיכנס שוב עם קישור לאימייל. |
| `so.btn` | Sign out | יציאה |
| `loading` | Loading your profile | טוען את הפרופיל שלך |
| `error.title` | Couldn't load your profile. | לא הצלחנו לטעון את הפרופיל. |
| `error.body` | Your details are safe. Try again in a moment. | הפרטים שלך בטוחים. נסי שוב בעוד רגע. |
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
| `saved` | Saved | נשמר |
| `signedout` | Signed out. See you soon. | יצאת. נתראה בקרוב. |
| `err.one` | One thing needs a look before saving | דבר אחד צריך מבט לפני השמירה |
| `email.sent` | We sent a link to the new address. Your email changes when you open it. | שלחנו קישור לכתובת החדשה. האימייל ישתנה כשתפתחי אותו. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; cards `--tp-paper`, border `--tp-line`, radius `--tp-radius-lg`; card padding `--tp-space-5` (TFV2-0306).
- Card title `--tp-font-serif` at `--tp-text-lg`; help text `--tp-text-sm` in `--tp-ink-muted`.
- Setting row min height `--tp-touch` + `--tp-space-4`, top border `--tp-line`.
- Inputs `--tp-line-control`; focus ring `--tp-accent` with `--tp-focus-w` / `--tp-focus-gap`.
- Error summary `--tp-danger-wash` ground, `--tp-danger` edge; field error text `--tp-danger`.
- Primary button `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Sign out is secondary (`--tp-line-control` outline).
- Offline banner `--tp-caution-wash` / `--tp-caution`. Toast `--tp-glass` with `--tp-glass-solid` fallback, `--tp-shadow-float`.
- Width: PageLayout narrow (`--tp-measure` per TFV2-0086; v3 CSS uses `--tp-paper-max`).

### Interactions, keyboard and screen reader
- Load: `profiles.getMine`. Save: `profiles.update({ fullName, callMe, address, lang })`. Not optimistic; toast "Saved" after the server answers (v3 header).
- Email change: `auth.requestEmailChange({ newEmail })`. The email only changes after the link is opened. Never change it directly (TFV2-0308 DO_NOT).
- Sign out: `auth.signOut`. No confirm, because nothing is lost (v3 flow 5). Then `/sign-in`.
- Enter in a field submits. Tab order: name → call-me → address radios → email → language → Save changes → (Undo my edits) → Sign out.
- Failed save: focus moves to the summary; each summary item links to its field. Each field error is tied with `aria-describedby` and the field gets `aria-invalid` (v3 flow 3–4).
- Radios use arrow keys inside the group. Labels never disappear (v3 flow 1).
- No password field anywhere (TFV2-0308 DO_NOT).
- Hebrew: `lang="he"`, `dir="rtl"`, logical properties only. Email stays `dir="ltr"`. Changing Language to Hebrew flips the layout.

### Motion
- Button press (1 px down, 98% scale, `--tp-dur-fast` 120 ms). Toast rises in `--tp-dur-slow` 240 ms and exits in `--tp-dur-exit` 160 ms. Error summary appears. Ease-out on enter, ease-in on exit. Max 250 ms (TFV2-0308 SPEC; DESIGN §7).
- Reduced motion: all instant. Skeleton does not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper with a `--tp-space-4` gutter. Glass tab bar at the bottom. Cards stack. Fields are full width. "Sign out" may wrap under its label. Nothing scrolls sideways (DESIGN §8).
- **1280:** rail (`--tp-rail-w` 264) + narrow page centred in the paper. Cards one above the other.
- Playwright checks both widths in EN and HE (TFV2-0308 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0308 | Settings profile screen | MVP | |
| TFV2-0306 | SettingsSection | MVP | |
| TFV2-0307 | SettingRow | MVP | |
| TFV2-0266 | profiles.getMine + update (backend) | MVP | |

### OPEN
- OPEN profile-1: v3 has a ghost "Undo my edits" reset button that the ticket does not list. Keep it or drop it? (v3 markup vs TFV2-0308 SPEC)
- OPEN profile-2: Language is on both Profile (`profiles.update`) and Preferences (`profiles.updatePrefs`). Which one is the real setting, and should one link to the other? (TFV2-0308 vs TFV2-0309)
- OPEN profile-3: FormErrorSummary is in components.md §2.8 but has no build ticket. Who builds it? (TFV2-0308 STEPS 2)
- OPEN profile-4: What shows if Save fails on the server? There is no save-error copy, only the load error. (TFV2-0308 SPEC)
- OPEN profile-5: Is "Save changes" disabled while saving, like sign-in's "Sending…"? The ticket does not say. (TFV2-0308 SPEC)
- OPEN profile-6: `auth.requestEmailChange` and `auth.signOut` are not built by any ticket in Depends (sign-out lives in TFV2-0013). Confirm where each comes from. (TFV2-0308 STEPS 3)
- OPEN profile-7: PageLayout `--narrow` is `--tp-measure` (68ch) in TFV2-0086 but `--tp-paper-max` (760 px) in the v3 CSS. Which width? This affects every narrow settings page. (TFV2-0086 vs v3 tempo.css)
- OPEN profile-8: A `/settings/passkeys` route ("Passkeys, coming soon") still exists on integration, while this screen says sign-in is by link only. Should the Signing in card mention it, or is that route going away? (APP-FLOW route table; TFV2-0013)
