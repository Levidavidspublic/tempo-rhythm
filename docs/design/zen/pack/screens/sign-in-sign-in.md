# Sign in — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | auth | app | small-still | no | no | `web: sign-in` | TFV2-0057 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Auth layout: one paper card (radius 20, soft card shadow) centred on the washi ground. The ground keeps its paper-fibre grain only; no watercolour (RULES H5).
- Card top: the logo (30 px T-metronome) next to the brand text, then the title in Newsreader 500 (page-title texture allowed), then the lede in muted ink.
- Above the title sits a 64 px metronome in `steady`, still, no swing (`small-still`). On link-sent and approval-pending it is `resting` with its tea.
- One main button (indigo in A, vermilion in B). Everything else is an outline pill or a text link.
- Motion: the card fades in and rises 8 px in 240 ms on load. No scenes, no wave.

**Screen-specific:**

- Who signs in here: approved beta testers and paying users, by magic link only (RULES R10). This is the target of the landing's "Beta tester? Sign in".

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/sign-in-sign-in.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/sign-in` (`apps/web/app/sign-in/page.tsx`, exists on integration) · **Layout:** Auth (no app shell) · **v3 file:** `docs/design/v3/screens/web/sign-in.html`
**Built by:** TFV2-0057 (screen) · TFV2-0052, TFV2-0053, TFV2-0054, TFV2-0055 (components) · TFV2-0012, TFV2-0013 (backend)

### Purpose
A person enters their email and gets a magic link to sign in, with no password.

### Who sees it and when
- Anyone who is signed out and opens a signed-in route. The proxy sends them here with `?next=<route>` (APP-FLOW §2).
- Anyone who signs out (TFV2-0013).
- After sign-in they go to `next`, or to `/today` (TFV2-0057 step 3).

### Components
- **AuthCard** (TFV2-0052): the bare card. Brand "Tempo", title, lede, form slot, foot with the language switch.
- **EmailField** (TFV2-0053): label, help line, inline error, `autocomplete=email`, `dir="ltr"`, `aria-invalid` on error.
- **Button, primary** (TFV2-0032): "Send magic link". The one accent action on the screen.
- **Error summary** (TFV2-0057 SPEC): shown on empty or invalid submit; takes focus.
- **Offline banner** (TFV2-0123 StateOffline pattern; TFV2-0057 SPEC).
- **DividerText** (TFV2-0055) + **GuestButton** (TFV2-0054): preview only, never on live. GuestButton is secondary, never accent.

### States
| State | What shows | Source |
|---|---|---|
| default | Card, one email field, "Send magic link", note "The link works for 30 minutes." | TFV2-0057 SPEC |
| loading | Button reads "Sending…", disabled, `aria-busy="true"`. Can't be pressed twice. | TFV2-0057 SPEC; v3 flow 3 |
| empty | Submit with no email: error summary focuses and the email error shows under the field. | TFV2-0057 SPEC + TESTS |
| invalid | Malformed email: inline error under the field. | TFV2-0057 SPEC |
| error | Alert "Couldn't send the link. Nothing was lost." The email stays in the field. | TFV2-0057 SPEC + TESTS |
| offline | Banner, and the button is disabled with the reason in words. | TFV2-0057 SPEC |
| success | No success state on this screen: it navigates to `/link-sent?email=&next=` (see `sign-in-link-sent.md`). | TFV2-0057 SPEC |
| disabled | Only as part of loading and offline (the button). | TFV2-0057 SPEC |
| preview-only | "or" divider + "Continue as guest". Hidden on live. | TFV2-0054, TFV2-0055 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0057) — these win where the v3 file differs
| EN | HE |
|---|---|
| Send magic link | שליחת קישור כניסה |
| The link works for 30 minutes. | הקישור עובד במשך 30 דקות. |
| Sending… | שולחים… |
| Couldn't send the link. Nothing was lost. | לא הצלחנו לשלוח את הקישור. שום דבר לא אבד. |

### Full string table from `docs/design/v3/screens/web/sign-in.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `title` | Sign in | כניסה |
| `lede` | No password. We'll email you a link that signs you in. | בלי סיסמה. נשלח לך במייל קישור שמכניס אותך. |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | We can send your link when you're back online. | נוכל לשלוח את הקישור כשהחיבור יחזור. |
| `err.title` | Couldn't send the link. | לא הצלחנו לשלוח את הקישור. |
| `err.body` | Nothing was lost. Try again in a moment. | שום דבר לא אבד. נסו שוב בעוד רגע. |
| `sum.title` | Please check one thing | כדאי לבדוק דבר אחד |
| `err.email` | Enter your email, like name@example.com | כתבו את המייל שלכם, למשל name@example.com |
| `email.label` | Email | מייל |
| `email.help` | Use the email you asked to join with. | המייל שאיתו ביקשת להצטרף. |
| `submit` | Send magic link | שליחת קישור כניסה |
| `note` | The link works for 30 minutes. | הקישור עובד במשך 30 דקות. |
| `or` | or | או |
| `guest` | Continue as guest | המשך כאורח/ת |
| `guest.help` | Try it without an account. Guest notes stay on this preview. | לנסות בלי חשבון. פתקי אורח נשארים בגרסת התצוגה הזו. |
| `foot.new` | New here? | חדשים כאן? |
| `foot.join` | Ask to join | בקשה להצטרף |
| `lang.label [aria-label]` | Language | שפה |
| `sending` | Sending… | שולחים… |
| `offline.note` | You're offline. This will work when you're back. | אין חיבור. זה יעבוד כשהחיבור יחזור. |

