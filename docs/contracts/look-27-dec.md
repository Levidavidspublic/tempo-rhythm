# The look: white and indigo, and less like a web page

Approved on 27 December 2026. It replaces every older colour rule (cream, parchment, orange, terracotta, the vermilion seal). It is row 23, second part. Everything else in [week-28-dec.md](week-28-dec.md) stays.

The feeling: old Japanese wave and waterfall prints. **Only our own drawings.** Never a trace or a copy of a known print, and never another product's picture.

## 1. The values

Every colour comes from a `--tp-*` name. No screen, area style, drawing or test writes a colour itself.

| Name | Day | Night |
|---|---|---|
| ground | #F3F8FC | #0A182B |
| paper | #FFFFFF | #12263F |
| sunken | #E3EDF6 | #071220 |
| hover | #E8F1F9 | #1A3352 |
| ink | #10233F | #EAF3FB |
| ink-muted | #3F5877 | #A9C3DD |
| ink-subtle | #4F6886 | #93AEC9 |
| line | #D3E0EC | #27436A |
| line-strong | #A9BFD5 | #3F6190 |
| line-control | #6481A0 | #6F93BC |
| accent | #1F4E8C | #9CC8EE |
| on-accent | #FFFFFF | #0A182B |
| accent-wash | #DCEAF5 | #1B3A5F |
| done, on its wash | #2A6650 on #DFEFE9 | #8FD0B5 on #12362F |
| info, on its wash | #2A5F96 on #DCEAF5 | #9CC8EE on #1B3A5F |
| caution, on its wash | #735200 on #F5EDD2 | #E3C56B on #33301A |
| danger, on its wash | #A3262E on #F8E1E3 | #F2A0A6 on #3E1F2B |

For drawings only, never behind small text: foam #FFFFFF, mist #DCEAF5, water #5C97CC, wave #2F6CAB, indigo #1F4E8C, deep #163A6B.

Measured by the lead: the lowest text contrast is 4.68 to 1 (ink-subtle on accent-wash, day), the lowest control outline 3.3 to 1 (day, on accent-wash). On accent-wash use ink or ink-muted for small text.

- **Four layers:** desk #E3EDF6, sheet #F3F8FC, card #FFFFFF, and what floats is white with a cool shadow. By night: sunken, ground, paper, and paper with a deeper shadow.
- **Shadows** are tinted with #10233F, never brown or black.
- **The brand mark** is indigo on white. **Red is only for danger.**

## 2. The sentence every surface follows

**White rice paper and clear water, light from the upper left.**

## 3. Less like a web page

In order of effect:

1. **One hero.** The main thing takes more than half of the first view. On Today: the one next step, over the water. On the Coach: the talk.
2. **One step for each screen.** A form becomes one question, a few things to tap, one button.
3. **No outlines.** A surface has a white, slightly see-through body, a one-pixel line of light on its top edge, one wide soft shadow and one close shadow in #10233F at low strength, and the drawing shines through behind it. A browser without blur gets a solid colour. The visible keyboard focus always stays, and a text field can always be told from the paper around it (3 to 1).
4. **Rounding with a system.** Buttons and chips are pills. Cards have 28 to 40 pixels. An inner corner is smaller than the outer one. A message has one small corner, on the side of the speaker.
5. **One lit button on a screen,** in indigo, with a light top edge and its own soft shadow. All others are quiet.
6. **Real differences in size.** One big title, one normal, one small.
7. **The menu floats** as a pill a little above the edge, with the chosen place lit.
8. **Reading.** Nothing under 17 pixels. Reading text is 19 on 30, left-aligned, at most 60 characters in a line. Touch places are 48 pixels, the main button 60. Contrast is measured on the brightest place behind the words. This replaces every older size rule.
9. **With reduced motion everything stands still.**

What makes the world:

- **Our own drawings.** One waterfall and one wave, vector pictures with bold outlines and flat steps of blue. Small pieces on empty, loading and error screens.
- **Material.** A very fine paper grain and a soft step of blue from top to bottom on the desk.
- **The day is a stream.** Time runs down like water, a block floats on it, now is a line of foam. The hour and the title stay readable, and it reads right without the drawing.
- **Movement, once and short.** A finished task sends one ripple. A sheet slides up from below. Nothing repeats in a rhythm.
- **Own icons and own controls everywhere.** No plain browser control is left.

## 4. Order

1. The values only (crew B, `crew-b/colours`). They are approved and go in now, in front of every other look branch.
2. **Draw first.** Today, Coach and the front page as plain pages at 390 and 1440, day and night, rendered to pictures, with our own waterfall and wave. Before drawing, look at the real screen and name what is blocky: outlines around boxes, boxes stacked like a form, facts in a table, everything the same size, square corners, large empty white.
3. **Nothing of section 3 goes into the app before the drawings are approved.**
4. Then the rules go into `docs/design/zen/DESIGN.md`, the shared parts are built once, and after that the **layout** of each screen changes too. New buttons on the old layout are not enough.
5. Another agent puts each finished screen beside its drawing, both as pictures, and lists every difference. Look by name for: the hero shrank, a picture ends in a hard line, the lit place went dull, facts back in a table, a box inside a box, an outline came back.

**Done when** the list of differences is empty.
