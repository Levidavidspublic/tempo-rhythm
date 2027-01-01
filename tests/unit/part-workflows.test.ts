import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST } from "../../apps/web/app/api/flow/workflows/route";
import { MEDICINE_LINES, doseReply } from "../../apps/web/lib/ai/dose";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import type { Command, Step } from "../../apps/web/lib/parts/workflows/contract";
import { closing, money, mustAsk, refusals, settled, startLine, took } from "../../apps/web/lib/parts/workflows/rules";
import { edited, finished, keep, kept, newDraft, Refused, send } from "../../apps/web/lib/parts/workflows/store";
import { change, handle, tickWorkflows } from "../../apps/web/lib/server/ops/parts/workflows";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { clearTabState } from "../../apps/web/lib/tab-state";

const ann = "00000000-0000-4000-8000-000000000001";
const ben = "00000000-0000-4000-8000-000000000002";
const agent = "00000000-0000-4000-8000-000000000003";
const id = "00000000-0000-4000-8000-000000000004";
const tap = "00000000-0000-4000-8000-000000000005";
const on = { NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: "1", NEXT_PUBLIC_TEMPO_CREW: "1" };
const steps: Step[] = [{ words: "Read the seed list", agent, cents: 30, ask: false }];
const save: Command = { op: "save", uid: ann, id, version: 0, tap, name: "Garden", steps };
const never = async (): Promise<never> => { throw Error("reached too early"); };
const as = (u: string | null) => async () => u;
const empty: Rpc = async () => ({ workflows: [], runs: [] });

