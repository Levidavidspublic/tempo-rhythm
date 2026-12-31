import { expect, test } from "bun:test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { quickDay } from "../../apps/web/lib/projects/quickDay";

test("tomorrow follows the local calendar across midnight and clock changes", () => {
  const now = Date.parse("2026-03-08T07:30:00Z");
  for (const [zone, doOn] of [["America/Los_Angeles", "2026-03-08"], ["Asia/Jerusalem", "2026-03-09"]]) {
    expect(quickDay("Call the bank tomorrow", calendar(zone).date(now))).toEqual({ title: "Call the bank", doOn });
  }
  expect(quickDay("A tomorrow", "2026-11-01").doOn).toBe("2026-11-02");
  expect(quickDay("A tomorrow", "2026-12-31").doOn).toBe("2027-01-01");
});

test("only the final standalone word with a task before it is consumed", () => {
  const day = "2028-02-28";
  const mixed = "לקנות  A\u0301 (חלב) 42";
  expect(quickDay(mixed + "  ToMoRRow  ", day)).toEqual({ title: mixed, doOn: "2028-02-29" });
  for (const title of [mixed, "tomorrow", "Tomorrow morning", "byTomorrow", "read ‘tomorrow’"]) {
    expect(quickDay(title, day)).toEqual({ title, doOn: day });
  }
  for (const picked of [day, "2028-03-04", ""]) {
    expect(quickDay("Call tomorrow", day, picked)).toEqual({ title: "Call tomorrow", doOn: picked });
  }
});

test.each([
  "Email Dana about tomorrow",
  "Essay due tomorrow",
  "Call today & tomorrow",
  "Plan starting tomorrow",
  "Think of tomorrow",
  "No later than tomorrow",
  "Away since tomorrow",
  "Stay through tomorrow",
  "Call today + tomorrow",
  "Call today/ tomorrow",
  "תכנון לקראת tomorrow",
  "Call the day after tomorrow",
  "Get ready for tomorrow",
  "Finish by TOMORROW",
  "Wait until  tomorrow",
  "Send before tomorrow",
  "Today, not tomorrow",
  "Leave after tomorrow",
  "Hold till tomorrow",
  "Move to tomorrow",
  "Start from tomorrow",
  "Today or tomorrow",
  "Plan for today and tomorrow",
])("keeps the complete phrase on the current day: %s", (title) => {
  expect(quickDay(title, "2026-12-30")).toEqual({ title, doOn: "2026-12-30" });
});

test.each(["Call the bank", "Check in", "Look up", "Finish the draft", "Hand off"])(
  "schedules an ordinary task for tomorrow: %s", (title) => {
    expect(quickDay(title + " tomorrow", "2026-12-30")).toEqual({ title, doOn: "2026-12-31" });
  },
);
