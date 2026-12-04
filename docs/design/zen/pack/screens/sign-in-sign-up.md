# Sign up — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | auth | app | small-still | no | no | `web: sign-up` | TFV2-0058 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Auth layout: one paper card (radius 20, soft card shadow) centred on the washi ground. The ground keeps its paper-fibre grain only; no watercolour (RULES H5).
- Card top: the logo (30 px T-metronome) next to the brand text, then the title in Newsreader 500 (page-title texture allowed), then the lede in muted ink.
- Above the title sits a 64 px metronome in `steady`, still, no swing (`small-still`). On link-sent and approval-pending it is `resting` with its tea.
- One main button (indigo in A, vermilion in B). Everything else is an outline pill or a text link.
- Motion: the card fades in and rises 8 px in 240 ms on load. No scenes, no wave.

**Screen-specific:**

- **Change (Amit, 8 Nov): two ways in.**
   1. Free: "Ask to join" (the main button, as before) leads to approval-pending. Amit approves each person by hand; approved beta testers get premium free.
   2. Paid and instant: under the note, a divider "Don't want to wait?" and an outline button "Start now with the $1 trial" with the line "Instant access, no waiting for approval." These lead to hosted checkout (Paddle or Whop), then to the magic link, then to onboarding.
- New strings (EXTRAPOLATED, Hebrew in plural address per DESIGN):

| EN | HE |
|---|---|
| Don't want to wait? | לא רוצים לחכות? |
| Start now with the $1 trial | התחילו עכשיו בניסיון ב-$1 |
| Instant access, no waiting for approval. | גישה מיידית, בלי לחכות לאישור. |

- The free path stays the one main button (RULES H1); the trial is secondary.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/sign-in-sign-up.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/sign-up` (`apps/web/app/sign-up/page.tsx` + `apps/web/components/auth/SignUpForm.tsx`, both exist on integration) · **Layout:** Auth (no app shell) · **v3 file:** `docs/design/v3/screens/web/sign-up.html`
**Built by:** TFV2-0058 (screen) · TFV2-0052, TFV2-0053, TFV2-0056 (components) · TFV2-0012 (backend)

### Purpose
A person leaves their email to ask to join Tempo, without the screen ever saying whether the email is already known.

### Who sees it and when
- Anyone signed out who wants an account. `/sign-up` is a public route (APP-FLOW §1).
- After a good submit they go to `/approval-pending?email=` (TFV2-0058 SPEC).
- An email that is already on the list gets the same answer and the same next page (TFV2-0058 STEPS 3; v3 flow 8).
- People who already have access use "Already in? Sign in" to reach `/sign-in` (v3 actions).

### Components
- **AuthCard** (TFV2-0052): brand "Tempo", title "Ask to join", lede, form slot, foot with the language switch.
- **EmailField** (TFV2-0053): label "Email", help "We only use it to let you in. No newsletters.", inline error, `autocomplete=email`, `dir="ltr"`, `aria-invalid` on error.
- **Human check** (TFV2-0058 SPEC; v3 `HumanCheck`): label "Quick check that you're a person", with its own error in words. Not built until OPEN sign-up-1 is answered.
- **Button, primary** (TFV2-0032): "Ask to join". The one accent action.
- **Note** under the button: "You'll get one email when you're in." (TFV2-0058 SPEC).
- **Error summary** (v3 `FormErrorSummary`): shown on empty or invalid submit; takes focus.
- **Error alert** (v3 `StateError`) and **Offline banner** (TFV2-0123 StateOffline pattern; v3).
- **"Already in? Sign in"** link (v3).
- **LanguageSwitch** in the card foot (v3; TFV2-0052 foot).
- TFV2-0056 StatusPanel is a dependency, but it is used on the next screen, not here.

### States
| State | What shows | Source |
|---|---|---|
| default | Card, email field with help line, human check, "Ask to join", note "You'll get one email when you're in.", "Already in? Sign in". | TFV2-0058 SPEC; v3 |
| loading (sending) | Button reads "Sending…", disabled, `aria-busy="true"`. Can't be pressed twice. | TFV2-0058 SPEC + TESTS; v3 flow 4 |
| empty | Submit with no email: error summary focuses; the email error shows under the field. | v3 flow 2 |
| invalid | Malformed email, or the human check not done: errors show in the summary and next to each control, in words. | TFV2-0058 SPEC + TESTS; v3 flow 3 |
| error | Alert "Couldn't send your request. Nothing was lost." The typed email stays. | TFV2-0058 SPEC + TESTS |
| offline | Banner "You're offline. You can ask to join when you're back online." Button disabled with the reason in words. | TFV2-0058 SPEC; v3 flow 7 |
| success | No success state on this screen: it navigates to `/approval-pending?email=` (see `sign-in-approval-pending.md`). | TFV2-0058 SPEC |
| disabled | Only as part of loading and offline (the button). | TFV2-0058 SPEC; v3 |
| already listed | Same as success. Never says the email exists. | TFV2-0058 STEPS 3 + DO_NOT |

### Visible strings (EN / HE)

### From the ticket (TFV2-0058) — these win where the v3 file differs
| EN | HE |
|---|---|
| We only use it to let you in. No newsletters. | נשתמש בו רק כדי להכניס אותך. בלי ניוזלטרים. |
| Quick check that you're a person | בדיקה קצרה שאת/ה אדם |
| Ask to join | בקשה להצטרף |
| You'll get one email when you're in. | תקבלו מייל אחד כשתיכנסו. |
| Couldn't send your request. Nothing was lost. | לא הצלחנו לשלוח את הבקשה. שום דבר לא אבד. |

### Full string table from `docs/design/v3/screens/web/sign-up.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `title` | Ask to join | בקשה להצטרף |
| `lede` | We let people in a few at a time. Leave your email and we'll write when you're in. | אנחנו מכניסים אנשים בהדרגה. משאירים מייל ונכתוב כשנכנסת. |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | You can ask to join when you're back online. | אפשר לבקש להצטרף כשהחיבור יחזור. |
| `err.title` | Couldn't send your request. | לא הצלחנו לשלוח את הבקשה. |
| `err.body` | Nothing was lost. Try again in a moment. | שום דבר לא אבד. נסו שוב בעוד רגע. |
| `sum.title` | Please check one thing | כדאי לבדוק דבר אחד |
| `err.email` | Enter your email, like name@example.com | כתבו את המייל שלכם, למשל name@example.com |
| `email.label` | Email | מייל |
| `email.help` | We only use it to let you in. No newsletters. | נשתמש בו רק כדי להכניס אותך. בלי ניוזלטרים. |
| `check.label` | Quick check that you're a person | בדיקה קצרה שאת/ה אדם |
| `check.box` | I'm a person | אני אדם |
| `check.help` | Protected by Cloudflare. This keeps bots out. | מוגן על ידי Cloudflare. זה שומר על בוטים בחוץ. |
| `err.check` | Please finish the check above. | צריך לסיים את הבדיקה למעלה. |
| `submit` | Ask to join | בקשה להצטרף |
| `submit.note` | You'll get one email when you're in. | תקבלו מייל אחד כשתיכנסו. |
| `foot.have` | Already in? | כבר בפנים? |
| `foot.signin` | Sign in | כניסה |
| `lang.label [aria-label]` | Language | שפה |
| `sending` | Sending… | שולחים… |
| `offline.note` | You're offline. This will work when you're back. | אין חיבור. זה יעבוד כשהחיבור יחזור. |

