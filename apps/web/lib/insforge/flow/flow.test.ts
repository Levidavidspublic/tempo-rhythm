import { expect, test } from "bun:test";
import { parseTempoBlocks, projectPageText } from "@tempo/utils";
import { newTaskBlock, tempoFence } from "@/lib/editor/markdown-model";
import { fail, uuid } from "./contract";
import { calendar, isoMonday, shift, week } from "./dates";
import { independent, toggleBlock } from "./markdown";
import { operations, type Undo } from "./operations";
import { practice } from "./practice";

function setup() {
  const { account, client, signOut } = practice();
  const uid = account.user.id;
  const undo: Undo[] = [];
  const ops = operations(client, uid, (u) => undo.push(u));
  return { ops, uid, client, undo, signOut };
}
test("explicit practice starts empty, preserves order, rejects a changed retry atomically", async () => {
  const { uid, client } = setup();
  expect(await client.list(uid, "tasks")).toEqual([]);
  const rows = ["משימה", "English"].map((title) => ({ id: uuid(), title, dueAt: Date.now() }));
  const ids = rows.map((r) => r.id);
  expect(await client.addPlan(uid, rows)).toEqual(ids);
  expect(await client.addPlan(uid, rows)).toEqual(ids);
  await expect(
    client.addPlan(uid, [
      { ...rows[0], id: uuid() },
      { ...rows[1], title: "changed" },
    ])
  ).rejects.toMatchObject({ code: "conflict" });
  await expect(client.addPlan(uid, [])).rejects.toMatchObject({ code: "validation" });
  expect((await client.list(uid, "tasks")).map((r) => r._id)).toEqual(ids);
});
test("reject a second owner, closed session, and all practice admin actions", async () => {
  const { uid, client, signOut } = setup();
  await expect(client.list(uuid(), "tasks")).rejects.toMatchObject({ code: "forbidden" });
  await expect(client.create(uuid(), "goals", { title: "Other" })).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(client.approvals(uid)).rejects.toMatchObject({ code: "forbidden" });
  await expect(client.decideApproval(uid, uuid(), "approved")).rejects.toMatchObject({
    code: "forbidden",
  });
  signOut();
  await expect(client.account()).rejects.toMatchObject({ code: "session" });
  await expect(client.list(uid, "tasks")).rejects.toMatchObject({ code: "session" });
});
test("tick / guarded undo / archive / restore keep the same ID", async () => {
  const { uid, client, ops, undo } = setup();
  const id = await ops.create("tasks", { title: "a", status: "todo", priority: "medium" });
  const task = async () => (await client.list(uid, "tasks"))[0];
  await ops.tick(await task());
  expect((await task()).completedAt).toBeNumber();
  await undo[0].restore();
  expect((await task()).completedAt).toBeNull();
  await ops.tick(await task());
  await ops.update("tasks", id, { description: "new" });
  await expect(undo[1].restore()).rejects.toMatchObject({ code: "stale" });
  await ops.remove("tasks", id);
  expect(await task()).toBeUndefined();
  await undo[2].restore();
  expect((await task())._id).toBe(id);
  await expect(undo[2].restore()).rejects.toMatchObject({ code: "missing" });
});
test("stale block update cannot undo a later change", async () => {
  const { uid, client } = setup();
  const id = uuid(),
    day = "2026-12-15",
    startsAtMs = calendar("UTC").at(day);
  await client.writeTimeBlock(uid, {
    id,
    action: "create",
    localDate: day,
    title: "Block",
    kind: "focus",
    startMinute: 0,
    durationMinutes: 5,
    startsAtMs,
    endsAtMs: startsAtMs + 300000,
  });
  const version = (await client.list(uid, "time_blocks"))[0].updatedAt;
  await client.writeTimeBlock(uid, { id, version, action: "status", status: "done" });
  await expect(client.writeTimeBlock(uid, { id, version, action: "remove" })).rejects.toMatchObject(
    { code: "stale" }
  );
  expect((await client.list(uid, "time_blocks"))[0].status).toBe("done");
});
test("reconcile an unconfirmed insert under its ID, never replay a generated ID", async () => {
  const { uid, client } = setup();
  let inserts = 0;
  const ops = operations(
    {
      ...client,
      async create(owner, key, input) {
        inserts++;
        await client.create(owner, key, input);
        return fail("unconfirmed");
      },
    },
    uid,
    () => {}
  );
  const id = uuid();
  expect(await ops.create("notes", { title: "n", body: "b" }, id)).toBe(id);
  await expect(ops.create("goals", { title: "g" })).rejects.toMatchObject({ code: "unconfirmed" });
  expect(inserts).toBe(2);
});
test("unique dates, links, and a restored nag is paused", async () => {
  const { ops, undo, client, uid } = setup();
  const daily = { pageType: "daily" as const, title: "day", date: "2026-12-15", body: "" };
  await ops.create("notes", daily);
  await expect(ops.create("notes", daily)).rejects.toMatchObject({ code: "conflict" });
  await expect(
    ops.create("day_plans", { status: "draft", localDate: daily.date, topTaskIds: [uuid()] })
  ).rejects.toMatchObject({ code: "missing" });
  const id = await ops.create("nags", {
    label: "read",
    enabled: true,
    phrases: [{ id: uuid(), text: "my words", status: "accepted", source: "user" }],
  });
  await ops.remove("nags", id);
  await undo[0].restore();
  expect((await client.list(uid, "nags"))[0].enabled).toBe(false);
});
test("ISO weeks, local midnight and DST gaps use calendar boundaries", () => {
  expect(isoMonday("2026-W01")).toBe("2025-12-29");
  expect(isoMonday("2025-W53")).toBeNull();
  expect(week("2026-01-01", 6)).toBe("2025-12-27");
  const ny = calendar("America/New_York"),
    jerusalem = calendar("Asia/Jerusalem");
  expect(jerusalem.date(Date.parse("2026-12-15T22:00:00Z"))).toBe("2026-12-16");
  expect(ny.at("2026-03-09") - ny.at("2026-03-08")).toBe(23 * 3600000);
  expect(ny.at("2026-11-02") - ny.at("2026-11-01")).toBe(25 * 3600000);
  expect(() => ny.at("2026-03-08", "02:30")).toThrow();
  const day = "2026-12-15",
    event = { _id: uuid(), createdAt: 0, updatedAt: 0, title: "Event", startsAtMs: ny.at(day) };
  expect(ny.intersects(event, day)).toBe(true);
  expect(ny.intersects(event, shift(day, -1))).toBe(false);
  expect(
    ny.intersects({ ...event, startsAtMs: ny.at(shift(day, -1)), endsAtMs: ny.at(day) }, day)
  ).toBe(false);
});
test("inline edits preserve malformed fences, avoid leaking JSON and rekey template copies", () => {
  const block = newTaskBlock("hello שלום");
  const broken = "```json tempo\n{bad}\n```\n";
  const body = `שלום\n${tempoFence(block)}${broken}`;
  const result = toggleBlock(body, block.id);
  expect(result.endsWith(broken)).toBe(true);
  expect(projectPageText(result).searchText).toContain("hello שלום");
  expect(projectPageText(result).searchText).not.toContain("bad");
  const copy = parseTempoBlocks(independent(result)).find((s) => s.kind === "valid");
  expect(copy?.block.id).not.toEqual(block.id);
  expect(() => toggleBlock(body, "absent")).toThrow();
});

