# Conversion notes: read before building any Tempo Zen screen

The files under `docs/design/zen/` are **reference copies** of the designer's export (9 Nov 2026) and the design pack (8 Nov 2026). They are kept unedited so the source stays traceable. Where they are wrong or incomplete, the React screens follow this file and `SCREEN-ROUTE-MAP.md` section 6 (newest decision wins). Review notes from CodeRabbit on PRs #2085 and #2087 are recorded here as build instructions.

## Decisions that override the copies
1. **Sign-in is the InsForge 6-digit email code** (Amit, 4 Dec 2026, #2083). Anything in `pack/RULES.md` or the screens that says "magic link" means the code flow: email → `/sign-in/verify` code entry. "Link sent" screens become "enter the code we emailed".
2. **Motion:** no animation loops a steady beat under 11 s; animations play once and settle; `prefers-reduced-motion` stops everything (Amit's standing rule beats the export).
3. **Routes follow the code**, not the export names (`/coach`, `/settings/nags`, `/billing`). See the map.

## Fixes every conversion must apply (the copies are wrong here)
- **Calendar day cells** (`calendar-calendar.html`): every cell's `aria-label` repeats "Monday 12 October". Generate the real weekday and date per cell.
- **Hebrew crisis line** (`public-contact.html` and every footer safety notice): `קו החימום` ("heating line") is a typo. Use the crisis-line wording from the app's crisis routing (for Israel, ERAN 1201 per the existing crisis logic), never the typo.
- **Asset paths:** mobile pages load `../assets/` (= `docs/design/zen/assets/`, committed in #2087). Converted screens never load these files at runtime; they use the app's own tokens and components.

## States the specs leave out, which the screens must add
- **Save failures** with a calm retry and the user's input kept: `settings-preferences` (optimistic prefs update rejected), `settings-privacy` (usage-data opt-out fails: revert the switch and say so), `settings-profile` (server rejects a valid save: summary error linked to the form), `today-journal` (entry save fails; keep the draft locally).
- **Crisis state in the coach panel** (`chat-coach-panel`): the same crisis response as the coach thread (crisis routing never refuses; show the crisis line), not a normal reply.
- **Voice actions need acceptance** (`chat-voice-call`): the coach proposes the task; it is added only after the person accepts.
- **Phone block controls** (`modules-template-builder`): at 390 px provide a block menu (move up/down, delete) in MVP instead of hiding the handles.

## Gaps in the pack itself (not blocking)
- `OPEN-DESIGN-PROMPT.md` batches omit `public-contact` and `public-pricing`; the map schedules them (pricing stays OPEN until prices are final).
- `VERIFICATION-LOOPS.md` and `WAVES.md` refer to a verification script, reference pages and wave source files (`tempo-kit-svg.html`, `WAVES-sheet`) that were not part of the export. Converters draw waves from the exported screens' inline SVG; the loop check is replaced by the repo's tests and the 11-second motion test.
- `SCREEN-ROUTE-MAP.md` line 180 lists read paths from the original PC folder layout. In this repo they live under `docs/design/zen/` (`web/`, `mobile/`, `pack/`, `pack/screens/`).
