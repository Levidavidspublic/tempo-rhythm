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
