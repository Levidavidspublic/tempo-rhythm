import { expect, test } from "bun:test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { readSplit } from "../../apps/web/lib/server/ops/flow/capture";

const context = { cal: calendar("UTC"), today: "2026-12-27", projects: [] };
const rows = Array.from({ length: 21 }, (_, i) => ({
  quote: "Water bed " + (i + 1), project: "Garden " + (i + 1), confidence: 1,
}));
const text = rows.map(row => row.quote + ", " + row.project).join("\n");
const read = (items: unknown[], source = text, room = 20) =>
  readSplit(JSON.stringify({ items }), source, context, room);

test("twenty tasks can each name a different project", () => {
  const result = read(rows.slice(0, 20));
  expect(result.items.map(item => item.payload.projectName)).toEqual(rows.slice(0, 20).map(row => row.project));
  expect(result.later.join(" ")).toContain("Water bed 21");
});

test("unsure items count toward the twenty suggestions, and their words remain", () => {
  const result = read([{ ...rows[0], confidence: 0.2 }, ...rows.slice(1)]);
  expect(result.items).toHaveLength(19);
  expect(result.later.join(" ")).toContain("Water bed 1");
  expect(result.later.join(" ")).toContain("Garden 21");
  expect(read(rows, text, 30).items).toHaveLength(20);
});

test("alternate spacing shares places without merging repeated lines", () => {
  const items = [" Label pots", "Label\tpots ", "Label  pots"].map(quote => ({ quote, kind: "note" }));
  const note = "Label\t pots";
  expect(read(items, note).items.map(item => item.payload.body)).toEqual([note]);
  const twice = note + "\n" + note;
  expect(read(items, twice).later).toEqual([note]);
  const tasks = items.map(({ quote }) => ({ quote, title: "Label pots" }));
  expect(read(tasks, twice).items.map(item => item.title)).toEqual(["Label pots", "Label pots"]);
});

test("a long note keeps original offsets across punctuation and line breaks", () => {
  const note = Array.from({ length: 240 }, (_, i) => "🌱 Bed " + i + " —  label the “green” tray").join("\n");
  const quote = note.replace(/\s+/g, " ").replace(/[“”]/g, '"');
  const result = read([{ quote, kind: "note" }], "Supplies\n" + note + "\nFinish");
  expect(result.items[0].payload.body).toBe(note);
  expect(result.later).toEqual(["Supplies", "Finish"]);
});

test("a changed symbol in a task title keeps the original quote", () => {
  for (const [amount, changed] of [["€30", "$30"], ["30%", "30"], ["30", "£30"], ["-30", "30"]]) {
    const quote = "Pay Alice " + amount;
    const result = read([{ quote, title: "Pay Alice " + changed }], quote);
    expect(result.items[0].payload.description).toBe(quote);
  }
});
