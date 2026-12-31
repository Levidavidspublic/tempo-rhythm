import { expect, test } from "bun:test";
import { calendar } from "../insforge/flow/dates";
import { overlapHint, retryTime, type Check } from "./overlap";
const cal = calendar("UTC");
const at = (time: string) => cal.at("2026-12-29",time);
const lunch = {id:"l", version:1,title:"Lunch",startsAtMs:at("12:00"), endsAtMs:at("13:00")};
test("an event inside lunch needs a full gap after adjacent commitments",()=>{
  const next = {...lunch,id:"n",startsAtMs:at("13:15"),endsAtMs:at("13:40")};
  expect(overlapHint(cal,[next,lunch],"",at("12:10"),at("12:35"))).toBe("25 minutes overlap with Lunch. Next free time 13:40.");
  expect(overlapHint(cal,[lunch],"l",at("12:10"),at("12:35"))).toBe("");
  expect(overlapHint(cal,[lunch],"",at("11:10"),at("12:00"))).toBe("");
  expect(overlapHint(cal,[lunch],"",at("11:10"),at("13:15"))).toContain("60 minutes overlap");
});

const start = Date.UTC(2030, 0, 1, 23, 45);
const next = start + 900000;
const overlap = { key: "block:id", start, end: start + 600000, nearest: next, hits: [], zone: "UTC" };
const input = { id: "id", version: 3 };

test("moving an item to the next day keeps duration and version", () => {
  expect(retryTime("move", input, { overlap }, next)).toEqual({
    ...input, startsAtMs: next, endsAtMs: next + 600000,
  });
  expect(retryTime("move", input, { overlap }, null)).toEqual(input);
});

test("a proposal changes only its time, keeping the task and the edited title", () => {
  const payload = { title: "Read a page", taskId: "task", durationMinutes: 10 };
  const result: Check = { overlap, payload };
  expect(retryTime("proposals.accept", input, result, next)).toEqual({
    ...input, payload: { ...payload, localDate: "2030-01-02", startMinute: 0,
      startsAtMs: next, endsAtMs: next + 600000 },
  });
  expect(retryTime("block_from_task", input, result, next)).toMatchObject({
    blockId: "id", date: "2030-01-02", startMinute: 0,
  });
});
