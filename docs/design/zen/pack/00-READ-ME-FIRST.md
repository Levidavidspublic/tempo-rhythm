# Tempo Flow design pack — read me first (8 Nov 2026)

**Verdict:** this folder is everything Open Design needs to rebuild Tempo Flow in the Zen design as HTML. The landing is identical to the mockup, and all 82 app screens are specified one file each. Upload the whole folder to Open Design and paste the prompt from `OPEN-DESIGN-PROMPT.md`. The HTML that comes back is the baseline for the TypeScript/React conversion.

## What to use, in order

| # | File | What it is | Who uses it |
|---|---|---|---|
| 1 | `OPEN-DESIGN-PROMPT.md` | The prompt to paste (in a code block), plus what to check | You → Open Design |
| 2 | `PRD-TEMPO-FLOW-SCREENS.md` | What every screen needs: pipeline, access and pricing flow, release ladder, all 83 screens linked | Open Design, build agents |
| 3 | `RULES.md` | 14 RULES that never break, 12 HEURISTICS, the GUIDELINE numbers | Everyone; wins over all other files |
| 4 | `DESIGN.md` | The style guide in Open Design format (draft 3: new logo, scene motion, app-screen rules) | Open Design, build agents |
| 5 | `SCHEMA.md` + `tokens.json` + `screens.json` | Design tokens (3 themes), every screen's treatment, the mascot state model | Open Design, converter, build agents |
| 6 | `screens/*.md` (83) | One spec per screen: the 8 Nov design layer on top, the 2 Nov purpose, states and exact EN/HE strings underneath | Open Design |
| 7 | `VERIFICATION-LOOPS.md` + `verify/verify-polish.mjs` | The four polish loops and the automatic check script | Open Design, then build and review agents |
| 8 | `reference/` | The mockup as standalone HTML (motion works), full-page screenshots, logo SVGs | Open Design ("identical" target) |
| 9 | `examples/` | Front page, pricing, about, contact and the Hebrew hero as linked HTML, plus `00-EXAMPLES.md` (the depth recipe and flatness check) | Open Design (the depth target for every page) |
| — | `tokens.css` | The same tokens as CSS variables (`--tp-*`), ready for the app | Converter, build agents |

## The three things that changed today

1. **Logo:** a T-shaped metronome (`reference/tempo-logo-a.svg`, `-b`, `-ink`), always still.
2. **Motion:** every metronome card plays its scene when it scrolls into view, not on load; the overwhelm wave rises, crests and sprays; nothing loops a steady rhythm.
3. **Access:** a free beta request that you approve, or a $1 trial for instant access.

## What to check before you upload

- [ ] Open `reference/A-ukiyo-e-glass.html` in Chrome and scroll: this is exactly what the landing must look like.
- [ ] Skim `RULES.md`; change any HEURISTIC you disagree with before Open Design reads it.
- [ ] Answer the open questions at the end of `PRD-TEMPO-FLOW-SCREENS.md` where you can (theme, prices, converter name).

## Open questions (the big ones; full list in the PRD)

1. Which theme ships, A (blue and pink) or B (sumi-e)?
2. Prices after the $1 trial: $20 / $50 or $10 / $20 / $40?
3. Which tool does the HTML → TypeScript/React conversion?
