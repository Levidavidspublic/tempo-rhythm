import { expect, spyOn, test } from "bun:test";
import { roomsApi } from "./api";

test("a broken list response does not look like a successful empty room list", async () => {
  const read = spyOn(globalThis, "fetch").mockResolvedValue(new Response("{"));
  try {
    await expect(roomsApi({ op: "list" })).rejects.toThrow();
  } finally {
    read.mockRestore();
  }
});