test("restored sessions reject account swaps and strip restricted projections", async () => {
  const { restoreAccount } = await import("./adapter");
  const { client, account } = practice();
  const facade = {
    ...client,
    signOut: async () => {},
    restore: async () => ({ status: "approved" as const, client, account }),
  };
  await expect(restoreAccount(facade, uuid())).rejects.toMatchObject({ code: "session" });
  const session = await restoreAccount(facade, account.user.id);
  expect(session.status).toBe("approved");
  if (account.access) account.access.status = "revoked";
  account.premium = true;
  expect(await restoreAccount(facade, account.user.id)).toEqual({
    status: "restricted",
    account: { ...account, premium: false, profile: null },
  });
});

test("a committed toggle still succeeds when its Undo read fails", async () => {
  const { uid, client, ops, undo } = setup();
  await ops.create("tasks", { title: "Read", status: "todo", priority: "medium" });
  const { list } = client;
  const [task] = await list(uid, "tasks");
  client.list = async () => fail("unavailable");
  await ops.tick(task);
  expect(undo).toHaveLength(0);
  expect((await list(uid, "tasks"))[0].status).toBe("done");
});

test("an earlier Undo cannot restore the next deletion", async () => {
  const { uid, client, ops, undo } = setup();
  const id = await ops.create("tasks", { title: "Read", status: "todo", priority: "medium" });
  await ops.remove("tasks", id);
  await undo[0].restore();
  await ops.remove("tasks", id);
  await expect(undo[0].restore()).rejects.toMatchObject({ code: "stale" });
  expect(await client.list(uid, "tasks")).toHaveLength(0);
  await undo[1].restore();
  expect(await client.list(uid, "tasks")).toHaveLength(1);
});
