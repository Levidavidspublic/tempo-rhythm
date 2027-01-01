import { expect, test } from "bun:test";
import { restoredItems } from "./checklist";

test("a multiline selection retains item boundaries, but stale metadata never replaces edited words", () => {
  const items = ["Mint\nand basil", "Pack", "Pack"];
  const raw = JSON.stringify(items);
  expect(restoredItems(raw, items.join("\n"))).toEqual(items);
  expect(restoredItems(raw, "Edited")).toBeUndefined();
  expect(restoredItems("bad", "Edited")).toBeUndefined();
});
