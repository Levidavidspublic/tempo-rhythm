import { expect, test } from "bun:test";
import { parseTempoBlocks } from "@tempo/utils";
import { planTime } from "../../calendar/schedule";
import { memoryStore } from "../../projects/store";
import { calendar } from "./dates";
import { markdownEdit, uniqueTaskIds } from "./markdown";

test("the plan zone must round-trip a proposed wall minute", () => {
  const plans = [{ localDate: "2026-11-01", timezone: "America/New_York" }];
  const utc = calendar("UTC");
  expect(planTime(utc, Date.parse("2026-11-01T05:30Z"), plans).conflict).toBe("America/New_York");
  expect(planTime(utc, Date.parse("2026-11-01T06:30Z"), plans).startMinute).toBe(90);
});

test("editing a completed practice task retains its completion date", async () => {
  const store = memoryStore.live("reader");
  memoryStore.task("book", { userId: "reader" });
  await store.saveTask("book", 1, { status: "done", completedAt: 123 });
  expect((await store.saveTask("book", 2, { title: "Read" })).completedAt).toBe(123);
});

test("the existing valid page header wins over an earlier duplicate ID", () => {
  const id = "blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6";
  const header = "blk_01K5F3Z8Q0A7M2N4P6R8T0V2X4";
  const fence = (block: object) => "```json tempo\n" + JSON.stringify({ v: 1, ...block }) + "\n```\n";
  const page = { type: "page-meta", data: { pageType: "plain", tags: [] } };
  const body = fence({ id, type: "task", data: { title: "Read", status: "now", order: 1, inelastic: false } })
    + fence({ ...page, id }) + fence({ ...page, id: header });
  const result = parseTempoBlocks(uniqueTaskIds(body));
  expect(result.flatMap(s => s.kind === "valid" ? [s.block.id] : [])).toEqual([id, header]);
  expect(result.some(s => s.kind === "broken")).toBe(false);
});

test("a CRLF closing fence leaves the next paragraph alone", () => {
  const code = "```text\r\nHello\r\n```\r";
  const body = code + "\n\r\nNext";
  expect(markdownEdit(body, body, body.length).parts).toEqual([code, "Next"]);
});
