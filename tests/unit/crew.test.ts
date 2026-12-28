import { expect, test } from "bun:test";
import { control } from "../../apps/web/lib/server/ops/crew";

test("the owner's credential is returned once and never passed to storage", async () => {
  const out = await control(
    "person",
    { op: "register", kind: "coach", name: "Ink" },
    async (_, args) => {
      const record = args.a as Record<string, unknown>;
      expect(record.delegate).toBe(false);
      expect(record.token).toBeUndefined();
      expect(String(record.digest).length).toBe(64);
      return { id: "new" };
    },
  );
  expect(typeof out.token).toBe("string");
});
test("a proposal has no authority to inject an approval or a user", async () => {
  for (const extra of [
    { u: "another" },
    { approve: true },
    { op: "execute" },
  ]) {
    const out = await control(
      "person",
      { op: "register", kind: "outside", name: "Pine", ...extra },
      async () => {
        throw Error("must not reach storage");
      },
    );
    expect(out.status).toBe(400);
  }
});
test("crisis help comes before a job and leaves no job behind", async () => {
  const out = await control(
    "person",
    {
      op: "offer",
      project: "Garden",
      instructions: "",
      file: "",
      daily: false,
      goal: "I want to kill myself",
      deliverable: "A plan",
      minutes: 5,
      to: crypto.randomUUID(),
    },
    async () => {
      throw Error("must not store");
    },
  );
  expect(out.status).toBe(422);
  expect(String(out.help)).toContain("emergency");
});
