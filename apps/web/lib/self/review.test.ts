import { expect, test } from "bun:test";
import { reviewMemories, reviewWords } from "./review";
import { MAX_FACT, MAX_MEANING } from "./split";
import { zip } from "./invented-person.fixture";
import { unzip } from "./zip";

test("memories count emoji once at the limit", () => {
  const fact = "A" + "😀".repeat(MAX_FACT - 1);
  expect(reviewMemories(fact, "other")[0]?.fits).toBe(true);
  expect(reviewMemories(fact + "x", "other")[0]?.note).toBe("too long");
});

test("meanings count emoji once at the limit", () => {
  const meaning = "😀".repeat(MAX_MEANING);
  expect(reviewWords("dock = " + meaning, "other")[0]?.fits).toBe(true);
  expect(reviewWords("dock = " + meaning + "x", "other")[0]?.note).toBe("too long");
});

test("empty quoted meanings stay unticked beside valid words", () => {
  const [empty, valid] = reviewWords('dock = ""\nboat = skiff', "other");
  expect(empty).toMatchObject({ fits: false, selected: false });
  expect(valid).toMatchObject({ fits: true, selected: true });
});

test("a signature inside a ZIP comment leaves the same notes", async () => {
  const plain = await zip({ "one.md": "one" });
  const expected = await unzip(plain);
  const bytes = new Uint8Array(plain.length + 22);
  bytes.set(plain);
  bytes[plain.length - 2] = 22;
  bytes.fill(120, plain.length);
  bytes.set([80, 75, 5, 6], plain.length);
  expect(await unzip(bytes)).toEqual(expected);
});

test("an empty ZIP has no notes", async () => {
  const empty = new Uint8Array(22);
  empty.set([80, 75, 5, 6]);
  await expect(unzip(empty)).rejects.toThrow("There is no .md or .txt file");
});
