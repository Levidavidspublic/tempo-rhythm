// Tests of the rooms area. Its wave 3 branch adds to this file.
import { expect, test } from "bun:test";
import { roomsReplies } from "../../apps/web/lib/ai/fakes/rooms";
import { rooms } from "../../apps/web/lib/server/ops/flow/rooms";

test("rooms sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await rooms({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_rooms", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(roomsReplies)) expect(key).toStartWith("tool:rooms-");
});
