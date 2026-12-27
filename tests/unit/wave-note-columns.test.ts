import { expect, test } from "bun:test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { readSplit } from "../../apps/web/lib/server/ops/flow/capture";

const context = { cal: calendar("UTC"), today: "2026-12-27", projects: [] };
const readNotes = (text: string, ...quotes: string[]) =>
  readSplit(JSON.stringify({ items: quotes.map(quote => ({ kind: "note", quote })) }), text, context);

test("only the outside of an unfinished column is trimmed", () => {
  const result = readNotes("Buy seeds,   pack  tools,,rake ;   ", "Buy seeds");
  expect(result.later).toEqual(["pack  tools,,rake"]);
  expect(result.items[0].payload.body).toBe("Buy seeds");
});

test("quotes preserve original text, case preference and spacing", () => {
  const note = "🌿\nWater\t the  “small” pots [3] + Sam’s tray\nBring soil";
  const result = readNotes(note, 'water the "small" pots [3] + Sam\'s tray', "Bring soil");
  expect(result.items.map(item => item.payload.body)).toEqual([
    "Water\t the  “small” pots [3] + Sam’s tray", "Bring soil",
  ]);
  expect(readNotes("POT\npot", "pot").items[0].payload.body).toBe("pot");
  expect(readNotes("pottery POT", "pot").items[0].payload.body).toBe("POT");
  expect(readNotes("Stone garden", "ſtone").items).toHaveLength(1);
  expect(readNotes("Stone garden", "ſtone")).toMatchObject({ modelFailed: true });
});

test("similar passages keep both complete original notes", () => {
  const rows = Array.from({ length: 330 }, (_, i) => "Row " + (i + 1) + " needs more compost");
  const shared = rows.join("\n");
  const first = shared + "\nCheck the east bed";
  const second = shared + "\nCheck the west bed";
  const text = first + "\n\n" + second;
  expect(text.length).toBeLessThanOrEqual(20_000);
  const result = readNotes(text, first, shared + "\nCheck the north bed", second);
  expect(result.items.map(item => item.payload.body)).toEqual([first, second]);
  expect(result.later).toEqual([]);
});
