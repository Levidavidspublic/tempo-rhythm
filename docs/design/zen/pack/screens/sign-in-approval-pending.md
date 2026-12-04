# Approval pending — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | auth | app | small-still | no | no | `web: approval-pending` | TFV2-0060 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Auth layout: one paper card (radius 20, soft card shadow) centred on the washi ground. The ground keeps its paper-fibre grain only; no watercolour (RULES H5).
- Card top: the logo (30 px T-metronome) next to the brand text, then the title in Newsreader 500 (page-title texture allowed), then the lede in muted ink.
- Above the title sits a 64 px metronome in `steady`, still, no swing (`small-still`). On link-sent and approval-pending it is `resting` with its tea.
- One main button (indigo in A, vermilion in B). Everything else is an outline pill or a text link.
- Motion: the card fades in and rises 8 px in 240 ms on load. No scenes, no wave.

**Screen-specific:**

- **Change (Amit, 8 Nov):** below the status panel, add a quiet "Skip the wait" block with an outline button "Start the $1 trial" and the line "Your free beta spot stays saved."
- New strings (EXTRAPOLATED):

| EN | HE |
|---|---|
| Skip the wait | רוצים לדלג על ההמתנה? |
| Start the $1 trial | התחילו ניסיון ב-$1 |
| Your free beta spot stays saved. | המקום שלכם בבטא החינמית נשמר. |

- The mascot is `resting` with its tea: waiting is calm, not a failure.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/sign-in-approval-pending.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/approval-pending` (`apps/web/app/approval-pending/page.tsx`, not on integration yet; a bare route, not under `(auth)`) · **Layout:** Auth (no app shell) · **v3 file:** `docs/design/v3/screens/web/approval-pending.html`
**Built by:** TFV2-0060 (screen) · TFV2-0056 (component) · TFV2-0058 (sign-up screen it comes from)

### Purpose
Tell the person they are on the list and that one email will come when they are let in.

### Who sees it and when
- Anyone who pressed "Ask to join" on `/sign-up`. They arrive at `/approval-pending?email=` (TFV2-0058 SPEC).
- The same page shows whether or not the email was already on the list (TFV2-0060 GOAL + DO_NOT).
- No email is sent to them until Amit approves (TFV2-0060 STEPS 4).

### Components
- **AuthCard** (TFV2-0052, via the Auth layout): brand "Tempo" and the foot with the language switch.
- **StatusPanel**, tone `done` (TFV2-0056; TFV2-0060 SPEC): icon + title "You're on the list", body with the email, meta "No email has been sent yet.", one action.
- **Email** shown back LTR in `tp-num`.
- **Back to sign in** link (TFV2-0060 SPEC): goes to `/sign-in`.
- v3 only (see OPEN approval-pending-2): "Wrong email? Ask again" link to `/sign-up`; a three-step "What happens next" list (`HowItWorks`); "While you wait: Read about Tempo" link to `/about`.
- **Offline banner** (v3 `StateOffline`; TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | "You're on the list", "We let people in a few at a time. We'll email {email} when you're in.", meta "No email has been sent yet.", Back to sign in. | TFV2-0060 SPEC + TESTS |
| loading | n/a. Nothing is fetched; the email comes from the address. If `approval.myStatus` is read, a loading state is OPEN. | v3 header; TFV2-0060 MUTATES |
| empty | No `?email=` in the address: not decided. | OPEN approval-pending-3 |
| error | n/a while nothing is fetched. | v3 header |
| offline | Banner "You're offline. Your request is already saved." The page stays readable. | v3 |
| success | n/a. This page is itself the success screen of sign-up. | TFV2-0058 SPEC |
| disabled | n/a. The only control is a link. | TFV2-0060 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0060) — these win where the v3 file differs
| EN | HE |
|---|---|
| You're on the list | אתה ברשימה |
| We let people in a few at a time. We'll email {email} when you're in. | אנחנו מכניסים אנשים בהדרגה. נשלח מייל אל {email} כשתיכנס. |
| No email has been sent yet. | עדיין לא נשלח מייל. |
| Back to sign in | חזרה לכניסה |

### Full string table from `docs/design/v3/screens/web/approval-pending.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | Your request is already saved. | הבקשה שלך כבר נשמרה. |
| `title` | You're on the list. | את/ה ברשימה. |
| `body` | We'll email you when you're in. Thank you for your patience. | נשלח לך מייל כשתיכנסו. תודה על הסבלנות. |
| `again` | Wrong email? Ask again | מייל שגוי? לבקש שוב |
| `next.title` | What happens next | מה קורה עכשיו |
| `n1.t` | We read every request | אנחנו קוראים כל בקשה |
| `n1.b` | A person looks at each one. We let people in a few at a time. | אדם מסתכל על כל אחת. אנחנו מכניסים אנשים בהדרגה. |
| `n2.t` | You get one email | מקבלים מייל אחד |
| `n2.b` | It comes from noreply@tempoflow.dev. Nothing else, no newsletters. | הוא מגיע מ-noreply@tempoflow.dev. שום דבר אחר, בלי ניוזלטרים. |
| `n3.t` | The link signs you in | הקישור מכניס אותך |
| `n3.b` | No password. Then a short setup, at your own pace. | בלי סיסמה. אחר כך הגדרה קצרה, בקצב שלך. |
| `foot.wait` | While you wait: | בינתיים: |
| `foot.about` | Read about Tempo | לקרוא על Tempo |
| `lang.label [aria-label]` | Language | שפה |

