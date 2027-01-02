import { expect, test } from "bun:test";
import { fallbackStep } from "../../../ai/coach-stuck";
import { coach } from "./coach";
import { ownWords, self } from "./self";

const u = "owner";
const unavailable = { code: "unavailable", retryable: true };

test("a failed retirement check is distinct from empty coach context", async () => {
  const request = { u, op: "context", input: { text: "notes" } };
  const empty = { memories: [], notes: [], tasks: [] };
  const ask = (retired: object) => coach({ ...request, db: async (_, a) => a.op === "retired" ? { ...retired } : empty });
  expect(await ask({ gone: [], live: [] })).toEqual(empty);
  await expect(ask({ error: "unavailable" })).rejects.toEqual(unavailable);
});

test("a failed words lookup is distinct from an empty list", async () => {
  const guard = async () => ({ wordings: [], own: new Map() });
  expect(await ownWords(async () => ({ words: [] }), u, guard)).toBeNull();
  await expect(ownWords(async () => { throw Error("offline"); }, u, guard)).rejects.toEqual(unavailable);
});

test("coach reports unavailable words before asking for a step", async () => {
  await expect(coach({ u, op: "stuck", input: { text: "I'm stuck on the report" },
    db: async (_, { op }) => {
      if (op === "retired") return { gone: [], live: [] };
      if (op === "words") return { error: "unavailable" };
      return {};
    },
  })).rejects.toEqual(unavailable);
});

test("a day plan stops before loading skills when words cannot be read", async () => {
  const calls: unknown[] = [];
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await expect(self({ u, op: "plan_day", input: { date }, db: async (_, { op }) => {
    calls.push(op);
    if (op === "open_day") return { plan: { date, timezone: "UTC" }, events: [], tasks: [], blocks: [] };
    if (op === "retired") return { gone: [], live: [] };
    if (op === "words" || op === "load") return { error: "unavailable" };
    if (op === "index") return { items: [{ id: "one", name: "Morning", description: "Plan the day" }] };
    return {};
  } })).rejects.toEqual(unavailable);
  expect(calls).toContain("words");
  expect(calls).not.toContain("load");
  expect(calls).not.toContain("save_plan");
});

test("saved words are unavailable when old wordings cannot be read", async () => {
  const guard = async () => ({ wordings: null, own: new Map() });
  await expect(ownWords(async () => ({ words: [] }), u, guard)).rejects.toEqual(unavailable);
});

test("coach reports unavailable old wordings and keeps the step free of saved words", async () => {
  const calls: unknown[] = [];
  const step = await coach({ u, op: "stuck", input: { text: "I'm stuck on the report" },
    db: async (name, { op }) => {
      if (name === "ai_budget") throw Error("offline");
      calls.push(op);
      if (op === "retired") throw Error("offline");
      if (op === "words") return { words: [{ word: "report", meaning: "private project" }] };
      return {};
    },
  });
  expect(calls).not.toContain("words");
  expect(fallbackStep((step as { firstStep: string }).firstStep)).toBe(true);
  expect(step).toMatchObject({
    words: "unavailable",
    firstStep: expect.stringMatching(/^.+\n\nI couldn't read your saved words right now\.$/),
  });
});