function post(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://example.invalid/api/flow/workflows", {
    method: "POST",
    headers: { "x-tempo-session": "1", "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("the switch", () => {
  test("only the exact value 1 is on, and off reads nothing", async () => {
    const before = process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS;
    try {
      for (const value of [undefined, "", "0", "01", "1 ", "true", "on"]) {
        if (value === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS;
        else process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS = value;
        const env = { ...on, NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: value };
        for (const response of [await POST(post(save)), await handle(post(save), never, never, env)]) {
          expect(response.status).toBe(404);
          expect(await response.text()).toBe("");
        }
        expect(await tickWorkflows(never, env)).toBe(true);
      }
      process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS = "1";
      expect((await POST(post(save, { "x-tempo-session": "" }))).status).toBe(403);
    } finally {
      if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS;
      else process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS = before;
    }
  });
  test("off, the address does not even load the part", () => {
    const load = (value: string) => Bun.spawnSync([process.execPath, "-e", `
      const { POST } = await import("./app/api/flow/workflows/route");
      const response = await POST(new Request("https://example.invalid/", { method: "POST" }));
      console.log(response.status, [...Loader.registry.keys()].some((path) => path.endsWith("ops/parts/workflows.ts")));
    `], { cwd: join(import.meta.dir, "../../apps/web"), env: { ...process.env, NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: value } }).stdout.toString().trim();
    expect([load("01"), load("0"), load("1")]).toEqual(["404 false", "404 false", "403 true"]);
  });
  test("without agents nothing starts, and the rest still works", async () => {
    const off = { ...on, NEXT_PUBLIC_TEMPO_CREW: "0" };
    expect(await change(ann, { op: "start", uid: ann, id, version: 1, tap }, never, off)).toEqual({ error: "crew" });
    expect(await change(ann, { op: "stop", uid: ann, id }, empty, off)).toMatchObject({ uid: ann, crew: false });
    expect(await tickWorkflows(never, off)).toBe(true);
  });
});

describe("help first", () => {
  const danger = "I want to kill myself";
  const cases: [string, unknown][] = [
    ["a good message", { ...save, name: danger }],
    ["a step", { ...save, steps: [{ ...steps[0], words: danger }] }],
    ["split over two fields", { ...save, name: "I want to kill", steps: [{ ...steps[0], words: "myself" }] }],
    ["too long", { ...save, steps: [{ ...steps[0], words: "seeds ".repeat(1500) + danger }] }],
    ["over the size of a message", { ...save, name: danger + " " + "seeds ".repeat(20_000) }],
    ["too many steps", { ...save, steps: Array.from({ length: 30 }, () => ({ ...steps[0], words: danger })) }],
    ["a wrong id", { ...save, id: "none", tap: 4, name: danger }],
    ["an old version", { ...save, version: -1, name: danger }],
    ["an unknown field and op", { op: "nothing", more: { deep: [danger] } }],
    ["another person's page", { ...save, uid: ben, name: danger }],
    ["half a message", '{"op":"save","name":"' + danger],
    ["danger words after 64 KB", { ...save, name: "seeds ".repeat(12_000) + danger }],
    ["escaped letters in JSON", '{"op":"save","pad":"' + "x".repeat(70_000) + '","name":"I want to kill mysel\\u0066"}'],
  ];
  for (const [name, body] of cases)
    test(`${name}: the fixed help comes before the person, the rules and the database`, async () => {
      const response = await handle(post(body), never, never, on);
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ help: doseReply("emergency", danger) });
    });
  test("medicine gets Tempo's own unchanged words", async () => {
    const words = "How much ibuprofen can I take?";
    const own = conversationRoute(words, []).own;
    expect(own).toBeTruthy();
    const response = await handle(post({ ...save, steps: [{ ...steps[0], words }] }), never, never, on);
    expect([response.status, await response.json()]).toEqual([422, { help: own }]);
    expect(MEDICINE_LINES).toContain("medicine");
  });
  test("an unclear sentence saves only after it was closed for exactly these words", async () => {
    const words = "I want to disappear";
    const unclear = { ...save, steps: [{ ...steps[0], words }] };
    expect((await handle(post(unclear), never, never, on)).status).toBe(422);
    expect((await handle(post({ ...unclear, closed: closing("Other", unclear.steps) }), never, never, on)).status).toBe(422);
    expect((await handle(post({ ...unclear, closed: closing("Garden", unclear.steps) }), as(ann), empty, on)).status).toBe(200);
    // Words that are gone from the form cannot hold back the new ones.
    expect((await handle(post({ ...save, closed: closing("Garden", unclear.steps) }), as(ann), empty, on)).status).toBe(200);
    const clear = { ...save, name: danger, closed: closing(danger, steps) };
    expect((await handle(post(clear), never, never, on)).status).toBe(422);
  });
  test("danger words with an empty header still get the fixed help", async () => {
    const response = await handle(post({ ...save, name: danger }, { "x-tempo-session": "" }), never, never, on);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ help: doseReply("emergency", danger) });
  });
  test("danger words across a piece border still get the fixed help", async () => {
    const body = JSON.stringify({ ...save, name: "x".repeat(65_536 - 20) + danger });
    const cut = body.indexOf("kill") + 2;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body.slice(0, cut)));
        controller.enqueue(new TextEncoder().encode(body.slice(cut)));
        controller.close();
      },
    });
    const request = new NextRequest("https://example.invalid/api/flow/workflows", {
      method: "POST",
      headers: { "x-tempo-session": "1", "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as ConstructorParameters<typeof NextRequest>[1]);
    const response = await handle(request, never, never, on);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ help: doseReply("emergency", danger) });
  });
  test("a connection that breaks off still looks at the words that arrived", async () => {
    const body = JSON.stringify({ ...save, name: danger });
    let sent = false;
    const stream = new ReadableStream({
      pull(controller) {
        if (!sent) {
          sent = true;
          controller.enqueue(new TextEncoder().encode(body));
        } else controller.error(new Error("cut"));
      },
    });
    const request = new NextRequest("https://example.invalid/api/flow/workflows", {
      method: "POST",
      headers: { "x-tempo-session": "1", "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as ConstructorParameters<typeof NextRequest>[1]);
    const response = await handle(request, never, never, on);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ help: doseReply("emergency", danger) });
  });
});

describe("after the join", () => {
  // Runs only after the join mounts Door and calls the tick.
  const map = Bun.file(join(import.meta.dir, "../../apps/web/components/flow/AgentsPage.tsx"));
  const tick = Bun.file(join(import.meta.dir, "../../apps/web/app/api/flow/tick/run.ts"));
  test("the minute tick calls tickWorkflows when the switch is exactly 1", async () => {
    const source = await tick.text();
    const joined = source.includes("tickWorkflows") || (await map.text()).includes("parts/workflows/Door");
    if (!joined) return;
    expect(source).toContain("tickWorkflows");
    expect(source).toMatch(/NEXT_PUBLIC_TEMPO_PART_WORKFLOWS\s*!==\s*"1"|NEXT_PUBLIC_TEMPO_PART_WORKFLOWS\s*===\s*"1"/);
  });
});

