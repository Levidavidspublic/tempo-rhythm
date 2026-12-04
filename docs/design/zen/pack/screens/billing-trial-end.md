# Trial ending — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (bare)/billing/trial-end` | TFV2-0285 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plans: a $1 trial, then the paid plans. Price figures are OPEN: the repo says $10 / $20 / $40, Amit's 25 Oct decision says $20 and $50, and newest wins until he says otherwise.
- The $1 trial is also the paid way past the beta queue: it gives instant access with no approval (Amit, 8 Nov).
- Payments use Paddle and Whop hosted checkout (29 Oct decision). Tempo never shows card fields itself.

**Screen-specific:**

- Calm, never urgent. No countdown in red; the mascot is `steady`. Prices are OPEN (see area note).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/billing-trial-end.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/billing/trial-end` (`apps/web/app/(bare)/billing/trial-end/page.tsx`, exists on integration) · **Layout:** Bare + AuthCard (no app shell) · **v3 file:** `docs/design/v3/screens/web/trial-end.html`
**Built by:** TFV2-0285 (screen) · TFV2-0284 (dependency screen) · no backend ticket in Depends · shared components named in the SPEC: AuthCard (TFV2-0052), Notice (TFV2-0092), StatusPanel (TFV2-0056)

### Purpose
A person on the trial learns plainly what happens when it ends, and picks one of three calm choices.

### Who sees it and when
- People on the trial, one day before it ends; also reached from the 1-day notice (v3 flow 1).
- APP-FLOW route table lists `/billing/trial-end`.
- PRD F-110: notices 3 days, 1 day and 1 hour before conversion.

### Components
- **AuthCard** (TFV2-0052): brand "Tempo", title "Your trial ends tomorrow", lede.
- **Facts list** (v3): Trial ends (date and time) · If you do nothing (Basic starts) · Basic costs (price a month) · Cancel (any time, in one step).
- **Button, primary** (TFV2-0032): "Continue with Basic". The one accent action.
- **Button, secondary**: "See every plan" → Plan and billing.
- **Button, danger-ghost**: "Cancel before I'm charged".
- **Notice, caution** (TFV2-0092): inline confirm "Cancel your trial?" + what stays + "Yes, cancel my trial" + "Go back".
- Foot line: "Questions first? Ask Amit…" with link "Ask the founder".
- **StatusPanel** (TFV2-0056), tone done: "You're all set" or "Your trial is cancelled", + "Back to Today".
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Card with facts and three choices. | TFV2-0285 SPEC; v3 |
| loading | Skeleton; label "Loading your trial details". | TFV2-0285 SPEC; v3 |
| empty | n/a: the person is on a trial. v3 shows the skeleton for `?state=empty`. | v3 header |
| error | "Couldn't load your trial details." + "Nothing has been charged. Try again, or see every plan." + Retry + "See every plan". | TFV2-0285 SPEC; v3 |
| offline | Banner "You're offline right now." + "Your choice is sent as soon as you're back. Nothing is charged while you're offline." | TFV2-0285 SPEC; v3 |
| success (continued) | StatusPanel "You're all set" + when Basic starts and its price + one more reminder an hour before. | TFV2-0285 SPEC; v3 |
| success (cancelled) | StatusPanel "Your trial is cancelled" + no further charge + use until the end date. | TFV2-0285 SPEC; v3 |
| disabled | Not named by the ticket. | — |
| confirm cancel | Inline notice under the choices. Asks once. No guilt copy. | TFV2-0285 TESTS + DO_NOT; v3 flow 4 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0285) — these win where the v3 file differs
| EN | HE |
|---|---|
| Your trial ends tomorrow | הניסיון שלך מסתיים מחר |
| Continue with Basic | להמשיך עם Basic |
| See every plan | לראות את כל המסלולים |
| Cancel before I'm charged | לבטל לפני שיש חיוב |
| Cancel your trial? | לבטל את הניסיון? |
| Yes, cancel my trial | כן, לבטל את הניסיון |

### Full string table from `docs/design/v3/screens/web/trial-end.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `off.title` | You're offline right now. | אין חיבור כרגע. |
| `off.body` | Your choice is sent as soon as you're back. Nothing is charged while you're offline. | הבחירה שלך תישלח ברגע שתחזרי. שום דבר לא מחויב בזמן שאין חיבור. |
| `te.title` | Your trial ends tomorrow | הניסיון שלך מסתיים מחר |
| `te.lede` | You've had three weeks of Tempo for $1. Here's exactly what happens next, so you can decide calmly. | היו לך שלושה שבועות של Tempo ב־1$. הנה בדיוק מה קורה עכשיו, כדי שתוכלי להחליט בנחת. |
| `k.ends` | Trial ends | הניסיון מסתיים |
| `v.ends` | Tue 13 Oct 2026, 09:00 | יום ג׳ 13.10.2026, 09:00 |
| `k.then` | If you do nothing | אם לא תעשי כלום |
| `v.then` | Basic starts | מסלול Basic מתחיל |
| `k.price` | Basic costs | Basic עולה |
| `v.month` | a month | לחודש |
| `k.cancel` | Cancel | ביטול |
| `v.cancel` | Any time, in one step | בכל רגע, בצעד אחד |
| `b.continue` | Continue with Basic | להמשיך עם Basic |
| `b.plans` | See every plan | לראות את כל המסלולים |
| `b.cancel` | Cancel before I'm charged | לבטל לפני שיש חיוב |
| `tc.title` | Cancel your trial? | לבטל את הניסיון? |
| `tc.body` | You won't be charged again. You can use Tempo until the trial ends, and your pages stay saved. | לא יהיו עוד חיובים. אפשר להשתמש ב־Tempo עד סוף הניסיון, והדפים שלך נשמרים. |
| `tc.yes` | Yes, cancel my trial | כן, לבטל את הניסיון |
| `tc.no` | Go back | לחזור |
| `te.foot` | Questions first? Ask Amit, the founder. A person reads every message. | יש שאלות קודם? אפשר לשאול את עמית, המייסד. אדם קורא כל הודעה. |
| `te.ask` | Ask the founder | לשאול את המייסד |
| `d.today` | Back to Today | חזרה להיום |
| `loading` | Loading your trial details | טוען את פרטי הניסיון שלך |
| `error.title` | Couldn't load your trial details. | לא הצלחנו לטעון את פרטי הניסיון. |
| `error.body` | Nothing has been charged. Try again, or see every plan. | שום דבר לא חויב. נסי שוב, או ראי את כל המסלולים. |
| `st.retry` | Retry | לנסות שוב |
| `done.cont.t` | You're all set | הכול מסודר |
| `done.cont.b` | Basic starts on Tue 13 Oct 2026 at 09:00, at $10 a month. You'll get one more reminder an hour before. | Basic מתחיל ביום ג׳ 13.10.2026 בשעה 09:00, ב־10$ לחודש. תקבלי עוד תזכורת אחת שעה לפני. |
| `done.can.t` | Your trial is cancelled | הניסיון שלך בוטל |
| `done.can.b` | You won't be charged again. You can keep using Tempo until Tue 13 Oct 2026, 09:00, and your pages stay saved. | לא יהיו עוד חיובים. אפשר להמשיך להשתמש ב־Tempo עד יום ג׳ 13.10.2026, 09:00, והדפים שלך נשמרים. |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; card `--tp-paper`, radius `--tp-radius-xl`, shadow `--tp-shadow-card`, padding `--tp-space-8` (`--tp-space-6` / `--tp-space-5` on phone) (TFV2-0052; v3 tempo.css).
- Title `--tp-font-serif` `--tp-text-2xl`; lede `--tp-ink-muted`.
- Dates and price in `.tp-num` LTR (TFV2-0285 SPEC).
- Primary `--tp-accent` / `--tp-on-accent`. Cancel button danger-ghost (`--tp-danger` text). "Yes, cancel" `--tp-danger-wash` / `--tp-danger`, never accent.
- Confirm notice `--tp-caution-wash` / `--tp-caution`. StatusPanel `--tp-done-wash` / `--tp-done`, title `--tp-text-xl`.

