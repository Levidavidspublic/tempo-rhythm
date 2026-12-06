# Link sent — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | auth | app | small-still | no | no | `web: link-sent` | TFV2-0059 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Auth layout: one paper card (radius 20, soft card shadow) centred on the washi ground. The ground keeps its paper-fibre grain only; no watercolour (RULES H5).
- Card top: the logo (30 px T-metronome) next to the brand text, then the title in Newsreader 500 (page-title texture allowed), then the lede in muted ink.
- Above the title sits a 64 px metronome in `steady`, still, no swing (`small-still`). On link-sent and approval-pending it is `resting` with its tea.
- One main button (indigo in A, vermilion in B). Everything else is an outline pill or a text link.
- Motion: the card fades in and rises 8 px in 240 ms on load. No scenes, no wave.

**Screen-specific:**

- The mascot is `resting`. The email is shown back LTR in IBM Plex Mono.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/sign-in-link-sent.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/link-sent` (`apps/web/app/link-sent/page.tsx`, not on integration yet; a bare route, not under `(auth)`) · **Layout:** Auth (no app shell) · **v3 file:** `docs/design/v3/screens/web/link-sent.html`
**Built by:** TFV2-0059 (screen) · TFV2-0056 (component) · TFV2-0057 (sign-in screen it comes from)

### Purpose
Tell the person the sign-in link is on its way, show the address it went to, and let them resend it or go back.

### Who sees it and when
- Anyone who pressed "Send magic link" on `/sign-in`. They arrive at `/link-sent?email=&next=` (TFV2-0057 SPEC).
- They stay here until they open the email, resend, or go back to `/sign-in` (TFV2-0059 STEPS 3).
- The screen never says whether the email has access (TFV2-0059 DO_NOT).

### Components
- **AuthCard** (TFV2-0052, via the Auth layout): brand "Tempo" and the foot with the language switch.
- **StatusPanel**, tone `info` (TFV2-0056): icon + title "Check your email", body with the email, meta line, actions. No illustration.
- **Email** shown back LTR in `tp-num` so a typo is easy to spot (TFV2-0059 SPEC).
- **Resend link** button (TFV2-0059 SPEC): calls `signIn("resend", { email, redirectTo })`.
- **Back to sign in** link (TFV2-0059 SPEC): goes to `/sign-in`.
- **Resend wait line** "You can resend in 0:30" (v3 only; see OPEN link-sent-2).
- **Error alert** (v3 `StateError`) and **Offline banner** (v3 `StateOffline`; TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | "Check your email", "We sent a sign-in link to {email}. It works for 30 minutes.", meta "Didn't get it? Check spam, or resend.", Resend link, Back to sign in. | TFV2-0059 SPEC + TESTS |
| loading (resending) | Resend shows it is working and can't be pressed twice. | v3 `?state=resending` |
| empty | No `?email=` in the address: not decided. | OPEN link-sent-3 |
| error | Resend failed: "Couldn't send it again. Your first link still works." | v3 flow 6 |
| offline | Banner "You're offline. The link in your email still works once you're back online." Resend disabled with the reason. | v3 flow 6 |
| success (resent) | "Sent again. Use the newest email." The wait starts again. | v3 flow 5, `?state=resent` |
| disabled | Resend during the 30-second wait (shown as words and a number) and when offline. | v3 flow 4, 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0059) — these win where the v3 file differs
| EN | HE |
|---|---|
| Check your email | בדקו את המייל |
| We sent a sign-in link to {email}. It works for 30 minutes. | שלחנו קישור כניסה אל {email}. הוא עובד 30 דקות. |
| Didn't get it? Check spam, or resend. | לא קיבלתם? בדקו ספאם, או שלחו שוב. |
| Resend link | שליחה חוזרת |
| Back to sign in | חזרה לכניסה |

### Full string table from `docs/design/v3/screens/web/link-sent.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | The link in your email still works once you're back online. | הקישור במייל עדיין יעבוד כשהחיבור יחזור. |
| `title` | Check your email | בדקו את המייל |
| `body` | We sent a sign-in link to | שלחנו קישור כניסה אל |
| `valid.a` | The link works for | הקישור עובד במשך |
| `valid.b` | minutes. If you can't find it, check spam. | דקות. אם הוא לא מופיע, בדקו בספאם. |
| `approved` | Still waiting to be let in? A link only arrives once your request is approved. | עדיין מחכים שיכניסו אותך? קישור מגיע רק אחרי שהבקשה שלך אושרה. |
| `resent` | Sent again. Use the newest email. | נשלח שוב. השתמשו במייל החדש ביותר. |
| `err.title` | Couldn't send it again. | לא הצלחנו לשלוח שוב. |
| `err.body` | Your first link still works. | הקישור הראשון עדיין עובד. |
| `resend` | Resend link | שליחה חוזרת |
| `different` | Use a different email | להשתמש במייל אחר |
| `wait` | You can resend in | אפשר לשלוח שוב בעוד |
| `lang.label [aria-label]` | Language | שפה |
| `sending` | Sending… | שולחים… |
| `ready` | You can resend now. | אפשר לשלוח שוב עכשיו. |
| `offline.wait` | You're offline. Resend works when you're back. | אין חיבור. שליחה חוזרת תעבוד כשהחיבור יחזור. |