### Design tokens used
- Card `--tp-paper` on `--tp-ground`, radius `--tp-radius-xl`, shadow `--tp-shadow-card` (TFV2-0052).
- StatusPanel tone done: icon `--tp-done` on `--tp-done-wash`; title `--tp-text-xl`; body `--tp-ink-muted` (TFV2-0056).
- Email in `--tp-font-mono` (`tp-num`), LTR.
- Link colour `--tp-accent`; focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Offline banner `--tp-caution-wash`.
- Spacing `--tp-space-*`. Touch target `--tp-touch`.

### Interactions, keyboard and screen reader
- Back to sign in → `/sign-in` (TFV2-0060 TESTS).
- The screen only displays. It must not send a sign-in link (TFV2-0060 TESTS + DO_NOT). It may read `approval.myStatus`, display-only (TFV2-0060 MUTATES).
- The status title is the page heading. Tab order: Back to sign in → language switch.
- Hebrew: `lang="he"`, `dir="rtl"`, all copy Hebrew. The email stays LTR.

### Motion
- No motion beyond link hover (`--tp-dur-fast` colour fade). Max 250 ms (DESIGN §7).
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** card fills the width inside a `--tp-space-4` gutter. No sideways scroll.
- **1280:** card centred on the ground, `.tp-auth-stack` width `min(100%, 440px)`.
- Playwright checks both widths in EN and HE (TFV2-0060 STEPS 5).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0060 | Approval-pending screen | MVP | |
| TFV2-0056 | StatusPanel | MVP | |
| TFV2-0058 | Sign-up screen (entry point) | MVP | OPEN: sign-up flow |

### OPEN
- OPEN approval-pending-1: The ticket uses the bare route `/approval-pending`; the v3 file uses `(auth)/sign-up/pending`. The ticket wins. Confirm. (TFV2-0060 STEPS 2 vs v3 header)
- OPEN approval-pending-2: The v3 file adds "Wrong email? Ask again", a three-step "What happens next" list (it names `noreply@tempoflow.dev`), and "Read about Tempo". The ticket has only "Back to sign in". Keep any of the v3 extras? (v3 vs TFV2-0060 SPEC)
- OPEN approval-pending-3: What shows if the page opens with no `?email=`? Neither source says. (gap)
- OPEN approval-pending-4: Does the screen read `approval.myStatus` at all? If yes, it needs loading and error states, and what does it show for `approved` or `revoked`? (TFV2-0060 MUTATES + STEPS 1)
- OPEN approval-pending-5: The ticket body ("We let people in a few at a time. We'll email {email} when you're in.") differs from the v3 body ("We'll email you when you're in. Thank you for your patience.") and from TFV2-0012 ("You're on the list. We'll write when you're in."). The design follows TFV2-0060. Confirm. (TFV2-0060 SPEC vs v3 vs TFV2-0012)
- OPEN approval-pending-6: The offline banner text exists only in the v3 file. Confirm it. (v3)
- OPEN approval-pending-7: Today sign-up calls the same `signIn("resend", …)` as sign-in. TFV2-0012 says a pending email gets no magic link. Confirm no email goes out for a new pending address, so the meta line "No email has been sent yet." is true. (TFV2-0058 STEPS 1 + OPEN; TFV2-0012 GOAL)
