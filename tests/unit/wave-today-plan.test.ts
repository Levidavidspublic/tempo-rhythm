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

test("a slow or refused planning read never returns the snapshot alone", async () => {
  const uid = uuid(), id = uuid();
  const client = { list: async () => [{ _id: id, updatedAt: 1 }] } as unknown as Backend;
  const store = liveStore(uid, true);
  memoryStore.task(id, { userId: uid, updatedAt: 1, doOn: "2026-12-28" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let drawn = false;
  const result = plannedTasks(client, uid, false, {
    async tasks() { await held; return store.tasks(); },
  }).then(rows => { drawn = true; return rows; });
  await Bun.sleep(0);
  expect(drawn).toBe(false);
  release();
  expect((await result)[0].doOn).toBe("2026-12-28");
  await expect(plannedTasks(client, uid, false, {
    async tasks() { throw new Error("read refused"); },
  })).rejects.toThrow("read refused");
});