### Design tokens used
- Ground and card: `--tp-ground` behind, card `--tp-paper`, radius `--tp-radius-xl` (20 px), shadow `--tp-shadow-card` (TFV2-0052).
- Title `--tp-text-2xl` in `--tp-font-serif`; lede `--tp-ink-muted` (TFV2-0052).
- Primary button `--tp-accent` with `--tp-on-accent` label, radius `--tp-radius-md` (10 px). Guest button is secondary: `--tp-line-control` outline, never accent (TFV2-0054).
- Field outline `--tp-line-control`; error text `--tp-danger`; focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.
- Spacing on the 4 px scale (`--tp-space-*`). Touch target `--tp-touch` (44 px).

### Interactions, keyboard and screen reader
- Enter in the field submits. Tab order: field → Send magic link → (preview) Continue as guest → language switch.
- Empty or invalid submit moves focus to the error summary; each summary item links to the field (TFV2-0057 TESTS).
- The button gets `aria-busy` while sending. The field gets `aria-invalid` and its error is announced.
- Submit calls `signIn("resend", { email, redirectTo: next })` through `useAuthActions()`. No password or passkey field may appear (TFV2-0057 TESTS; TFV2-0013).
- Hebrew: `lang="he"`, `dir="rtl"`, all copy Hebrew. The email input stays `dir="ltr"`.

### Motion
- Allowed: button press (1 px down, 98% scale, `--tp-dur-fast` 120 ms) and the error summary appearing. Max 250 ms (TFV2-0057 NUMBERS; DESIGN §7).
- Reduced motion: all of it is instant.

### Layout at 390 px and 1280 px
- **390:** the card fills the width inside a `--tp-space-4` gutter; nothing scrolls sideways. The button is full width.
- **1280:** the card is centred on the ground. Width: `.tp-auth-stack` in the code is `min(100%, 440px)` (`--tp-space-20` × 5 + `--tp-space-10`).
- Playwright checks both widths in EN and HE (TFV2-0057 STEPS 5).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0057 | Sign-in screen | MVP | OPEN on route group |
| TFV2-0052 | AuthCard | MVP | |
| TFV2-0053 | EmailField | MVP | |
| TFV2-0054 | GuestButton | MVP | OPEN: what it calls |
| TFV2-0055 | DividerText | MVP | |
| TFV2-0012 | Approval-gated sign-up (backend) | MVP | OPEN: sign-up policy |
| TFV2-0013 | Magic-link sign-in / sign-out parity (backend) | MVP | |

### OPEN
- OPEN sign-in-1: Should the screen stay at the existing `/sign-in` route, or move to the v3 route group `(auth)/sign-in`? (TFV2-0057 OPEN)
- OPEN sign-in-2: What should "Continue as guest" actually do on preview: a new guest sign-in, or the existing E2E bypass flag? (TFV2-0054 OPEN)
- OPEN sign-in-3: The v3 file names the action `auth.sendMagicLink`, but the ticket says that mutation does not exist and the screen calls `signIn("resend", …)`. The design should follow the ticket; confirm nothing else depends on the v3 name. (TFV2-0057 STEPS 4 vs v3 header)
