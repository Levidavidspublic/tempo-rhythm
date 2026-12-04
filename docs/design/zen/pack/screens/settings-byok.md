# Bring your own key — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `web: (tempo)/settings/byok` | TFV2-0364 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-byok.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `/settings/byok` (`apps/web/app/(tempo)/settings/byok/page.tsx`, not on integration) · **Layout:** TempoShell (route group `(tempo)`); page width not stated · **v3 file:** none
**Built by:** TFV2-0364 (screen) · TFV2-0362 (backend)

### Purpose
A person stores their own AI keys, sees them only masked, tests a connection, and deletes a key.

### Who sees it and when
- A signed-in, approved person who opens the key vault in Settings (TFV2-0364 GOAL; `setKey` needs an approved user, TFV2-0362).
- PRD F-102: BYOK with any OpenAI-compatible key plus local endpoints, encrypted per user. Gen 1.
- Where it sits in the Settings navigation is not stated. See OPEN.

### Components
- Page title "Bring your own key" (TFV2-0364 SPEC). The ticket does not name its building components. Its WHY points to components.md §2.9 (Settings: SettingsSection TFV2-0306, SettingRow TFV2-0307). See OPEN.
- **Key list**: one row per key: label, masked key (first 3 + "…" + last 4), endpoint, connection status, "Test connection", "Delete" (TFV2-0362 `listKeys`).
- **Add key form**: "Label", "Endpoint", "API key", and an "Add key" button. API key input `type=password`, `autocomplete=off`, `dir=ltr`, never pre-filled. Endpoint `dir=ltr` (TFV2-0364 SPEC).
- **Status line per key**: "Connected" or "Couldn't reach that endpoint" after a test (TFV2-0364 SPEC).
- **Delete confirm**: TESTS say Delete is confirmed. Component and copy are not stated. See OPEN.
- **StateEmpty / StateLoading / StateError / StateOffline** (TFV2-0120 / 0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Key list (masked) + add form. | TFV2-0364 GOAL |
| loading | Skeleton. Label copy not given. | TFV2-0364 SPEC |
| empty | No keys yet: an empty state shows. Copy not given. | TFV2-0364 SPEC + TESTS |
| error | Load failed. Copy not given (StateError pattern: "Couldn't load your {what}." + "Your data is safe." + Retry). | TFV2-0364 SPEC; TFV2-0122 |
| offline | Offline banner (StateOffline default copy). Add, test and delete need a connection; how they behave is not stated. | TFV2-0364 SPEC; TFV2-0123 |
| success | Key added: it appears in the list, masked only. Key deleted: it leaves the list. | TFV2-0364 TESTS |
| disabled | Not named by the ticket. | — |
| testing | A test is running for one key. Copy not given. | TFV2-0364 SPEC |
| tested-ok | "Connected". | TFV2-0364 SPEC |
| tested-fail | "Couldn't reach that endpoint". | TFV2-0364 SPEC + TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0364) — these win where the v3 file differs
| EN | HE |
|---|---|
| Bring your own key | הבא מפתח משלך |
| Add key | הוסף מפתח |
| Label | תווית |
| Endpoint | נקודת קצה |
| API key | מפתח API |
| Test connection | בדיקת חיבור |
| Connected | מחובר |
| Couldn't reach that endpoint | לא הצלחנו להגיע לנקודת הקצה |
| Delete | מחק |

### Design tokens used
- Cards `--tp-paper`, `--tp-line`, `--tp-radius-lg`.
- Masked key and endpoint in `--tp-font-mono`, LTR (`.tp-num`).
- Inputs `--tp-line-control`; focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.
- Connected: `--tp-done` with icon and word. Couldn't reach: `--tp-danger` with icon and word. Never colour alone (TFV2-0092 tones).
- Delete as a danger-ghost button (`--tp-danger` text), not accent.
- Offline banner `--tp-caution-wash`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- List: `byok.listKeys()` → masked keys only. The plaintext key is never returned or shown (TFV2-0362; TFV2-0364 DO_NOT).
- Add: `byok.setKey({ label, key, endpointUrl? })`. Up to 10 keys. Endpoint must start with `https://` (TFV2-0362).
- Test connection: `byok.checkKey({ id })`, one probe to the endpoint; sets last-checked and ok (TFV2-0362).
- Delete: `byok.deleteKey({ id })` after a confirm (soft delete).
- Do not store the key in the browser (TFV2-0364 DO_NOT). Clear the key field after Add.
- Labels tie to inputs. The test result is announced in a live status region.
- Hebrew: labels at inline-start; endpoint and key inputs stay LTR (TFV2-0364 SPEC).

### Motion
- Button press 120 ms. Status word fades in (opacity, 180 ms). New row drops in once (240 ms). Max 250 ms (TFV2-0364 SPEC).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** one column. Form fields full width. Each key row stacks: label, masked key, endpoint, then the buttons.
- **1280:** rail + page. Key rows can show label and masked key at the start, buttons at the end.
- The ticket also lists 768 and 1024 (DESIGN §8: rail is a drawer at 768–1023). Playwright runs at 390 and 1280 in EN and HE (TFV2-0364 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0364 | BYOK key vault screen | Gen 1 | |
| TFV2-0362 | set / list-masked / delete + health check (backend) | Gen 1 | |

### OPEN
- OPEN byok-1: There is no v3 design for this screen. Which layout should it follow: PageLayout `--narrow` with SettingsSection and SettingRow like the other settings pages? (TFV2-0364 WHY)
- OPEN byok-2: Where does this screen sit in the Settings navigation, and what is its rail label? (TFV2-0364)
- OPEN byok-3: Copy is missing in EN and HE for: empty state, loading label, error, testing, the masked-key row, "last checked", and the delete confirm. Please supply. (TFV2-0364 SPEC)
- OPEN byok-4: PRD F-102 promises local endpoints, but the backend accepts only `https://` endpoints. Are local `http://` endpoints allowed? (PRD F-102 vs TFV2-0362)
- OPEN byok-5: The endpoint is optional in the backend. What happens when it is left blank: a default provider, or not allowed? (TFV2-0362)
- OPEN byok-6: `checkKey` tests a saved key by id. Should "Test connection" also work in the add form before saving? (TFV2-0364 GOAL vs TFV2-0362)
- OPEN byok-7: What do the errors say for an 11th key and for a non-https endpoint (EN and HE)? (TFV2-0362 errors)
- OPEN byok-8: How do add, test and delete behave offline: disabled with a reason, or queued? (TFV2-0364 SPEC)
