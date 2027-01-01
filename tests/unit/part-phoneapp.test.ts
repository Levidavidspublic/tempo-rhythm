import { expect, test } from "bun:test";
import { localTime, remaining, workspace, exampleCoach } from "../../apps/phone/parts/phoneapp/daily";
import type { Session } from "../../packages/utils/src/tempo-backend";

test("rejects normalized invalid days and times", () => {
  expect(() => localTime("2027-02-29", "09:00")).toThrow();
  expect(() => localTime("2027-04-04", "24:00")).toThrow();
  expect(new Date(localTime("2028-02-29", "09:00")).getHours()).toBe(9);
});
test("focus counts elapsed time after sleep", () => {
  expect(remaining(10000, 5001)).toBe(5);
  expect(remaining(10000, 10001)).toBe(0);
});
test("cannot open with an incomplete profile or without approval", () => {
  for (const status of ["approved", "restricted", "signedOut"]) {
    expect(() => workspace({ status, account: {} } as Session, crypto.randomUUID)).toThrow();
  }
});
test("captures preserve words, undo archives only that owner's new note", async () => {
  const calls: unknown[][] = [];
  const save = async (...args: unknown[]) => {
    calls.push(args);
  };
  const api = workspace(
    {
      status: "approved",
      account: { user: { id: "River" }, profile: { onboardedAt: 1 }, access: { status: "approved" } },
      client: { create: save, archive: save },
    } as unknown as Session,
    () => "one",
  );
  const body = "  Garden\nמים  ";
  const undo = await api.add("notes", body);
  await undo();
  expect(calls).toEqual([
    ["River", "notes", { id: "one", title: "Garden", body, pageType: "brain-dump" }],
    ["River", "notes", "one", false],
  ]);
});
test("example coach streams, with no emergency coaching", async () => {
  const read = async (text: string) => {
    const chunks = [];
    for await (const chunk of exampleCoach.stream(text, [])) chunks.push(chunk);
    return chunks;
  };
  expect(await read("I want to kill myself")).toEqual([]);
  expect((await read("Help me start washing dishes")).length).toBeGreaterThan(1);
});

import { forOwner, type Alarm } from "../../apps/phone/parts/phoneapp/schedule";

test("device check-ins stay scoped to the signed-in person and can be undone", async () => {
  let rows: Alarm[] = [{ id: "tempo.A.old", at: 1 }];
  const at = Date.now() + 60000;
  const device = {
    async schedule(id: string, at: number) {
      rows.push({ id, at });
    },
    async list() {
      return rows;
    },
    async cancel(id: string) {
      rows = rows.filter((row) => row.id !== id);
    },
  };
  const make = (who: string, permit = true) =>
    forOwner(
      who,
      device,
      () => "one",
      async () => permit,
    );
  await expect(make("A", false).add(at)).rejects.toThrow();
  await expect(make("A").add(0)).rejects.toThrow();
  const undo = await make("A").add(at);
  expect(await make("A").list()).toEqual([{ id: "tempo.A.one", at }]);
  expect(await make("B").list()).toEqual([]);
  expect(() => make("B").cancel("tempo.A.one")).toThrow();
  await undo();
  expect(await make("A").list()).toEqual([]);
});
