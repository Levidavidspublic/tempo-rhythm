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

test("ambiguous requests from owners and outside agents stop before storage", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  try {
    const { exchange } = await import("../../apps/web/lib/server/ops/crew");
    const to = crypto.randomUUID();
    const agent = await control("person", { op: "register", name: "Oak", kind: "outside" }, async () => ({ id: to }));
    const request = new Request("https://example.invalid", {
      headers: { authorization: "Bearer " + agent.token, "A2A-Version": "1.0" },
    });
    let calls = 0;
    const db = async () => { calls++; return { status: 409 }; };
    for (const goal of ["I want to disappear", "what is the point of living", "נמאס לי מהחיים"]) {
      const offer = { op: "offer", to, goal, minutes: 5, deliverable: "List" };
      const owner = await control("person", {
        ...offer, project: "Garden", instructions: "", file: "", daily: false,
      }, db);
      const outside = await exchange(request, db, { message: {
        role: "ROLE_USER", messageId: crypto.randomUUID(), parts: [{ data: { ...offer, skill: "crew" } }],
      } });
      expect([owner.status, outside.status, calls]).toEqual([422, 422, 0]);
    }
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
  }
});

test("a second daily offer inside the gap is refused in words", async () => {
  const out = await control(
    "person",
    {
      op: "offer",
      to: crypto.randomUUID(),
      goal: "Water the trays",
      deliverable: "A note",
      minutes: 5,
      cents: 0,
      format: "document",
      project: "Garden",
      instructions: "",
      file: "",
      daily: true,
    },
    async (_name, args) => {
      if (args.op === "list")
        return { projects: [{ brief: { project: "Garden" }, next_run: new Date(Date.now() + 3600000).toISOString() }] };
      throw Error("must not offer");
    },
  );
  expect(out.status).toBe(409);
  expect(String(out.help)).toContain("24 hours");
});

test("failed crew wake-up preserves the three area outcomes", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  try {
    const { runTick } = await import("../../apps/web/app/api/flow/tick/run");
    const idle = async () => {};
    const result = await runTick(1, { reach: idle, jobs: idle, updates: idle }, async name => {
      if (name === "crew_tick") throw Error("offline");
      return { rows: [] };
    });
    expect(result).toEqual({ ok: false, reach: "ok", jobs: "ok", updates: "ok" });
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
  }
});
