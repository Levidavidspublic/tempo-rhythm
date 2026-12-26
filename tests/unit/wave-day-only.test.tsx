// A task that was given only a day keeps that day, without an hour, in every time zone.
// The database side is in insforge/tests/tasks-due-day.sql and .sh.
import { describe, expect, test } from "bun:test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { operations, type Undo } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { dateWords, dayLists, taskDay, weekGroups } from "../../apps/web/lib/projects/board";
import { memoryStore, saveTask } from "../../apps/web/lib/projects/store";
import { sameCaptureThing } from "../../apps/web/lib/server/ops/flow/capture";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";
import { words } from "../../apps/web/lib/time/words";
import { planRow, writable } from "../../packages/utils/src/tempo-schemas";

const berlin = calendar("Europe/Berlin");
const readers = ["Asia/Jerusalem", "America/Los_Angeles", "UTC", "Europe/Berlin", "Pacific/Kiritimati"];
const hour = /\d{1,2}:\d{2}|\b[AP]M\b/i;
const ID = "10000000-0000-4000-8000-000000000001";
/** What a screen in Berlin saves for a day. Written by hand, so the old code can run these tests too. */
const saved = (day: string) => ({ dueAt: berlin.startOfDay(day), dueOn: day });

describe("saved in Berlin with only a day", () => {
  // Berlin and Jerusalem change on 25 October 2026, Los Angeles on 1 November, Berlin again on 28 March 2027.
  for (const day of ["2026-10-24", "2026-10-25", "2026-10-26", "2026-11-01", "2026-11-02", "2026-12-29", "2027-03-28"])
    test(`${day} is that day, without an hour, in every zone`, () => {
      for (const zone of readers) {
        const cal = calendar(zone);
        const task = { doOn: null, ...saved(day) };
        const on = (today: string) => dateWords({ ...task, today, cal, compact: "list" });
        expect(on(day), zone).toBe("by today");
        expect(on(shift(day, -1)), zone).toBe("by tomorrow");
        expect(on(shift(day, 1)), zone).toBe("by yesterday");
        expect(on(shift(day, -20)), zone).not.toMatch(hour);
        expect(taskDay(task, day, cal), zone).toEqual({ day, bucket: "today" });
        expect(taskDay(task, shift(day, 1), cal).bucket, zone).toBe("left");
        expect(taskDay(task, shift(day, -1), cal).bucket, zone).toBe("future");
        expect(dayLists([task], day, cal).current, zone).toHaveLength(1);
        expect(weekGroups([{ id: "a", ...task }], day, 1, cal), zone).toEqual(
          weekGroups([{ id: "a", ...task }], day, 1, berlin)
        );
        // Calendar's list of tasks without a place.
        expect(words(zone, cal.startOfDay(day)).due(task.dueAt, task.dueOn), zone).toBe("by today");
      }
    });
});

describe("rows without a stored day read as before", () => {
  const read = (zone: string, dueAt: number, dueOn?: null) => {
    const cal = calendar(zone);
    return dateWords({ dueAt, dueOn, today: "2026-12-27", cal, compact: "list" }).replace(/\s/g, " ");
  };
  test("an old day from Berlin and an old hour stay exactly as they were shown", () => {
    const day = berlin.at("2026-12-29"), timed = berlin.at("2026-12-29", "15:00");
    for (const none of [undefined, null] as const) {
      expect(read("Europe/Berlin", day, none)).toBe("by Tuesday");
      expect(read("Asia/Jerusalem", day, none)).toMatch(/^by Tuesday 0?1:00/);
      expect(read("America/Los_Angeles", day, none)).toMatch(/^by tomorrow (3:00|15:00)/);
      expect(read("Europe/Berlin", timed, none)).toMatch(/^by Tuesday (3:00|15:00)/);
    }
  });
  test("an hour chosen on purpose that is midnight somewhere else still shows", () => {
    // 4 PM on Sunday in Los Angeles is midnight in UTC.
    expect(read("America/Los_Angeles", Date.parse("2026-12-28T00:00:00Z"), null)).toMatch(/^by today (4:00|16:00)/);
    expect(read("Asia/Jerusalem", Date.parse("2026-12-28T00:00:00Z"), null)).toMatch(/^by tomorrow 0?2:00/);
  });
});

