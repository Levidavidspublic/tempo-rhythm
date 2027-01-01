import { expect, test } from "bun:test";
import { tempoWaveColorsDark as dark } from "../../packages/ui/src/theme/tokens";
import { styles, dashboardStyle } from "../../apps/web/lib/dashboards/styles";
import { templates } from "../../apps/web/lib/dashboards/words";
import { checked } from "../../apps/web/lib/dashboards/definition";

function luminance(hex: string) {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const [r, g, b] = [1, 3, 5].map((start) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("all text, action and focus colors contrast on both surfaces", () => {
  expect(Object.keys(styles)).toHaveLength(6);
  // Board overrides these four palettes. Night and arcade keep their base colors.
  const overrides = [
    { ...dark, wash: dark.accentWash },
    { ...dark, paper: dark.ground, wash: dark.cautionWash, accent: dark.caution },
    { ...dark, wash: dark.dangerWash, accent: dark.danger },
    { ...dark, paper: dark.sunken, wash: dark.ground, accent: dark.ink },
  ];
  // Checkbox outlines and focus use the text accent, so 4.5:1 also covers their 3:1 minimum.
  for (const { ink, accent, paper, wash } of [...Object.values(styles), ...overrides]) {
    for (const foreground of [ink, accent]) {
      for (const background of [paper, wash]) {
        const a = luminance(foreground), b = luminance(background);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

test("each preset keeps its blocks across style choices and unknown names", () => {
  expect(new Set(templates.map((d) => d.name)).size).toBe(12);
  for (const board of templates) {
    expect(checked(board)).toEqual(board);
    for (const [style, paint] of Object.entries(styles)) {
      const layout = { ...board, style };
      expect(dashboardStyle(layout)).toBe(paint);
      expect(layout.blocks).toBe(board.blocks);
    }
  }
  for (const style of [undefined, "constructor", "__proto__", "missing", null])
    expect(dashboardStyle({ style })).toBe(styles.indigo);
});

test("unknown styles cannot be silently saved as indigo", () => {
  for (const style of ["missing", "__proto__", "constructor", ""])
    expect(checked({ ...templates[0], style })).toBeNull();
});
