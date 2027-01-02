import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Ripple, Strip, Waterfall, Wave } from "../World";

test("the prints share no ids, labels or repeated paths", () => {
  const paths = new Set<string>();
  for (const [Print, count] of [[Wave, 89], [Waterfall, 67]] as const) {
    const html = renderToStaticMarkup(<Print className="scene" />);
    expect(html).toContain('viewBox="0 0 480 320"');
    expect(html).toContain('class="scene"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toMatch(/ id=|<title|<text|<image|#[\da-f]{3}/i);
    const segments = [...html.matchAll(/ d="([^"]+)"/g)];
    expect(segments).toHaveLength(count);
    for (const [, path] of segments) {
      expect(paths.has(path)).toBe(false);
      paths.add(path);
    }
  }
  const detail = renderToStaticMarkup(<Strip />);
  expect(detail).toContain('aria-hidden="true"');
  const sample = [...detail.matchAll(/ d="([^"]+)"/g)];
  expect(sample.length).toBeGreaterThan(0);
  expect(sample.length).toBeLessThan(89);
  for (const [, path] of sample) expect(paths.has(path)).toBe(true);
});

test("neither initial state sends a ripple", () => {
  for (const done of [false, true]) {
    expect(renderToStaticMarkup(<Ripple done={done} />)).toBe("");
  }
});
