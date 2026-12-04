# Tempo Flow — polish verification loops (draft 1, 8 Nov 2026)

**Verdict:** every screen goes round four loops until it passes, both in Open Design (HTML) and again after the HTML is converted to TypeScript/React. Loop 1 is a script; loops 2–4 are looking and comparing. A screen is "done" only when all four pass in the same round. If a screen fails the same loop three rounds in a row, stop, write down why, and flag it for Amit instead of guessing.

Where to run: Open Design runs loops 1–4 on its own HTML after each batch (the prompt tells it to). The build agent runs them again on the converted React pages (preview URL). A different agent or model does the final check of each batch: the one that built a screen does not grade it (Amit's build/review split).

---

## Loop 1 — automatic checks (script, ~1 minute per page)

```
bun verify/verify-polish.mjs path/to/screen.html          # or a preview URL
```

It loads each page at 1280 and 390, scrolls through so in-view scenes fire, waits for them to finish, then reloads with reduced motion. Checks:

| Check | Rule | Pass |
|---|---|---|
| No page errors | — | zero JavaScript errors |
| No looping rhythm | R1 | no infinite animation shorter than 11 s |
| Reduced motion stops everything | R2 | zero running animations |
| Nothing scrolls sideways | — | page width = viewport at 390 |
| Text floor | R13 | no visible text under 13 px |
| Contrast (computed colours) | R3 | ≥ 4.5 body, ≥ 3 large (WARN only: text on SVG brush shapes or images needs Loop 3) |
| Banned words, EN and HE | R5 | none (the honesty strip's quoted “overdue” is allowed) |
| No password fields | R10 | none |
| No JSON on screen | R11 | none |

Calibrated on the reference pages (8 Nov): both versions pass. It caught three 12 px labels in the mockup's hero cards, now fixed to 13 px. Known false positive: Version B's white-on-vermilion stamps WARN because the script can't see the SVG behind them; measured by hand at 6.5:1.

## Loop 2 — the spec check (read, per screen)

Open the screen's file in `screens/` side by side with the result:
- [ ] Every component named in the spec is there, and nothing extra.
- [ ] Every state in the states table is drawn (default, loading, empty, error, offline, success, disabled, plus the extras).
- [ ] Every string matches the strings table word for word, EN and HE. The 8 Nov design layer wins where it changes a string.
- [ ] The "At a glance" row is respected: the right surface, motion level, mascot use, wave yes/no, watercolour yes/no.
- [ ] Anything unclear is labelled OPEN, not invented.

## Loop 3 — the style-guide check (look, per screen)

Against `DESIGN.md` and `RULES.md`:
- [ ] Tokens only: colours, type sizes, spacing, radius and shadows all come from `tokens.json`.
- [ ] One main button (indigo in A, vermilion in B); everything else is an outline or a link.
- [ ] Headers share one style and subheaders share one style (H12).
- [ ] Glass only on floating chrome, always over something, with a solid fallback.
- [ ] Watercolour only where allowed (H5); the wave only for overwhelm (H4).
- [ ] The mascot is used per `SCHEMA.md` §3: the state always has its word; it never swings inside the app.
- [ ] The logo is the still T-metronome at the right size.
- [ ] Depth reads in planes (glass over washes, real shadows), not flat cards on nothing.
- [ ] Text on images or SVG shapes is measured by hand (eyedropper) and meets R3.
- [ ] Hebrew: the layout mirrors; numbers, times and emails stay LTR; plural address.

## Loop 4 — the polish pass (feel, per batch)

Click through the batch at 390 and 1280 as a first-time user would, with sound off and read-aloud on:
- [ ] Every interaction answers within 250 ms in the app (≤ 600 ms reveals on marketing pages).
- [ ] Nothing jumps: no layout shift when fonts or data load (CLS ≤ 0.1).
- [ ] Focus moves sensibly, is always visible, and is never hidden by sticky chrome. Everything is reachable by keyboard.
- [ ] Read-aloud reads real text in a sensible order; no text is baked into images.
- [ ] Empty, error and offline states are kind and offer one next step.
- [ ] Nothing feels "AI-made": no generic gradients, no stock 3D blobs, no emoji decoration, no random accent colours.
- [ ] Coming soon only: identical to the reference (see `screens/public-coming-soon.md` › How "identical" is checked).

---

## The loop, as steps

1. Build or convert the batch.
2. Run Loop 1 on every page. Fix every FAIL. Re-run until clean.
3. Run Loops 2 and 3 per screen. Fix, then go back to step 2 (a fix can break something the script checks).
4. Run Loop 4 on the whole batch. Fix, then go back to step 2.
5. A second agent repeats Loops 1–4 on the batch. Its findings go back to step 2.
6. Done when one full round finds nothing. Write a short hand-back: what changed, what is still OPEN, and anything that failed three rounds.

## What to check (tick when the loops themselves are set up)

- [ ] `verify/verify-polish.mjs` runs in the repo (`bun add -d playwright`, then `bunx playwright install chromium`)
- [ ] It passes on `reference/` before you trust it on new pages
- [ ] The second-agent review is a different model from the builder
- [ ] Each batch's hand-back lists OPEN items by screen file name

## Open questions

1. Should Loop 1 run in CI on every preview deploy, so a failed RULE blocks the merge?
2. Is "three failed rounds → flag Amit" the right stop point?
