# Tempo Flow — waves: style and rules (8 Nov 2026)

**Verdict:** Tempo has a family of three wave types, and every wave is drawn as **several overlapping layers**: never one flat blob. The big "overwhelm" set appears once per page, only where the spec says overwhelm. Calm ripples and low swell bands carry the water theme everywhere else. See `WAVES-sheet.png` for the pictures. The working SVG for all three is in `tempo-kit-svg.html` (copy it; don't redraw it).

(Amit, 8 Nov: "it needs multiple different waves… give it a style and rules.")

---

## The three wave types

### 1. Overwhelm set (the storm)
- **What it means:** too much at once. It goes with the `wobbly` metronome only.
- **Shape:** three waves, back to front:
  1. a **far swell** (light, `#9CB8D6` in A; 28% ink in B) with one small curl;
  2. a **middle curl** (`#5B7FA6`; 55% ink) with a paper-white crest line and 3 foam fingers;
  3. the **front wave** (`#1F3A5F`; 90% ink with the `tf-ink` brush edge) curling over, with a paper-white crest line, **8 foam fingers** (small curled hooks) along the lip, **9 spray dots** above it, and 3 speed lines across its face.
  - A thin water line runs along the bottom.
- **Entrance (marketing and onboarding only), plays once when 35% in view:**
  - far swell rises at 0 s;
  - middle curl at 0.25 s;
  - front wave at 0.5 s (each 1.7 s, small overshoot);
  - crest lines draw from 0.7–1.2 s;
  - foam fingers and spray pop one by one (75 ms apart);
  - speed lines draw last.
  - Then only the bottom water line drifts, slowly and unevenly (17 s).
- **In the app:** the same drawing, **still**, as a low band on the Next up card in overwhelm mode. It never animates inside the app.
- **Where:** the "Then the day piles up" story card, the overwhelm scene in onboarding step 1, and the still band on Today in overwhelm mode. **Nowhere else.**

### 2. Swell band (the sea at rest)
- **What it means:** depth and place. It's decoration, not a state.
- **Shape:** three low, gently curved bands (light → mid → deep) with one thin paper-white line on the top band. No curls, no foam.
- **Motion:** the top two bands drift sideways very slowly (19 s and 23 s, out of step). Off under reduced motion.
- **Where:** the bottom edge of the dark closing band, and the bottom of big marketing sections that need a horizon. Opacity 40–60%. Never behind text.

### 3. Ripples (calm water)
- **What it means:** steady, rested, nothing urgent.
- **Shape:** three thin wavy lines of falling length and opacity (55%, 40%, 30%).
- **Motion:** each line draws once in view (1.4 s, 0.3 s apart), then stays still.
- **Where:** under the `steady` and `resting` metronome cards, in empty states, and under the "all done" Today message.

---

## Rules

| # | Rule | Type |
|---|---|---|
| W1 | Every wave has **at least 3 layers** in different values (light, mid, deep), drawn back to front. A single-shape wave fails. | RULE |
| W2 | The overwhelm set appears **once per page**, and only with the `wobbly` state or an overwhelm moment in the spec. | RULE |
| W3 | Waves are **original drawings in the spirit** of Edo prints, never a copy of a museum print. No Fuji, no boats, no signature seal. | RULE (R9) |
| W4 | Nothing loops a beat. Entrances play once; only slow, uneven drift (≥ 17 s) may loop. Everything stops under reduced motion. | RULE (R1, R2) |
| W5 | Inside the app, waves are still. | RULE |
| W6 | Foam is paper colour (`#F7F3EA` A, `#FAF7F0` B). Spray dots get a thin outline in the front wave's colour so they show on light ground. | HEURISTIC |
| W7 | Waves sit at the **bottom edge** of their card or band, inside it, never hanging out below. | HEURISTIC |
| W8 | Text never sits on a wave. Leave at least 16 px above the highest crest. | RULE |
| W9 | Version B uses the same shapes in sumi ink (28% / 55% / 90%), and the front wave gets the brush edge (`tf-ink`). | HEURISTIC |
| W10 | Swell bands and ripples are decoration: never more than one swell band per section, and never the overwhelm set's colours at full strength. | HEURISTIC |

## What to check

- [ ] Count the layers in every wave: 3 or more
- [ ] The overwhelm set appears only where the spec says overwhelm
- [ ] The entrance happens in the right order (far → middle → front → crest → foam) and plays once
- [ ] In the app, the wave is still
- [ ] No text over a wave; the wave sits inside its card's bottom edge
- [ ] Reduced motion: all waves still and fully drawn