### Design tokens used
- Card `--tp-paper` on `--tp-ground`, radius `--tp-radius-xl`, shadow `--tp-shadow-card` (TFV2-0052).
- StatusPanel tone info: icon and accent line `--tp-info` on `--tp-info-wash`; title `--tp-text-xl`; body `--tp-ink-muted` (TFV2-0056).
- Email in `--tp-font-mono` (`tp-num`), LTR.
- Resend is a secondary button (`--tp-line-control` outline); Back is a link. Error `--tp-danger`; offline banner `--tp-caution-wash`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch target `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Resend → `signIn("resend", { email, redirectTo })` (TFV2-0059 MUTATES + TESTS). The v3 name `auth.sendMagicLink` is not used.
- Back → `/sign-in` (TFV2-0059 TESTS).
- Tab order: Resend link → Back to sign in → language switch.
- The status title is the page heading. The resent message and the error are announced (`role="status"` / alert).
- The wait countdown is text, not only a disabled button (v3 flow 4).
- Hebrew: `lang="he"`, `dir="rtl"`, all copy Hebrew. The email stays LTR (TFV2-0059 TESTS).

### Motion
- Button press only (`--tp-dur-fast` 120 ms, 1 px down, 98% scale). The resent line may fade in at `--tp-dur-base`. Max 250 ms (DESIGN §7).
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** card fills the width inside a `--tp-space-4` gutter. Actions stack, full width. No sideways scroll.
- **1280:** card centred on the ground, `.tp-auth-stack` width `min(100%, 440px)`.
- Playwright checks both widths in EN and HE (TFV2-0059 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0059 | Link-sent screen | MVP | |
| TFV2-0056 | StatusPanel | MVP | |
| TFV2-0057 | Sign-in screen (entry point) | MVP | OPEN on route group |

### OPEN
- OPEN link-sent-1: The ticket uses the bare route `/link-sent`; the v3 file uses `(auth)/sign-in/sent`. The ticket wins. Confirm nothing links to the v3 route. (TFV2-0059 STEPS 2 vs v3 header)
- OPEN link-sent-2: The v3 file has a 30-second wait before Resend, with a "You can resend in 0:30" countdown, and says the old link stops working. The ticket does not mention a wait. Is the wait in scope, and does the backend actually expire the old link? (v3 actions + flow 4 vs TFV2-0059 SPEC)
- OPEN link-sent-3: What shows if the page opens with no `?email=`? Neither source says. (gap)
- OPEN link-sent-4: The resending, resent, error and offline copy exist only in the v3 file. Confirm the design uses them. (v3 vs TFV2-0059 SPEC)
- OPEN link-sent-5: v3 adds "Still waiting to be let in? A link only arrives once your request is approved." The ticket meta line is different and has no such line. Keep it or drop it? It must not reveal whether the email has access. (v3 flow 3 vs TFV2-0059 SPEC + DO_NOT)
- OPEN link-sent-6: The v3 secondary action reads "Use a different email"; the ticket reads "Back to sign in". The design follows the ticket. Confirm. (TFV2-0059 SPEC vs v3)
