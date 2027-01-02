import { expect, test } from "bun:test";
import { displayTitle, editedTitle, isolateRanges } from "./ranges";

for (const title of ["موعد", "פגישה"]) {
  test(title + " keeps both ends of every interval and submits the original words", () => {
    for (const range of ["11:45-13:30", "1–9", "29/12-31/12", "24/12/2026-26/12/2026", "1,000-2,000", "050-123-4567", "2026-12-29", "11.45-13.30", "١١:٤٥ - ١٣:٣٠"]) {
      const raw = title + " " + range;
      const view = title + " \u2066" + range + "\u2069";
      expect(displayTitle(raw)).toBe(view);
      expect(isolateRanges(view)).toBe(view);
      expect(editedTitle(raw, view + "!")).toBe(raw + "!");
      expect(editedTitle(view, view)).toBe(view);
    }
  });
}
test("a plain title is unchanged", () => {
  expect(displayTitle("Meeting 11:45-13:30")).toBe("Meeting 11:45-13:30");
});
