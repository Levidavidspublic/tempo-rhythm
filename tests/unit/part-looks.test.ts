import { describe, expect, test } from "bun:test";
import { defaults, deviceKey, deviceOf, example, readDevice, valid } from "../../apps/web/lib/parts/looks/model";
import { exampleStore } from "../../apps/web/lib/parts/looks/store";
import { looks, savedStyle } from "../../apps/web/lib/server/ops/parts/looks";

describe("Looks", () => {
  test("only complete, bounded choices can reach the database or a prompt", () => {
    expect(valid(defaults)).toBe(true);
    for (const patch of [{ theme: "other" }, { extraSpacing: 1 }, { dial: 11 }, { dial: 2.5 },
      { questionLimit: -1 }, { speechRate: 9 }, { replyLength: "instructions" }, { uid: "other" }])
      expect(valid({ ...defaults, ...patch })).toBe(false);
  });

  test("device consent is scoped to one owner and excludes Coach", () => {
    const local = deviceOf({ ...defaults, theme: "dark", dial: 0 });
    const data = new Map([[deviceKey("one"), JSON.stringify(local)]]);
    const storage = { getItem: (key: string) => data.get(key) ?? null };
    expect(readDevice("two", storage)).toBeNull();
    expect(readDevice("one", storage)).toEqual(local);
    expect({ ...defaults, ...readDevice("one", storage) }).toMatchObject({ theme: "dark", dial: 5 });
    for (const raw of ["{", JSON.stringify({ ...local, dial: 2 }), JSON.stringify({ ...local, theme: "red" })]) {
      data.set(deviceKey("one"), raw);
      expect(readDevice("one", storage)).toBeNull();
    }
  });

  test("a session determines the owner on reads and writes", async () => {
    const seen: unknown[] = [];
    const db = async (name: string, args: unknown) => { seen.push([name, args]); return defaults; };
    const call = { db, u: "one", op: "save", input: { value: defaults, before: defaults } };
    await looks(call);
    await looks({ ...call, op: "read", input: {} });
    for (const input of [{ ...call.input, u: "two" }, { value: { ...defaults, dial: 12 }, before: defaults }])
      await expect(looks({ ...call, input })).rejects.toMatchObject({ code: "validation" });
    expect(seen).toEqual([["flow_looks", { u: "one", op: "save", a: call.input }],
      ["flow_looks", { u: "one", op: "read", a: {} }]]);
  });

  test("preview and Coach agree, while safety comes first", async () => {
    const store = exampleStore();
    const next = { ...defaults, dial: 9, replyLength: "long" as const, questionLimit: 0 };
    await store.save(defaults, next);
    expect(example(await store.read())).not.toContain("?");
    expect(example({ ...next, questionLimit: 3 }).match(/\?/g)).toHaveLength(3);
    const instruction = await savedStyle(async () => next, "one");
    expect(instruction).toContain("Ask no questions");
    expect(instruction).toContain("crisis help");
    expect(await savedStyle(async () => ({ error: "forbidden" }), "one")).toBeNull();
  });
});
