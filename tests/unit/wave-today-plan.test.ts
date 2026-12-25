import { expect, test } from "bun:test";
import { type Backend, type Row, uuid } from "../../apps/web/lib/insforge/flow/contract";
import { liveStore, memoryStore, plannedTasks } from "../../apps/web/lib/projects/store";

test("a new or changed task between reads never takes a missing or stale planned day", async () => {
  const uid = uuid();
  const a = uuid(), b = uuid();
  const snapshot = [a, b].map((_id) => ({ _id, updatedAt: 2 })) as Row<"tasks">[];
  memoryStore.task(a, { userId: uid, updatedAt: 1, doOn: "2026-12-26" });
  let calls = 0;
  const client = {
    async list() {
      calls++;
      if (calls === 2) {
        for (const id of [a, b]) memoryStore.task(id, { userId: uid, updatedAt: 2, dueAt: 12345, doOn: "2026-12-28" });
      }
      return snapshot;
    },
  } as unknown as Backend;
  const rows = await plannedTasks(client, uid, false, liveStore(uid, true));
  expect(rows.map(t => t.doOn)).toEqual(["2026-12-28", "2026-12-28"]);
  expect(rows.map(t => [t.updatedAt, t.dueAt])).toEqual([[2, 12345], [2, 12345]]);
  expect(calls).toBe(2);
  memoryStore.task(a, { updatedAt: 3 });
  await expect(plannedTasks(client, uid, false, liveStore(uid, true))).rejects.toMatchObject({ code: "stale" });
});
