# Offline — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | system | app | none | no | no | `web: sw.ts` | TFV2-0313 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Empty states: a small metronome (`resting` or `steady`) over a soft wash replaces the old parchment line art (EXTRAPOLATED). The copy is kind and offers one next step.
- Offline: a quiet banner in plain words; content stays usable.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/system-offline.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/offline` (`apps/web/app/offline/page.tsx`, not on integration) + service worker `apps/web/app/sw.ts` (not on integration) · **Layout:** not stated (route sits outside the route groups) · **v3 file:** none
**Built by:** TFV2-0313 (service worker + offline page) · TFV2-0312 (PWA manifest + icons) · shared component: StateOffline (TFV2-0123)

### Purpose
When the device has no connection, Tempo still opens and says plainly that it is offline, instead of showing a dead page.

### Who sees it and when
- Anyone using the web app (PWA, PRD F-120) whose device goes offline (TFV2-0313 GOAL).
- Going offline: the cached shell still loads with the offline banner. Coming back online: the banner clears (TFV2-0313 TESTS).
- When the `/offline` route itself shows, instead of the cached page with a banner, is not stated. See OPEN.

### Components
- **Service worker** (TFV2-0313): precaches the static shell only. Never Convex data, user content or keys (TFV2-0313 SPEC + DO_NOT).
- **StateOffline** (TFV2-0123): the caution banner "You're offline. Changes save when you're back." `role="status"`. Content underneath stays on screen and usable.
- **Offline page** (TFV2-0313 STEPS 3): "renders the offline state". Its other content is not stated.
- **Manifest + icons** (TFV2-0312): name, icons and theme colour, so the app installs.

### States
| State | What shows | Source |
|---|---|---|
| default | n/a: this route exists only for the offline case. | TFV2-0313 STEPS 3 |
| loading | n/a: the page is precached and needs no data. | TFV2-0313 SPEC |
| empty | n/a. | — |
| error | n/a: the page is the fallback for a failed connection. | TFV2-0313 GOAL |
| offline | Banner "You're offline. Changes save when you're back." Other content OPEN. | TFV2-0313 SPEC; TFV2-0123 |
| success | Back online: the banner clears. | TFV2-0313 TESTS |
| disabled | n/a: no controls are named. | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0313) — these win where the v3 file differs
| EN | HE |
|---|---|
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |

### Design tokens used
- Banner: `.tp-notice[data-tone="caution"]` → `--tp-caution-wash` ground, `--tp-caution` icon, radius `--tp-radius-lg` (TFV2-0092, TFV2-0123).
- Ground `--tp-ground`; text `--tp-ink`, `--tp-ink-muted`; body ≥ `--tp-text-xs` (TFV2-0123 NUMBERS).
- Manifest theme colour: TFV2-0312 names the field but not the value (see OPEN offline-7).

### Interactions, keyboard and screen reader
- No backend calls. Nothing user-owned is cached (TFV2-0313 DO_NOT).
- The banner is `role="status"`, so it is announced once when it appears (TFV2-0123).
- Do not break authenticated routes (TFV2-0313 DO_NOT).
- Hebrew: RTL, logical properties; Hebrew banner copy.

### Motion
- None. The banner has no animation (TFV2-0123). Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390 and 1280:** the banner sits above the page content at full content width. The rest of the page layout is OPEN (no v3 file).
- Playwright uses network emulation: offline → shell loads with the banner; online → banner clears (TFV2-0313 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0313 | PWA service worker + offline page | MVP | OPEN: cache size budget |
| TFV2-0312 | PWA manifest + icons | MVP | |

### OPEN
- OPEN offline-1: What is the size budget for the precached shell? (TFV2-0313 OPEN)
- OPEN offline-2: What does the `/offline` page show besides the banner: a title, a body line, a button (for example "Try again"), a link to Today? There is no copy and no v3 design. (TFV2-0313 STEPS 3)
- OPEN offline-3: Which layout does `/offline` use: the app shell (TempoShell) or a bare page like the auth screens? (TFV2-0313 SCOPE)
- OPEN offline-4: When does `/offline` show, rather than the cached page with the banner (for example a page that was never cached)? (TFV2-0313 GOAL vs STEPS 3)
- OPEN offline-5: The Hebrew banner copy differs: TFV2-0313 ends "…כשתחזרי." and TFV2-0123's default ends "…כשתחזרי לרשת.". Which one? (TFV2-0313 SPEC vs TFV2-0123 SPEC)
- OPEN offline-6: Is `/offline` public for signed-out visitors? APP-FLOW §1 does not list it. (APP-FLOW §1)
- OPEN offline-7: Which token sets the manifest theme colour, and is there a dark value? (TFV2-0312 SPEC)
