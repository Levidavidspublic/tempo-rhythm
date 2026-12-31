import { expect, test } from "bun:test";
import { crewClient } from "../../scripts/crew-client";
import { control } from "../../apps/web/lib/server/ops/crew";
import { message } from "../../apps/web/lib/server/ops/dashboard-a2a";

test("beta message flow preserves the proposal, review boundary and crisis help", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  try {
    const id = crypto.randomUUID();
    const to = crypto.randomUUID();
    const parent = crypto.randomUUID();
    const nonce = crypto.randomUUID();
    const goal = "  Garden\n  松  ";
    const result = "  Pine\nOak  ";
    const brief = { to, goal, minutes: 5, deliverable: "List", id: parent };
    const agent = await control(
      "example",
      { op: "register", name: "Oak", kind: "outside" },
      async () => ({ id: to }),
    );
    let phase = "review";
    let saved: unknown;
    let calls = 0;
    const client = crewClient(async (path, init) => {
      expect(path).toBe("/api/a2a/message:send");
      const req = new Request("https://example.invalid" + path, init);
      req.headers.set("authorization", "Bearer " + agent.token);
      return message(req, async (name, { op, a }) => {
        calls++;
        expect(name).toBe("crew");
        const data = a as Record<string, unknown>;
        if (op === "inbox") return { ids: [id] };
        if (op === "offer") {
          expect(data.messageId).toBe(nonce);
          expect(data.id).toBe(parent);
          saved = data;
        } else expect(data.id).toBe(id);
        if (op === "finish") {
          expect(data.result).toBe(result);
          phase = "return";
        }
        if (op === "cancel") phase = "canceled";
        return {
          id,
          brief: saved,
          state: phase,
          due: "2027-01-01T00:00:00Z",
          answer: phase === "completed" ? result : undefined,
        };
      });
    });
    expect((await client.offer(brief, nonce)).brief.goal).toBe(goal);
    expect((await client.offer(brief, nonce)).id).toBe(id);
    phase = "working";
    expect(await client.inbox()).toEqual([id]);
    expect((await client.finish(id, result)).result).toBeUndefined();
    expect((await client.get(id)).phase).toBe("return");
    phase = "completed";
    expect((await client.get(id)).result).toBe(result);
    phase = "working";
    expect((await client.cancel(id)).phase).toBe("canceled");
    const before = calls;
    await expect(
      client.finish(id, "I want to kill myself"),
    ).rejects.toMatchObject({
      status: 422,
      help: expect.stringContaining("emergency"),
    });
    expect(calls).toBe(before);
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
  }
});

test("never expose unreleased artifacts or results for a different task", async () => {
  const id = crypto.randomUUID();
  const task = {
    id,
    contextId: id,
    status: { state: "TASK_STATE_INPUT_REQUIRED" },
    metadata: {
      phase: "return",
      due: "2027-01-01T00:00:00Z",
      brief: {
        goal: "Garden",
        to: crypto.randomUUID(),
        deliverable: "List",
        minutes: 5,
        cents: 0,
        format: "document",
      },
    },
    artifacts: [{ artifactId: id, parts: [{ text: "Draft" }] }],
  };
  const client = crewClient(async () => Response.json({ task }));
  await expect(client.get(id)).rejects.toMatchObject({ status: 502 });
  task.metadata.phase = "completed";
  task.status.state = "TASK_STATE_COMPLETED";
  await expect(client.get(crypto.randomUUID())).rejects.toMatchObject({
    status: 502,
  });
  task.artifacts[0].artifactId = crypto.randomUUID();
  await expect(client.get(id)).rejects.toMatchObject({ status: 502 });
});
