import { expect, mock, test } from "bun:test";
import { writeTimeBlock, type TimeBlockDetails } from "../../apps/web/lib/data/time-blocks/insforge-time-blocks";

const id = "5dc4b965-17ce-4ec2-901d-be7ff0b3be07";
const details: TimeBlockDetails = { title: "Focus", kind: "focus", startMinute: 600, durationMinutes: 30,
  startsAtMs: 1_800_000, endsAtMs: 3_600_000 };

test("create retry keeps the supplied id, local date and optional links without an owner parameter", async () => {
  const rpc = mock(async () => ({ data: id, error: null }));
  const intent = { action: "create" as const, id, localDate: "2026-12-05", taskId: "task", ...details };
  await writeTimeBlock(rpc, intent);
  await writeTimeBlock(rpc, intent);
  expect(rpc.mock.calls).toHaveLength(2);
  expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
  expect(rpc).toHaveBeenCalledWith("write_time_block", { p_action:"create", p_id:id, p_local_date:"2026-12-05",
    p_title:"Focus", p_kind:"focus", p_start_minute:600, p_duration_minutes:30, p_starts_at_ms:1800000,
    p_ends_at_ms:3600000, p_task_id:"task" });
});

test("editing, completing, undoing and removing send the version the user saw", async () => {
  const rpc = mock(async () => ({ data: id, error: null }));
  await writeTimeBlock(rpc, { action:"edit", id, version:10, ...details });
  expect(rpc).toHaveBeenLastCalledWith("write_time_block", expect.objectContaining({ p_expected_updated_at:10, p_action:"edit" }));
  for (const status of ["done", "planned"] as const) {
    await writeTimeBlock(rpc, { action:"status", id, version:11, status });
    expect(rpc).toHaveBeenLastCalledWith("write_time_block", {p_action:"status",p_id:id,p_expected_updated_at:11,p_status:status});
  }
  await writeTimeBlock(rpc, { action:"remove", id, version:12 });
  expect(rpc).toHaveBeenLastCalledWith("write_time_block", {p_action:"remove",p_id:id,p_expected_updated_at:12});
});

test("RPC failures and responses for a different block never confirm success", async () => {
  const intent = { action:"remove" as const, id, version:1 };
  for (const response of [{data:null,error:"permission denied"}, {data:"other",error:null}]) {
    await expect(writeTimeBlock(async () => response, intent)).rejects.toThrow("not confirmed");
  }
});

test("canonicalizes uppercase UUIDs and rejects malformed IDs before a write", async () => {
  const rpc = mock(async () => ({ data: id, error: null }));
  const intent = { action:"remove" as const, id:id.toUpperCase(), version:1 };
  expect(await writeTimeBlock(rpc, intent)).toBe(id);
  expect(rpc).toHaveBeenCalledWith("write_time_block", { p_action:"remove", p_id:id, p_expected_updated_at:1 });
  await expect(writeTimeBlock(rpc, { ...intent, id:"bad-id" })).rejects.toThrow("Invalid time block ID");
  expect(rpc).toHaveBeenCalledTimes(1);
});