### Interactions, keyboard and screen reader
- Load: `billing.getMine` → trial end, converts to, price after (v3 header).
- Continue: `billing.acknowledgeConversion({})`. Nothing is charged now; Basic starts at the trial end (v3 header; TFV2-0285 DO_NOT).
- See every plan: link to Plan and billing.
- Cancel: opens the inline confirm → `billing.cancel({})`. Cancel is idempotent (TFV2-0263, not in Depends).
- The confirm is `role="group"` (v3). When it opens, focus moves into it. "Go back" closes it and returns focus to "Cancel before I'm charged".
- After either choice, focus moves to the StatusPanel title.
- Hebrew: RTL. Dates and prices stay LTR.

### Motion
- Button press 120 ms. Inline confirm and StatusPanel appear with opacity (180 ms). Max 250 ms.
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** card fills the width inside a `--tp-space-4` gutter. All three buttons full width, stacked.
- **1280:** card centred on the ground, width `min(100%, 440px)` (v3 `.tp-auth-card`).
- Playwright checks both widths in EN and HE (TFV2-0285 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0285 | Trial end screen | MVP | OPEN: price after trial |
| TFV2-0284 | Billing screen (dependency) | MVP | OPEN: price values |

### OPEN
- OPEN trial-end-1: What is the price after the trial? The ticket says UNKNOWN; v3 and PRD F-110 show Basic at $10 a month. (TFV2-0285 OPEN; conflict 2)
- OPEN trial-end-2: The ticket route is `(bare)/billing/trial-end`; v3 says `(tempo)/billing/trial-end` with layout Bare. The design follows the ticket. Confirm. (TFV2-0285 SCOPE vs v3 header)
- OPEN trial-end-3: How does a person get here: only from the 1-day notice link, or is it shown on its own (for example on next open)? (v3 flow 1)
- OPEN trial-end-4: The title says "tomorrow". What if someone opens the page on the last day or after the 1-hour notice? (TFV2-0285 SPEC)
- OPEN trial-end-5: No ticket in Depends builds `billing.acknowledgeConversion` or `billing.cancel` (they are in TFV2-0263). Confirm the source. (TFV2-0285 STEPS 3)
- OPEN trial-end-6: What shows if someone who is not on a trial opens this page (backend "No active plan")? (TFV2-0263 errors)
