# Notifications — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `mobile: (tempo)/notifications.tsx` | TFV2-0429 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-notification-prefs.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** `apps/mobile/app/(tempo)/notifications.tsx` (not on integration) · **Layout:** mobile shell (OPEN which) · **v3 file:** none (the web `notifications.html` is the inbox, a different screen)
**Built by:** TFV2-0429 (screen) · TFV2-0426 (backend: `deviceTokens` + `push.register`) · Switch (shared component)

### Purpose
A person turns reminder types on or off and sees whether push notifications are on.

### Who sees it and when
- A signed-in person on the phone app (PRD F-122, Gen 2).
- How it is reached is not stated (see OPEN).

### Components
- **Switch rows** (TFV2-0429 STEPS; components.md §2.8; shared component): "Reminders" (nags), "Calendar reminders", "Coach messages". Each shows On or Off.
- **Push status row** (TFV2-0429 SPEC): "Push notifications" with On or Off. When denied, a Settings link.
- **SettingsSection / SettingRow** (components.md §2.9; shared component): label at the start, control at the end. The ticket does not name it.
- **StateLoading / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Title "Notifications". Three switches that reflect saved prefs. Push status row. | TFV2-0429 SPEC + TESTS |
| loading | Skeleton rows. Loading text not given. | TFV2-0429 SPEC |
| empty | n/a: defaults always exist. | TFV2-0429 SPEC |
| error | Error + Retry (`?state=error`). No copy given. | TFV2-0429 SPEC + TESTS |
| offline | Offline banner. Copy not given in this ticket. | TFV2-0429 SPEC |
| success | No screen. A toggle saves at once. | TFV2-0429 STEPS |
| disabled | Not named. OPEN: are switches disabled offline? | — |
| push denied | Push status "Off" with a Settings link. | TFV2-0429 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0429) — these win where the v3 file differs
| EN | HE |
|---|---|
| Notifications | התראות |
| Reminders | תזכורות |
| Calendar reminders | תזכורות יומן |
| Coach messages | הודעות המאמן |
| Push notifications | התראות דחיפה |

### Design tokens used
- Ground `--tp-ground`; section `--tp-paper`, radius `--tp-radius-lg`, rows divided by `--tp-line`.
- Labels `--tp-ink`; status word `--tp-ink-muted`.
- Switch on `--tp-accent`, off `--tp-line-control`. The word On/Off always shows.
- Offline banner `--tp-caution-wash` + `--tp-caution`. Error `--tp-danger`.
- Spacing `--tp-space-*`; touch `--tp-touch`; row min 56 px.

### Interactions, keyboard and screen reader
- Toggle: calls `preferences.updatePrefs` (TFV2-0429 STEPS + TESTS). The real backend function is `preferences.update` (see OPEN).
- Push status reads granted / denied from the phone. Denied shows a Settings link (TFV2-0429 STEPS).
- Switches are logical (they flip in RTL) and announce On or Off (TFV2-0429 SPEC).
- No new table, no schema change, no invented copy (TFV2-0429 DO_NOT).

### Motion
- Allowed: switch thumb slide (120 ms). Max 250 ms (TFV2-0429 NUMBERS).
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** title, then one card with the three switch rows, then the push status row. Full width. No sideways scroll.
- **1280:** n/a: native phone screen. The ticket names no wider layout.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0429 | Notification preferences screen | Gen 2 | OPEN on prefs storage |
| TFV2-0426 | `deviceTokens` table + `push.register` | Gen 2 | OPEN on token encryption |

### OPEN
- OPEN notification-prefs-1: `convex/preferences.ts` uses a strict typed object (theme, locale, week start, time zone, emailReminders, inAppNotifications, coachWebSearch). It is not loose, and there are no nags / calendar / coach fields. By the ticket's rule this is `blocked: missing prefs field`. Who adds the fields? (TFV2-0429 OPEN + DO_NOT vs `convex/preferences.ts`)
- OPEN notification-prefs-2: The ticket calls `preferences.updatePrefs`; the backend has `preferences.update`. Confirm the name. (TFV2-0429 STEPS)
- OPEN notification-prefs-3: Push status words are On/Off, but the test says granted/denied. What shows when the person was never asked? Should that case link to the enable-push screen (TFV2-0428)? (TFV2-0429 SPEC vs TESTS)
- OPEN notification-prefs-4: Missing copy: loading text, error text, Retry, the Settings link label, and the offline banner. (TFV2-0429 SPEC)
- OPEN notification-prefs-5: Does the Settings link open the phone's OS settings or the app's Settings? (TFV2-0429 STEPS)
- OPEN notification-prefs-6: How is this screen reached? The mobile Settings ticket (TFV2-0333) has no Notifications row. (gap)
- OPEN notification-prefs-7: Are device tokens encrypted at rest? (TFV2-0426 OPEN)
