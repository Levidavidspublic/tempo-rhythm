# Marketplace — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `web: (tempo)/marketplace` | TFV2-0409 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/marketplace-marketplace.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** `/marketplace` (`apps/web/app/(tempo)/marketplace/page.tsx`, not on integration) · **Layout:** TempoShell · **v3 file:** none
**Built by:** TFV2-0409 (screen + `MarketplaceList`) · TFV2-0408 (backend `marketplace.list`) · PageHeader, SearchInput, Segmented, SortMenu, ListRow, Badge, StateLoading / StateEmpty / StateError / StateOffline, TabBar (shared components)

### Purpose
A signed-in person browses published plugins with search, a category filter and a sort, and opens one.

### Who sees it and when
- A signed-in person on the web app (TFV2-0409 GOAL; PRD F-45, Gen 2).
- Whether signed-out people may browse is not decided (TFV2-0409 OPEN; TFV2-0408 OPEN, leaning yes).
- Each row opens the plugin detail (see `marketplace-plugin-detail.md`).

### Components
- **TempoShell** (DESIGN §9; shared component): rail + paper at 1280; TabBar under 768.
- **PageHeader** (components.md §2.1; shared component): the one H1. No title copy is given (see OPEN).
- **SearchInput** (components.md §2.4; shared component): "Search plugins".
- **Segmented** category filter (components.md §2.4): All / Planning / Coach / Learning / Habits / Wellbeing / Other.
- **SortMenu** (components.md §2.4): Popular / Recent.
- **MarketplaceList** (TFV2-0409): `ListRow` per plugin with name, summary, category `Badge` and "{n} installs".
- **StateLoading / StateEmpty / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Rows with name, summary, category badge and install count. | TFV2-0409 SPEC + TESTS |
| loading | Skeleton rows only; screen-reader text "Loading plugins". | TFV2-0409 SPEC + TESTS |
| empty | "No plugins yet." with a next step (which step is not given). | TFV2-0409 SPEC + TESTS |
| error | "Couldn't load plugins. Your data is safe." + Retry. | TFV2-0409 SPEC + TESTS |
| offline | Banner "You're offline. Changes save when you're back." over the content. | TFV2-0409 SPEC + TESTS |
| success | n/a: no write on this screen (TFV2-0409 MUTATES). | TFV2-0409 MUTATES |
| disabled | Not named. | — |
| filtered-to-nothing | Not named. OPEN: what shows when search or a category finds nothing? | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0409) — these win where the v3 file differs
| EN | HE |
|---|---|
| Loading plugins | טוען תוספים |
| No plugins yet. | עדיין אין תוספים. |
| Couldn't load plugins. Your data is safe. | לא הצלחנו לטעון תוספים. הנתונים שלך בטוחים. |
| You're offline. Changes save when you're back. | אין חיבור. השינויים נשמרים כשתחזור. |
| Search plugins | חיפוש תוספים |
| {n} installs | {n} התקנות |

### Design tokens used
- Paper `--tp-paper`; text `--tp-ink`; summary and counts `--tp-ink-muted` (TFV2-0409 SPEC).
- Row hover `--tp-hover`; category badge `--tp-accent-wash` (TFV2-0409 SPEC).
- Paper max width: the ticket says `--tp-measure`; DESIGN §8 uses `--tp-paper-max` (760) (see OPEN).
- Rail `--tp-rail-w` (264); top bar `--tp-topbar-h`; tab bar `--tp-tabbar-h`, glass `--tp-glass-solid`.
- SortMenu list glass `--tp-glass`, `--tp-glass-edge`, `--tp-shadow-float`.
- Offline banner `--tp-caution-wash` + `--tp-caution`. Spacing `--tp-space-*`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Data: `marketplace.list({ query, category, sort, cursor, limit })` with `usePaginatedQuery` (TFV2-0409 STEPS; TFV2-0408). Search is exact substring. Default sort Popular. Default limit 24.
- Never call `marketplace.publish` here. Never show raw manifests or JSON (TFV2-0409 DO_NOT).
- Every row is a link reachable by Tab, with a visible focus ring. The search input is labelled (TFV2-0409 SPEC).
- The list is a navigation list; each row announces name and install count (TFV2-0409 SPEC).
- SortMenu: arrows, Esc, focus returns (components.md §2.4).
- RTL: the filter swaps arrow keys; the SortMenu chevron flips (`.tp-icon--flip`); counts in `.tp-num` (TFV2-0409 SPEC).

### Motion
- Rows drop in 240 ms `--tp-ease-out` (TFV2-0409 SPEC). SortMenu pops 180 ms. Button press 120 ms. Max 250 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, sticky TabBar at the bottom (TFV2-0409 SPEC). Search, then filter, then sort, then rows. No sideways scroll (TFV2-0409 NUMBERS). The seven categories need a plan to fit (see OPEN).
- **1280:** rail + centred paper with the PageHeader; search, filter and sort in one toolbar row (components.md §2.1 Toolbar); rows below.
- Playwright checks both widths in EN and HE (TFV2-0409 STEPS 6).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0409 | Marketplace screen (web) | Gen 2 | OPEN on signed-out access |
| TFV2-0408 | `marketplace.list` search / list / categories | Gen 2 | OPEN on signed-out access |

### OPEN
- OPEN marketplace-1: Can signed-out people browse the marketplace (leaning yes)? If yes, which layout do they see? (TFV2-0409 OPEN; TFV2-0408 OPEN)
- OPEN marketplace-2: The page title has no copy. Is it "Marketplace"? What is the Hebrew? (TFV2-0409 SPEC)
- OPEN marketplace-3: The empty state needs "a next step", but none is given. What is it? (TFV2-0409 SPEC)
- OPEN marketplace-4: What shows when search or a category matches nothing? (gap)
- OPEN marketplace-5: How do more rows load: a "Load more" button (components.md LoadMore) or on scroll? (TFV2-0409 STEPS)
- OPEN marketplace-6: Missing copy: labels for the filter and the sort button, the Retry label, and "1 install" (singular). (TFV2-0409 SPEC)
- OPEN marketplace-7: Paper width: `--tp-measure` (ticket) or `--tp-paper-max` 760 (DESIGN §8)? (TFV2-0409 SPEC vs DESIGN §8)
- OPEN marketplace-8: At 390, do the seven category options wrap, scroll inside their own strip, or become a select? (TFV2-0409 SPEC; no sideways page scroll)
- OPEN marketplace-9: Where does the marketplace sit in the rail and the tab bar? (gap)
- OPEN marketplace-10: The category list and the moderation workflow are not final. (TFV2-0406 OPEN, via TFV2-0408)
