import { expect, test } from "bun:test";
import { CHUNK_MAX_CHARS, chunkText } from "./chunk";

test("long sentences keep emoji intact across successive cuts", () => {
  const text = "a".repeat(CHUNK_MAX_CHARS - 1) + "😀" + "b".repeat(CHUNK_MAX_CHARS - 3) + "😀!";
  const chunks = chunkText(text);
  expect(chunks.join("")).toBe(text);
  for (const chunk of chunks) {
    expect(chunk.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
    expect(new TextDecoder().decode(new TextEncoder().encode(chunk))).toBe(chunk);
  }
});