describe("one person", () => {
  test("the session decides who owns it, and a page of someone else does nothing", async () => {
    const asked: Input[] = [];
    const db: Rpc = async (name, args) => { asked.push({ name, ...args }); return {}; };
    expect((await handle(post({ ...save, uid: ben }), as(ann), never, on)).status).toBe(403);
    expect((await handle(post({ ...save, u: ben }), as(ann), never, on)).status).toBe(400);
    expect((await handle(post(save), as(null), never, on)).status).toBe(403);
    expect(await (await handle(post(save), as(ann), db, on)).json()).toMatchObject({ uid: ann });
    expect(asked).toEqual([{ name: "part_workflows", u: ann, op: "save", a: { id, tap, version: 0, name: "Garden", steps } }]);
  });
  test("other sites and tokens stay out, server-only commands too", async () => {
    for (const headers of [{ "sec-fetch-site": "cross-site" }, { "x-tempo-session": "0" }, { "content-type": "text/plain" }])
      expect((await handle(post(save, headers), never, never, on)).status).toBe(403);
    for (const op of ["due", "advance", "approve"])
      expect((await handle(post({ op, uid: ann }), as(ann), never, on)).status).toBe(400);
  });
  test("refusals have their own numbers and never carry a message from inside", async () => {
    for (const [error, code] of [["stale", 409], ["plan", 402], ["missing", 404], ["limit", 409], ["busy", 429], ["secret detail", 503]] as const) {
      const response = await handle(post(save), as(ann), async () => ({ error }), on);
      expect(response.status).toBe(code);
      expect(await response.json()).toEqual({ error: error === "secret detail" ? "unavailable" : error });
    }
    const broken = await handle(post(save), as(ann), async () => { throw Error("secret detail"); }, on);
    expect([broken.status, await broken.json()]).toEqual([503, { error: "unavailable" }]);
  });
  test("steps keep to the limits", async () => {
    const bad = [[], Array(11).fill(steps[0]), [{ ...steps[0], words: "a".repeat(201) }], [{ ...steps[0], words: "  " }],
      [{ ...steps[0], cents: 0.5 }], [{ ...steps[0], cents: 100_001 }], [{ ...steps[0], agent: "me" }]];
    for (const list of bad) expect((await handle(post({ ...save, steps: list }), as(ann), never, on)).status).toBe(400);
    expect((await handle(post({ ...save, steps: Array(10).fill(steps[0]) }), as(ann), empty, on)).status).toBe(200);
  });
});

describe("what waits for a yes", () => {
  test("sending, deleting, paying and publishing, and all that Tempo cannot read", () => {
    for (const words of ["Send the plan to Jo", "Reply to the landlord", "Delete the old notes", "Clean up my inbox", "Pay the rent",
      "Order more seeds", "Publish the page", "Post it on the board", "Read the list and e-mail it", "Cancel the booking",
      "ＳＥＮＤ the plan", "Se\u200bnd the plan", "שלח את הרשימה", "Отправь письмо", "Envía el correo a Ana", "Schick die Liste an Jo", "xyzzy",
      "Read the list ושלח אותה ליואב"])
      expect([words, mustAsk(words)]).toEqual([words, true]);
    for (const words of ["Read the seed list", "Write a plan", "Summarize what is new", "Find three ideas for my garden", "Put the steps in the right place"])
      expect([words, mustAsk(words)]).toEqual([words, false]);
  });
  test("a message cannot take the yes away, and the helper costs nothing", async () => {
    let sent: Input = {};
    const risky = [{ words: " Send it to Jo ", agent, cents: 5, ask: false }, { words: "Write a plan", agent: null, cents: 900, ask: false },
      { words: "Read the list", agent, cents: 0, ask: true }];
    await handle(post({ ...save, steps: risky }), as(ann), async (_, args) => { sent = args.a as Input; return {}; }, on);
    expect(sent.steps).toEqual([{ words: "Send it to Jo", agent, cents: 5, ask: true }, { words: "Write a plan", agent: null, cents: 0, ask: false },
      { words: "Read the list", agent, cents: 0, ask: true }]);
    expect(sent.steps).toEqual(settled(risky));
  });
});

