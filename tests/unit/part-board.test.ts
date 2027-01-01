import { expect, test } from "bun:test";
import { draw, example, lesson, render } from "../../apps/web/lib/parts/board/model";
import { blank, notebook } from "../../apps/web/lib/parts/board/pages";
import { pdf } from "../../apps/web/lib/parts/board/export";

test("readable marks and a bounded function plot", () => {
  for (const item of [
    ...lesson,
    ...[
      { kind: "numberLine", start: -2, end: 3 },
      { kind: "graph", a: 1, b: 0, c: 1 },
      { kind: "table", rows: [["days", "שנה"]] },
      { kind: "arrow", width: 50, height: 12 },
      { kind: "ideas", labels: ["water", "rain"] },
      { kind: "timeline", labels: ["now", "later"] },
    ].map((d) => ({ ...d, x: 0, y: 0 })),
  ]) {
    const { strokes, name } = render(draw(item));
    expect(strokes.length).toBeGreaterThan(0);
    expect(name.length).toBeGreaterThan(0);
  }
  expect(render(lesson[4]).name).toBe("1 over 2");
  expect(example.explain("What?", [lesson[4]])).toContain("2 equal parts");
});
test("reject malformed marks and extra instructions", () => {
  for (const d of [
    null,
    {},
    { kind: "text", text: "   " },
    { kind: "graph", fn: "code" },
    { kind: "table", rows: [["a"], []] },
    {
      kind: "line",
      points: [
        [0, 1],
        [0, Infinity],
      ],
    },
    { kind: "fraction", top: 2, bottom: 0 },
    { ...lesson[1], url: "other" },
    { ...lesson[2], x: NaN },
  ]) {
    expect(() => draw({ x: 1, y: 2, ...d })).toThrow();
  }
});
test("words and 300 marks survive reload, copy and competing tabs without crossing people", () => {
  const data = new Map<string, string>();
  const store = {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i],
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  } as unknown as Storage;
  const a = notebook(store, "one"),
    b = notebook(store, "one");
  const page = { ...blank(), note: "שלום", items: Array.from({ length: 300 }, () => lesson[0]) };
  a.save(page);
  expect(notebook(store, "one").read()).toEqual(page);
  expect(notebook(store, "two").read()).toEqual(blank());
  b.save({ ...page, note: "new" });
  expect(a.read("1").note).toBe("שלום");
  expect(a.read("2").note).toBe("new");
  a.save(page, true);
  expect(a.list()).toEqual(["1", "2", "3"]);
});
test("PDF byte offsets point at the objects", async () => {
  const bytes = new Uint8Array(
    await pdf(new Uint8Array([255, 216, 255, 217]), 320, 480).arrayBuffer(),
  );
  const src = new TextDecoder("latin1").decode(bytes);
  const start = Number(src.split("startxref\n")[1].split("\n")[0]);
  expect(src.slice(start, start + 4)).toBe("xref");
  src
    .slice(start)
    .split("\n")
    .slice(3, 8)
    .forEach((line, i) =>
      expect(src.slice(Number(line.slice(0, 10)))).toStartWith(i + 1 + " 0 obj"),
    );
});

test("board and export wrap words but split long runs by code point", () => {
  const lines = (text: string) =>
    render({ kind: "text", x: 0, y: 0, text }).strokes.map(s => "text" in s && s.text);
  expect(lines("Water turns into vapor when heated")).toEqual(["Water turns into vapor", "when heated"]);
  expect(lines("🌱".repeat(25))).toEqual(["🌱".repeat(24), "🌱"]);
});