### Design tokens used
- Ground and card: `--tp-ground` behind, card `--tp-paper`, radius `--tp-radius-xl` (20 px), shadow `--tp-shadow-card` (TFV2-0052).
- Title `--tp-text-2xl` in `--tp-font-serif`; lede and help `--tp-ink-muted` (TFV2-0052, TFV2-0053).
- Primary button `--tp-accent` with `--tp-on-accent` label, radius `--tp-radius-md` (10 px).
- Field and check outline `--tp-line-control`; error text `--tp-danger`; offline banner `--tp-caution-wash` / `--tp-caution`; focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.
- Spacing on the 4 px scale (`--tp-space-*`). Touch target `--tp-touch` (44 px).

### Interactions, keyboard and screen reader
- Enter in the field submits. Tab order: field → human check → Ask to join → Already in? Sign in → language switch.
- Empty or invalid submit moves focus to the error summary; each item links to its control (TFV2-0058 TESTS; v3 flow 2).
- The button gets `aria-busy` while sending. The field gets `aria-invalid` and its error is announced.
- Submit today runs the existing code path: `SignUpForm` wraps `SignInForm` with `flow="sign-up"` and calls `signIn("resend", …)`; a new email starts as `pending` (TFV2-0058 STEPS 1). Do not invent `access.request` or a Turnstile call (TFV2-0058 DO_NOT). See OPEN sign-up-1.
- Hebrew: `lang="he"`, `dir="rtl"`, all copy Hebrew. The email input stays `dir="ltr"`.

### Motion
- Allowed: button press (1 px down, 98% scale, `--tp-dur-fast` 120 ms) and the error summary appearing. Max 250 ms (TFV2-0058 NUMBERS; DESIGN §7).
- Reduced motion: all of it is instant.

### Layout at 390 px and 1280 px
- **390:** the card fills the width inside a `--tp-space-4` gutter; nothing scrolls sideways. The button is full width.
- **1280:** the card is centred on the ground, same width rule as sign-in (`.tp-auth-stack`, `min(100%, 440px)`).
- Playwright sets both widths and checks EN and HE (TFV2-0058 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0058 | Sign-up screen | MVP | OPEN: sign-up flow |
| TFV2-0052 | AuthCard | MVP | |
| TFV2-0053 | EmailField | MVP | |
| TFV2-0056 | StatusPanel | MVP | used by the next screen |
| TFV2-0012 | Approval-gated sign-up (backend) | MVP | OPEN: sign-up policy |

### OPEN
- OPEN sign-up-1: Does sign-up keep today's flow (same magic link as sign-in, new email auto-`pending`), or get an explicit "Ask to join" form with a Turnstile check and a new `access.request` mutation? The human check, its error and the "Sending…" step depend on this. (TFV2-0058 OPEN; v3 actions `access.request`)
- OPEN sign-up-2: What is the sign-up cap (30, or unlimited with each person approved by Amit), what is the approval order, and where does Amit approve (admin screen, Convex dashboard, or email link)? (TFV2-0012 OPEN; TFV2-0058 OPEN)
- OPEN sign-up-3: What does the screen say when the cap is reached? APP-FLOW §2 lists this copy as UNKNOWN. (APP-FLOW §2, §9)
- OPEN sign-up-4: Keep the existing `/sign-up` route, or move to the v3 route group `(auth)/sign-up`? The ticket uses `/sign-up`. (TFV2-0058 SCOPE vs v3 header)
- OPEN sign-up-5: The title "Ask to join", the lede "We let people in a few at a time…", the offline banner text, the error summary heading "Please check one thing", the check sub-line "Protected by Cloudflare…" and "Already in? Sign in" come only from the v3 file, not the ticket. Confirm they stay. (v3 vs TFV2-0058 SPEC)
- OPEN sign-up-6: The v3 error line adds "Try again in a moment."; the ticket stops at "Nothing was lost." The design follows the ticket. Confirm. (TFV2-0058 SPEC vs v3)