describe("saving", () => {
  const jerusalem = calendar("Asia/Jerusalem");
  test("a form with only a day saves the day, and an untouched field saves nothing", () => {
    expect(berlin.onlyDay("2026-12-29")).toEqual(saved("2026-12-29"));
    expect(jerusalem.dueChange(saved("2026-12-29"), "2026-12-29")).toEqual({});
    expect(jerusalem.dueChange(saved("2026-12-29"), "2026-12-30")).toEqual({ dueAt: jerusalem.at("2026-12-30"), dueOn: "2026-12-30" });
    expect(jerusalem.dueChange(saved("2026-12-29"), "")).toEqual({ dueAt: null, dueOn: null });
    expect(jerusalem.dueChange({}, "")).toEqual({});
    // An old hour survives a change of the title.
    expect(berlin.dueChange({ dueAt: berlin.at("2026-12-29", "15:00") }, "2026-12-29")).toEqual({});
  });
  test("a day that midnight skips can be saved", () => {
    // Beirut goes from 00:00 to 01:00 on 28 March 2027.
    const cal = calendar("Asia/Beirut");
    const { dueAt } = cal.onlyDay("2027-03-28");
    expect(cal.date(dueAt)).toBe("2027-03-28");
    expect(cal.date(dueAt - 1)).toBe("2027-03-27");
  });
  test("a day becomes an hour and a day again, also when the writer does not name the day", async () => {
    const { client, account } = practice();
    const uid = account.user.id;
    const now = async () => (await client.list(uid, "tasks"))[0];
    await client.create(uid, "tasks", { id: ID, title: "Rent", status: "todo", priority: "medium", ...saved("2026-12-29") });
    await client.update(uid, "tasks", ID, { title: "Pay the rent" });
    expect(await now()).toMatchObject(saved("2026-12-29"));
    const timed = berlin.at("2026-12-29", "15:00");
    await client.update(uid, "tasks", ID, { dueAt: timed });
    expect(await now()).toMatchObject({ dueAt: timed, dueOn: null });
    await client.update(uid, "tasks", ID, saved("2026-12-30"));
    expect(await now()).toMatchObject(saved("2026-12-30"));
    await client.update(uid, "tasks", ID, { dueAt: null });
    expect(await now()).toMatchObject({ dueAt: null, dueOn: null });
  });
  test("the project dates keep the same rule", async () => {
    memoryStore.reset();
    memoryStore.task(ID, { userId: "a", updatedAt: 1, ...saved("2026-12-29") });
    const live = memoryStore.live("a");
    expect(await saveTask(live, ID, 1, { doOn: "2026-12-28" })).toMatchObject(saved("2026-12-29"));
    expect(await saveTask(live, ID, 2, { dueAt: berlin.at("2026-12-29", "15:00") })).toMatchObject({ dueOn: null });
    memoryStore.reset();
  });
  test("Undo brings the task back with its day", async () => {
    const { client, account } = practice();
    const uid = account.user.id;
    const undo: Undo[] = [];
    const act = operations(client, uid, (item) => undo.push(item));
    await client.create(uid, "tasks", { id: ID, title: "Rent", status: "todo", priority: "medium", ...saved("2026-12-29") });
    const row = async () => (await client.list(uid, "tasks"))[0];
    await act.remove("tasks", ID);
    expect(await row()).toBeUndefined();
    await undo.pop()?.restore();
    expect(await row()).toMatchObject(saved("2026-12-29"));
    await act.tick(await row());
    await undo.pop()?.restore();
    expect(await row()).toMatchObject({ status: "todo", ...saved("2026-12-29") });
  });
  test("a plan from Coach or Capture carries the day, and older calls still pass", async () => {
    const { client, account } = practice();
    await client.addPlan(account.user.id, [{ id: ID, title: "Rent", ...saved("2026-12-29") }]);
    expect((await client.list(account.user.id, "tasks"))[0]).toMatchObject(saved("2026-12-29"));
    expect(planRow.safeParse({ id: ID, title: "Rent", ...saved("2026-12-29") }).success).toBe(true);
    expect(planRow.safeParse({ id: ID, title: "Rent", dueAt: 1 }).success).toBe(true);
    expect(planRow.safeParse({ id: ID, title: "Rent", dueAt: 1, dueOn: "tomorrow" }).success).toBe(false);
    expect(writable.tasks.partial().safeParse({ dueAt: null, dueOn: null }).success).toBe(true);
  });
  test("a page hands the day to the database and refuses one that is no day", async () => {
    const seen: Record<string, unknown>[] = [];
    const db = async (_: string, args: Record<string, unknown>) => (seen.push(args.a as Record<string, unknown>), { saved: true });
    const input = { noteId: ID, title: "Page", before: "", body: "", ...saved("2026-12-29") };
    await pages({ u: "a", op: "save_tasks", input, db });
    expect(seen[0]).toMatchObject(saved("2026-12-29"));
    const { dueOn: _, ...older } = input;
    await pages({ u: "a", op: "save_tasks", input: older, db });
    expect(seen[1]).not.toHaveProperty("dueOn");
    for (const dueOn of ["2026-02-30", "soon", 5])
      await expect(pages({ u: "a", op: "save_tasks", input: { ...input, dueOn }, db })).rejects.toMatchObject({ code: "validation" });
  });
  test("a card finds the same task, with a stored day and with an old row", () => {
    const card = { title: "Order seeds", ...saved("2026-12-29") };
    const same = (task: Record<string, unknown>) => sameCaptureThing("Order seeds", "Order seeds", card, task, berlin);
    expect(same({ dueAt: calendar("UTC").at("2026-12-29"), dueOn: "2026-12-29" })).toBe(true);
    expect(same({ dueAt: berlin.at("2026-12-29"), dueOn: null })).toBe(true);
    expect(same(saved("2026-12-30"))).toBe(false);
    expect(same({ dueAt: berlin.at("2026-12-29", "15:00"), dueOn: null })).toBe(false);
  });
});
