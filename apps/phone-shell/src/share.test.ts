import { describe, expect, test } from "bun:test";
import { captureSelector, openShare } from "./share";

describe("share", () => {
  test("opens capture with the shared words and does not save", () => {
    expect(openShare({ text: "Buy milk" })).toEqual({
      path: "/brain-dump",
      fill: "Buy milk",
      save: false,
    });
    expect(openShare({ url: "https://example.com/a" })?.fill).toBe("https://example.com/a");
    expect(openShare({ fileName: "note.png", mime: "image/png" })?.fill).toBe("Picture: note.png");
    expect(openShare({})).toBeNull();
    expect(captureSelector()).toBe(".capture textarea");
  });
});