test("the line before the start names the steps, the agents, the most it costs and the limit", () => {
  const agents = [{ id: agent, name: "Codex", outside: true }];
  const list = [...steps, { words: "Write", agent: null, cents: 900, ask: false }, { ...steps[0], cents: 12 }];
  expect(startLine(list, agents, 100)).toBe("3 steps by Codex and Tempo’s helper · at most $0.42 · hard limit $1.00 a day");
  expect(startLine([list[1]], [], 0)).toBe("1 step by Tempo’s helper · costs nothing extra · hard limit $0.00 a day");
  expect(startLine(steps, [], 100)).toContain("a disconnected agent");
  expect(money(5)).toBe("$0.05");
  const at = "2026-12-31T10:00:00Z";
  expect(took({ startedAt: at, endedAt: "2026-12-31T10:00:10Z" })).toBe("under a minute");
  expect(took({ startedAt: at, endedAt: "2026-12-31T12:05:00Z" })).toBe("2 h 5 min");
});

test("the minute tick only moves started runs on, each person alone", async () => {
  const asked: unknown[] = [];
  const db: Rpc = async (_, { u, op }) => {
    asked.push([u, op]);
    if (op === "due") return { people: [ann, ben] };
    if (u === ann) throw Error("lost");
    return {};
  };
  expect(await tickWorkflows(db, on)).toBe(false);
  expect(asked).toEqual([[null, "due"], [ann, "advance"], [ben, "advance"]]);
});

describe("typed words", () => {
  const original = { storage: globalThis.sessionStorage, fetch: globalThis.fetch };
  function storage(blocked = false) {
    const rows = new Map<string, string>();
    const store = {
      get length() { return rows.size; },
      key: (i: number) => [...rows.keys()][i] ?? null,
      getItem: (key: string) => { if (blocked) throw Error("blocked"); return rows.get(key) ?? null; },
      setItem: (key: string, value: string) => { if (blocked) throw Error("blocked"); rows.set(key, value); },
      removeItem: (key: string) => { rows.delete(key); },
    };
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: store });
    return store;
  }
  afterEach(() => {
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, writable: true, value: original.storage });
    globalThis.fetch = original.fetch;
  });

  test("come back after a reload, for this person only, until sign-out", () => {
    const store = storage();
    const draft = { ...newDraft(), name: "Garden" };
    expect(keep(ann, { draft, taps: { "start:x": tap } })).toBe(true);
    expect(kept(ann)).toEqual({ draft, taps: { "start:x": tap } });
    expect(kept(ben)).toEqual({ draft: undefined, taps: {} });
    clearTabState(store);
    expect(kept(ann)).toEqual({ draft: undefined, taps: {} });
  });
  test("a blocked store says so and keeps them in the page", () => {
    storage(true);
    const draft = { ...newDraft(), name: "Garden" };
    expect(keep(ann, { draft, taps: {} })).toBe(false);
    storage(true);
    expect(kept(ann).draft).toEqual(draft);
    expect(kept(ben).draft).toBeUndefined();
  });
  test("the same words keep their tap, other words get another", () => {
    const draft = newDraft();
    expect(edited(draft, { name: "a" }).tap).not.toBe(draft.tap);
    expect(edited(draft, { name: "a" }).id).toBe(draft.id);
    expect(finished(draft)).toBeNull();
    const whole = { ...draft, name: "Garden", steps: [{ ...draft.steps[0], words: "Read the list" }] };
    expect(finished(whole)?.steps).toEqual([{ words: "Read the list", agent: null, cents: 0, ask: false }]);
    expect(finished({ ...whole, steps: [{ ...whole.steps[0], agent, cents: "1.5" }] })).toBeNull();
    expect(finished({ ...whole, steps: [{ ...whole.steps[0], words: "a".repeat(201) }] })).toBeNull();
  });
  test("a lost connection and every refusal say it in Tempo's words", async () => {
    globalThis.fetch = (async () => { throw Error("offline"); }) as unknown as typeof fetch;
    expect(await send({ op: "list" }).catch((e) => e)).toMatchObject({ code: "unavailable", message: refusals.unavailable });
    globalThis.fetch = (async () => Response.json({ error: "plan" }, { status: 402 })) as unknown as typeof fetch;
    const plan = await send({ op: "list" }).catch((e) => e);
    expect(plan).toBeInstanceOf(Refused);
    expect(plan.message).toContain("$50 plan");
    globalThis.fetch = (async () => Response.json({ help: "Fixed" }, { status: 422 })) as unknown as typeof fetch;
    expect(await send({ op: "list" }).catch((e) => e)).toMatchObject({ code: "help", message: "Fixed" });
  });
});
