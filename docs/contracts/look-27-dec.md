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

## 2. Less like a web page

1. **Our own drawn world.** One waterfall and one wave, vector pictures with bold outlines and flat steps of blue. A calm strip at the top of Today, Coach, Study (when it exists) and the front page. Small pieces on empty, loading and error screens. The strip never pushes the first thing to do out of view.
2. **Material.** A very fine paper grain. A soft step of blue from top to bottom on the desk. No box inside a box. Space and type instead of outlines. At most one outline in view on a phone screen: buttons are filled or plain, a text field is the one that may have it. The visible keyboard focus always stays.
3. **The day is a stream.** Time runs down like water, a block floats on it, now is a line of foam. The hour and the title stay readable, and it also reads right without the drawing.
4. **Movement, once and short.** A finished task sends one ripple. A sheet slides up from below. Nothing repeats in a rhythm. With reduced motion everything stands still.
5. **Own icons and own controls everywhere.** No plain browser control is left.

## 3. Order

1. Values only (crew B, `crew-b/colours`). It goes in front of every other look branch.
2. The drawings and the material as shared parts (crew B, `crew-b/world`): the lead sees them as pictures before they go on a screen.
3. **Today and Coach (crew A) and the front page (crew B) first.** Pictures before and after, 390 and 1280, day and night. They are shown before the rest follows.
4. Then all other screens, each by the crew that has its row.

**Done when:** a second agent that did not build it counts "still looks like HTML" on every picture, and the count is 0.
