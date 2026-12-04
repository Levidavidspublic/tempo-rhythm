# Family — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `web: (tempo)/settings/family` | TFV2-0453 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plans: a $1 trial, then the paid plans. Price figures are OPEN: the repo says $10 / $20 / $40, Amit's 25 Oct decision says $20 and $50, and newest wins until he says otherwise.
- The $1 trial is also the paid way past the beta queue: it gives instant access with no approval (Amit, 8 Nov).
- Payments use Paddle and Whop hosted checkout (29 Oct decision). Tempo never shows card fields itself.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/billing-family-plan.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** `/settings/family` (`apps/web/app/(tempo)/settings/family/page.tsx`, not on integration) · **Layout:** TempoShell (route group `(tempo)`); page width not stated · **v3 file:** none
**Built by:** TFV2-0453 (screen) · TFV2-0452 (backend) · shared components named in the STEPS: SettingsSection (TFV2-0306), SettingRow (TFV2-0307), TextInput (TFV2-0113), Button (TFV2-0032)

### Purpose
A family-plan owner sees members, invites someone by email and removes a member; a member can leave; nobody sees anyone else's data.

### Who sees it and when
- People on a family plan, owner or member (TFV2-0453 GOAL; TFV2-0452).
- PRD §4.12: family plans are Gen 2+.
- Whether it lives under Settings or under Billing is OPEN (TFV2-0453 OPEN).

### Components
- Title "Family" (TFV2-0453 SPEC).
- **FamilyMembers** (new, TFV2-0453 SCOPE): a **SettingsSection** (TFV2-0306) with one **SettingRow** (TFV2-0307) per member: name only, role, and a "Remove" action (owner) or "Leave family" (member).
- **Invite**: labelled **TextInput** (TFV2-0113) "Invite by email" + **Button** (TFV2-0032) "Invite".
- **StateEmpty / StateLoading / StateError / StateOffline** (TFV2-0120 / 0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Member list (names only) + invite field. | TFV2-0453 TESTS |
| loading | Skeleton. Label copy not given. | TFV2-0453 STEPS 4 |
| empty | "No members yet. Invite someone." + the invite field. | TFV2-0453 SPEC + TESTS |
| error | "Couldn't load your family." + Retry. | TFV2-0453 SPEC |
| offline | Offline banner (StateOffline default copy). Invite / remove / leave behaviour not stated. | TFV2-0453 STEPS 4; TFV2-0123 |
| success | Invite sent, member removed, or left: no copy given. | TFV2-0453 TESTS |
| disabled | Not named by the ticket. | — |
| member limit | Backend error `member_limit_reached`. No copy. | TFV2-0452 |
| pending invite | `invite` creates a pending membership. How it shows is not stated. | TFV2-0452 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0453) — these win where the v3 file differs
| EN | HE |
|---|---|
| Family | משפחה |
| No members yet. Invite someone. | עדיין אין חברים. הזמינו מישהו. |
| Invite by email | הזמינו לפי אימייל |
| Invite | הזמנה |
| Remove | הסר |
| Leave family | עזוב משפחה |
| Couldn't load your family. | לא הצלחנו לטעון את המשפחה. |

### Design tokens used
- Card `--tp-paper`, `--tp-line`, `--tp-radius-lg`, padding `--tp-space-5` (TFV2-0306).
- Rows: label at the start, action at the end; min height `--tp-touch` + `--tp-space-4`.
- Invite input `--tp-line-control`, email `dir="ltr"`. Invite button `--tp-accent` / `--tp-on-accent` only if it is the screen's one primary (not stated, see OPEN family-8).
- Remove and Leave as danger-ghost (`--tp-danger` text), never accent.
- Offline banner `--tp-caution-wash`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Invite: `familyPlans.invite({ email })`. Remove: `removeMember`. Leave: `leaveFamily` (TFV2-0453 TESTS).
- Backend errors: `family_not_found`, `member_limit_reached`, `already_member`, `forbidden`, `invite_exists` (TFV2-0452).
- Show names only. Never render another member's pages or data. Members never see the owner's billing (TFV2-0453 DO_NOT).
- Keyboard: invite input labelled; Remove and Leave reachable by Tab (TFV2-0453 SPEC).
- Screen reader announces each member's role (TFV2-0453 SPEC).
- Hebrew: RTL, logical properties. Email input LTR.

### Motion
- Button press 120 ms. New member row drops in once (240 ms); removed row exits 160 ms. Max 250 ms (TFV2-0453 NUMBERS).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** one column. Invite field and button stack. Member rows put the action under the name if it does not fit.
- **1280:** rail + page. Invite field and button on one line.
- Playwright checks both widths in EN and HE (TFV2-0453 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0453 | Family plan management screen | Gen 2 | OPEN: settings/family or billing |
| TFV2-0452 | familyPlans tables + entitlements (backend) | Gen 2 | OPEN: limit, price, children |

### OPEN
- OPEN family-1: Does this screen live under Settings (`/settings/family`) or under Billing? (TFV2-0453 OPEN)
- OPEN family-2: How many members can a family have, what does the family plan cost, and do children get full or limited features? (TFV2-0452 OPEN; default limit 5)
- OPEN family-3: There is no v3 design. Should it follow the other settings pages (PageLayout `--narrow`, SettingsSection, SettingRow)? (TFV2-0453)
- OPEN family-4: Copy is missing in EN and HE for: loading label, role names (owner / member), pending invite, invite sent, member removed, left the family, and each backend error. Please supply. (TFV2-0453 SPEC; TFV2-0452 errors)
- OPEN family-5: Do Remove and Leave ask first? If so, what do the confirms say? (TFV2-0453 SPEC)
- OPEN family-6: What does a member (not the owner) see: the full member list, or only their own row and "Leave family"? (TFV2-0453 GOAL + DO_NOT)
- OPEN family-7: How do invite, remove and leave behave offline? (TFV2-0453 STEPS 4)
- OPEN family-8: Is "Invite" the screen's one primary (accent) action? The ticket names no primary. (TFV2-0453 SPEC)
