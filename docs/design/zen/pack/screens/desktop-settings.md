# Desktop settings — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `apps/desktop/src/ui/Settings.tsx` | TFV2-0423 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Same design as the web app inside the desktop window. The settings window uses plain settings sections.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/desktop-settings.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** no URL route; component `apps/desktop/src/ui/Settings.tsx` + `apps/desktop/src/lib/settings.ts` (not on integration) · **Layout:** Tauri desktop window (OPEN: own window or inside the webview) · **v3 file:** none
**Built by:** TFV2-0423 (screen) · TFV2-0418 (webview that loads the web UI) · Switch and Segmented (shared components)

### Purpose
A person picks start-at-login, automatic updates and theme for the desktop app, saved on this computer.

### Who sees it and when
- A signed-in person using the desktop app (PRD F-123, Gen 2).
- How it opens (menu, tray, a link) is not stated (see OPEN).

### Components
- **Switch** (components.md §2.8; shared component): "Start at login", "Update automatically". Each shows On or Off.
- **Segmented** (components.md §2.4; shared component): "Theme" with Light / Dark / System.
- **SettingRow** (components.md §2.9; shared component): label at the start, control at the end. The ticket says "rows".
- **StateLoading / StateError** (components.md §2.18): prefs read, and prefs failed to load + Retry.

### States
| State | What shows | Source |
|---|---|---|
| default | Title "Desktop settings". Three rows that reflect saved prefs. | TFV2-0423 SPEC + TESTS |
| loading | Prefs are being read. Skeleton rows. Copy not given. | TFV2-0423 SPEC |
| empty | n/a: three prefs always have values. | TFV2-0423 SPEC |
| error | Prefs failed to load + Retry (`?state=error`). No copy given. | TFV2-0423 SPEC + TESTS |
| offline | n/a for this screen: prefs are local, no network (TFV2-0423 MUTATES). | TFV2-0423 MUTATES |
| success | No screen. Changes apply at once and persist. | TFV2-0423 STEPS + TESTS |
| disabled | Not named. | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0423) — these win where the v3 file differs
| EN | HE |
|---|---|
| Desktop settings | הגדרות מחשב |
| Start at login | הפעל בכניסה |
| Update automatically | עדכן אוטומטית |
| Theme | ערכת נושא |

### Design tokens used
- Window `--tp-ground`; settings panel `--tp-paper`, radius `--tp-radius-lg`, shadow `--tp-shadow-paper`.
- Labels `--tp-ink`; help `--tp-ink-muted`.
- Switch on `--tp-accent`, off `--tp-line-control`. Segmented choice marked by dot and word.
- Error `--tp-danger` / `--tp-danger-wash`.
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Prefs save to the desktop app-data folder and apply at once (TFV2-0423 STEPS). No Convex, no web settings (TFV2-0423 DO_NOT).
- Start at login: updates the OS login registration (TFV2-0423 TESTS; per-platform OS API).
- Theme: applies and persists (TFV2-0423 TESTS).
- Keyboard: switches toggle with Space; the segmented control moves with arrow keys (TFV2-0423 SPEC). Arrows swap in RTL (DESIGN §10).
- Screen reader: each switch announces On or Off (TFV2-0423 SPEC).
- RTL: rows inline-start, switches logical (TFV2-0423 SPEC + TESTS).

### Motion
- Allowed: switch thumb slide and segmented mark (120 ms). Max 250 ms (TFV2-0423 NUMBERS).
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** n/a: the desktop window has a minimum width of 800 px (TFV2-0415).
- **1280:** a single column of three rows, centred, no wider than `--tp-paper-max` (760). The ticket does not set a width (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0423 | Desktop settings screen | Gen 2 | |
| TFV2-0418 | Desktop webview loads the web UI | Gen 2 | OPEN on origin |

### OPEN
- OPEN desktop-settings-1: How does a person open Desktop settings: the native menu, the tray, or a link inside the web UI? (TFV2-0423 SCOPE; TFV2-0416)
- OPEN desktop-settings-2: Is this a separate native window, or a view inside the webview that shows the web app? (TFV2-0423 vs TFV2-0418)
- OPEN desktop-settings-3: The web app also has a theme preference (Convex `preferences.theme`). Inside the desktop, which theme wins? (TFV2-0423 DO_NOT; `convex/preferences.ts`)
- OPEN desktop-settings-4: When "Update automatically" is Off, what happens? The updater (TFV2-0422) always checks on launch. (TFV2-0423 SPEC vs TFV2-0422)
- OPEN desktop-settings-5: What shows if the OS refuses the start-at-login change, or a save fails? Only a load error is named. (TFV2-0423 SPEC)
- OPEN desktop-settings-6: Missing copy: loading text, error text and the Retry label. (TFV2-0423 SPEC)
- OPEN desktop-settings-7: Which origin does the desktop load (preview or live), and how does a person switch? (TFV2-0418 OPEN)
