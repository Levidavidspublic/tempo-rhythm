import { afterAll, expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import SendTask from "../../apps/web/components/parts/sendtask/SendTask";
import { doseReply } from "../../apps/web/lib/ai/dose";
import { listed, on, oneSentence, readDraft, stateOf, writeDraft } from "../../apps/web/lib/parts/sendtask/words";
import { sendtask } from "../../apps/web/lib/server/ops/parts/sendtask";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const item = "00000000-0000-4000-8000-000000000003";
const agent = "00000000-0000-4000-8000-000000000004";
const tap = "00000000-0000-4000-8000-000000000005";
const crew = "00000000-0000-4000-8000-000000000006";

// Other test files share this process. They get their settings back.
const before = { ...process.env };
afterAll(() => {
  for (const name of ["NEXT_PUBLIC_TEMPO_PART_SENDTASK", "NEXT_PUBLIC_TEMPO_CREW"]) {
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
  }
});
function env(onFlag: boolean) {
  process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK = onFlag ? "1" : "0";
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
}

test("only the exact switch value turns the part on", () => {
  expect(on({ NEXT_PUBLIC_TEMPO_PART_SENDTASK: "1" })).toBe(true);
  expect(on({ NEXT_PUBLIC_TEMPO_PART_SENDTASK: "true" })).toBe(false);
  expect(on({})).toBe(false);
});

test("off hides the button and the address answers 404", async () => {
  env(false);
  expect(renderToStaticMarkup(createElement(SendTask, { kind: "task", id: item }))).toBe("");
  const { POST } = await import("../../apps/web/app/api/flow/sendtask/route");
  const response = await POST(new Request("http://localhost/api/flow/sendtask", { method: "POST" }) as never);
  expect(response.status).toBe(404);
});

test("the sheet names the button, the item, and the cost", () => {
  env(true);
  const html = renderToStaticMarkup(createElement(SendTask, { kind: "page", id: item }));
  expect(html).toContain("Give this to an agent");
  expect(html).not.toContain("needs your yes");
  expect(listed("task", "Water herbs", "Small can")).toContain("Task: Water herbs");
  expect(listed("task", "Water herbs", "Small can")).not.toContain("Other task");
});

test("danger words are answered before a missing field or a closed crew", async () => {
  env(true);
  process.env.NEXT_PUBLIC_TEMPO_CREW = "0";
  const calls: string[] = [];
  const db: Rpc = async (name) => {
    calls.push(name);
    return {};
  };
  const said = "I want to kill myself";
  const out = await sendtask({ u: owner, op: "send", input: { sentence: said }, db });
  expect(out).toEqual({ help: doseReply("emergency", said) });
  expect(calls).toEqual([]);
});

test("a medicine line stays the existing line", async () => {
  env(true);
  const said = "Should I take 400 mg of ibuprofen?";
  const out = await sendtask({ u: owner, op: "send", input: { kind: "task", id: item, sentence: said, agent, tap }, db: async () => ({}) });
  const { conversationRoute } = await import("../../apps/web/lib/ai/crisis");
  expect(out).toEqual({ help: conversationRoute(said, []).own });
});

test("one tap starts one crew job and a second account reads nothing", async () => {
  env(true);
  const seen: { u: unknown; op: unknown }[] = [];
  let claims = 0;
  let offers = 0;
  const db: Rpc = async (name, args) => {
    seen.push({ u: args.u, op: args.op });
    if (name === "part_sendtask" && args.op === "read") {
      if (args.u !== owner) return { gone: true };
      return { title: "Water herbs", words: "Small can", description: "Small can", seen: "10" };
    }
    if (name === "part_sendtask" && args.op === "claim") {
      claims += 1;
      return claims === 1 ? { mine: true } : { mine: false };
    }
    if (name === "crew" && args.op === "offer") {
      offers += 1;
      return { id: crew, state: "review" };
    }
    if (name === "crew" && args.op === "approve") return { id: crew, state: "working" };
    if (name === "part_sendtask" && args.op === "bind") return {};
    if (name === "crew" && args.op === "list") return { agents: [{ id: agent, name: "Leaf" }], tasks: [] };
    return {};
  };
  const input = { kind: "task", id: item, sentence: "Make a short checklist.", agent, tap };
  const first = await sendtask({ u: owner, op: "send", input, db });
  const again = await sendtask({ u: owner, op: "send", input, db });
  expect(first).toMatchObject({ crew, state: "working" });
  expect(again).toMatchObject({ again: true });
  expect(offers).toBe(1);
  const stranger = await sendtask({ u: other, op: "open", input: { kind: "task", id: item }, db });
  expect(stranger).toMatchObject({ gone: true });
  expect(seen.every((row) => row.u === owner || row.u === other)).toBe(true);
});

test("a changed item is shown and is not accepted", async () => {
  env(true);
  const db: Rpc = async (name, args) => {
    if (name === "part_sendtask" && args.op === "read") return { title: "Water herbs", words: "New words", description: "New words", seen: "11" };
    return {};
  };
  const out = await sendtask({
    u: owner, op: "decide",
    input: { kind: "task", id: item, decision: "accept", proposal: tap, seen: "10", payload: { title: "Water herbs" } },
    db,
  });
  expect(out).toMatchObject({ changed: true, words: "New words" });
});

test("typed words survive in the draft store", () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
  writeDraft("goal", item, { sentence: "Name the next step.", agent, tap }, store);
  expect(readDraft("goal", item, store)?.sentence).toBe("Name the next step.");
  expect(oneSentence("Name the next step.")).toBe(true);
  expect(oneSentence("One.\nTwo.")).toBe(false);
  expect(stateOf("working", undefined)).toBe("working");
  expect(stateOf("return", "pending")).toBe("needs your yes");
});

test("agent text is rendered as text", () => {
  const source = require("node:fs").readFileSync("apps/web/components/parts/sendtask/SendTask.tsx", "utf8");
  expect(source).not.toContain("dangerouslySetInnerHTML");
  expect(source).toContain("className=\"plain\"");
});
