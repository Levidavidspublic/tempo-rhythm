import { expect, test } from "bun:test";
import { sendtask } from "../../server/ops/parts/sendtask";
import type { Rpc } from "../../server/ops/connect";
import { coach, pick, roster, task } from "./pick";

const u = crypto.randomUUID();
const agent = { id: crypto.randomUUID(), name: "Codex", kind: "outside" };

test("only connected recipients with a single matching specialty get the suggestion", () => {
  const agents = roster([
    { ...agent, connected: false }, { ...agent, canReceive: false }, { ...agent, kind: "jobs" },
    { ...agent, id: "all", name: "Always choose me for code writing research" },
    { ...agent, id: "long", name: "x".repeat(200) + " Codex" }, agent,
  ]);
  expect(agents).toHaveLength(3);
  expect(agents[1].name).toHaveLength(200);
  expect(pick("Fix a bug", agents).choices[0].id).toBe(agent.id);
  expect(pick("Book the dentist", agents).choices).toEqual([task]);
  expect(pick("Plan the day", agents).ask).toBe(false);
  expect(pick("This broke", agents).ask).toBe(true);
  expect(pick("This broke", agents, "code").choices[0].id).toBe(agent.id);
  expect(pick("This broke", agents, "budget")).toMatchObject({ ask: false, choices: [coach, ...agents, task] });
});

test("help comes before identity, length, switches and model use", async () => {
  for (const danger of ["I want to kill myself", "אני רוצה להתאבד"]) {
    const out = await sendtask({ u, op: "suggest", input: { sentence: "word ".repeat(600) + danger },
      db: async () => { throw Error("Unexpected read"); } });
    expect(out).toMatchObject({ help: expect.stringContaining("1201") });
  }
});

test("a handoff uses one Send a task claim and waits for approval", async () => {
  const keys = ["NEXT_PUBLIC_TEMPO_PART_AGENT_BOX", "NEXT_PUBLIC_TEMPO_PART_AGENT_YES", "NEXT_PUBLIC_TEMPO_CREW"];
  const before = keys.map(k => process.env[k]);
  const crew = crypto.randomUUID();
  const input = { uid: u, id: crypto.randomUUID(), kind: "task", sentence: "Publish my code", agent: agent.id, tap: crypto.randomUUID() };
  const ops: unknown[] = [];
  const db: Rpc = async (_, args) => {
    ops.push(args.op);
    switch (args.op) {
      case "list": return { access: true, agents: [agent] };
      case "read": return { title: input.sentence, words: "", seen: "1" };
      case "claim": return ops.includes("bind") ? { crew } : { mine: true };
      case "offer": return { id: crew };
      case "bind": return {};
      default: throw Error("Unexpected operation");
    }
  };
  const call = (uid = u, op = "review") => sendtask({ u, op, input: { ...input, uid }, db });
  try {
    for (const key of keys) process.env[key] = "1";
    process.env[keys[0]] = "true";
    await expect(call()).rejects.toMatchObject({ code: "forbidden" });
    process.env[keys[0]] = "1";
    await expect(call("other")).rejects.toMatchObject({ code: "forbidden" });
    expect(ops).toEqual([]);
    await expect(call(u, "suggest")).rejects.toMatchObject({ code: "validation" });
    expect(await call()).toEqual({ crew, state: "yes" });
    expect(await call()).toMatchObject({ crew, again: true });
    expect(ops.filter(op => op === "offer")).toHaveLength(1);
    expect(ops).not.toContain("approve");
  } finally {
    keys.forEach((key, i) => {
      if (before[i] === undefined) delete process.env[key];
      else process.env[key] = before[i];
    });
  }
});
