# Plugin detail — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `web: (tempo)/marketplace/[slug]` | TFV2-0410 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- App rules. Plugin cards are paper cards; install confirmation shows the permissions in plain words.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/marketplace-plugin-detail.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** `/marketplace/[slug]` (`apps/web/app/(tempo)/marketplace/[slug]/page.tsx`, not on integration) · **Layout:** TempoShell · **v3 file:** none (nearest pattern: `docs/design/v3/screens/web/module-preview.html`, not named by the ticket)
**Built by:** TFV2-0410 (screen + `PluginDetail`) · TFV2-0408 (backend) · PageHeader, ModuleSummary, PermissionList, Button (shared components)

### Purpose
A person reads what one plugin does and which permissions it asks for, before choosing to install it.

### Who sees it and when
- A signed-in person who opened a row on the marketplace (TFV2-0409).
- Install is never automatic: it is an explicit tap and then a confirm (TFV2-0410 DO_NOT; TFV2-0411).

### Components
- **PageHeader** (components.md §2.1; shared component): title = plugin name; "by {name}"; "Version {v}".
- **ModuleSummary** (components.md §2.13; shared component): the card headed "What this plugin does", a plain-language list.
- **PermissionList** (TFV2-0410 STEPS): header "Permissions"; one plain-language line per permission (for example `read_pages` → "Read your pages").
- **Button, primary** (`.tp-btn--primary`, the only one): "Install", "Installed" (disabled) or "Update to {v}".
- **StateLoading / StateError / StateOffline** (components.md §2.18; offline banner as TFV2-0409) + a not-found state.
- The confirm sheet after Install belongs to TFV2-0411 (not in the pack).

### States
| State | What shows | Source |
|---|---|---|
| default | Name, author, version, what it does, permissions, "Install". | TFV2-0410 SPEC + TESTS |
| loading | Skeleton. | TFV2-0410 TESTS |
| empty | n/a: one plugin; a missing one is not-found. | TFV2-0410 SPEC |
| error | "Couldn't load this plugin." + Retry. Focus moves to it. | TFV2-0410 SPEC + TESTS |
| offline | Banner "You're offline. Changes save when you're back." (as TFV2-0409). | TFV2-0410 SPEC |
| success | After install (TFV2-0411): toast "Plugin installed" + Undo; the button then reads "Installed". | TFV2-0411 SPEC |
| disabled | Already installed: "Installed", disabled. | TFV2-0410 STEPS + TESTS |
| not-found | "This plugin isn't available." Focus moves to it. | TFV2-0410 SPEC + TESTS |
| update available | "Update to {v}". | TFV2-0410 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0410) — these win where the v3 file differs
| EN | HE |
|---|---|
| by {name} | מאת {name} |
| Version {v} | גרסה {v} |
| What this plugin does | מה התוסף הזה עושה |
| Permissions | הרשאות |
| Install | התקן |
| Installed | מותקן |
| Update to {v} | עדכן ל-{v} |
| This plugin isn't available. | התוסף הזה לא זמין. |
| Couldn't load this plugin. | לא הצלחנו לטעון את התוסף הזה. |
| Read your pages | לקרוא את הדפים שלך |
| Add to your Today | להוסיף להיום שלך |
| Schedule a repeating job | לתזמן משימה חוזרת |
| Make a network request | לבצע בקשת רשת |

### Design tokens used
- Paper `--tp-paper`; title `--tp-font-serif`, `--tp-text-2xl`; author and version `--tp-ink-muted`, version in `.tp-num`.
- ModuleSummary card `--tp-paper` on `--tp-sunken` rows or `--tp-line-card` border, radius `--tp-radius-lg`.
- Permission lines `--tp-ink`, each with an icon and words.
- Install `--tp-accent` + `--tp-on-accent`, radius `--tp-radius-md`. Installed: disabled style, `--tp-ink-subtle` on `--tp-sunken`.
- Error `--tp-danger`; offline banner `--tp-caution-wash` + `--tp-caution`.
- Rail `--tp-rail-w`; paper max `--tp-paper-max`. Spacing `--tp-space-*`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Data: `marketplace.getBySlug` and `plugins.get` (to know if it is installed) (TFV2-0410 STEPS).
- Install: opens the confirm sheet (TFV2-0411). Only Approve there calls `plugins.install`.
- Never install on page load. Never show raw manifest JSON (TFV2-0410 DO_NOT).
- Install is focusable; Enter or Space activates it (TFV2-0410 SPEC).
- Not-found and error move focus to their message (TFV2-0410 SPEC).
- Permissions are announced as a list (TFV2-0410 SPEC).
- RTL: permission list inline-start; version `.tp-num` (TFV2-0410 SPEC).

### Motion
- Allowed: button press 120 ms; content appears once (240 ms `--tp-ease-out`). Max 250 ms (TFV2-0410 NUMBERS).
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, TabBar at the bottom (DESIGN §8). Header, then the Install button full width, then what it does, then permissions. Order is not set by the ticket (see OPEN). No sideways scroll.
- **1280:** rail + centred paper. Header with the Install button in the header actions (components.md §2.1 `__actions`), then the two cards.
- Playwright checks 390 and 1280 in EN and HE (TFV2-0410 STEPS 5).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0410 | Plugin detail screen (web) | Gen 2 | OPEN on permission copy |
| TFV2-0408 | `convex/marketplace.ts` search / list / categories | Gen 2 | OPEN on signed-out access |

### OPEN
- OPEN plugin-detail-1: Which permissions exist, and what is each EN/HE line? Only four examples are given. (TFV2-0410 OPEN; TFV2-0397 OPEN)
- OPEN plugin-detail-2: Where does the "What this plugin does" list come from? The manifest has a summary and a markdown description, but no list field. (TFV2-0410 SPEC vs TFV2-0397)
- OPEN plugin-detail-3: TFV2-0409 says publishing lives on this detail screen, but this ticket has no publish action. Is there one, for the author? (TFV2-0409 DO_NOT vs TFV2-0410)
- OPEN plugin-detail-4: `marketplace.getBySlug` is not part of TFV2-0408 (which defines `list`), and `plugins.get` has no ticket in the pack. Which tickets provide them? (TFV2-0410 STEPS)
- OPEN plugin-detail-5: Should star ratings or reviews show here? The reviews table exists (TFV2-0412) but no screen shows it. (gap)
- OPEN plugin-detail-6: Missing copy: the Retry label, a back link to the marketplace, and loading text. (TFV2-0410 SPEC)
- OPEN plugin-detail-7: At 390, does Install sit above or below the permissions? Should a person see the permissions before the button? (PRD §5 consent; TFV2-0410)
- OPEN plugin-detail-8: Can signed-out people open a plugin page? (TFV2-0408 OPEN)
