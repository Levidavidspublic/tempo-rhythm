import { afterEach, describe, expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST } from "../../apps/web/app/api/flow/agentroom/route";
import { MEDICINE_LINES } from "../../apps/web/lib/ai/dose";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { readRoom } from "../../apps/web/lib/parts/agentroom/client";
import { crewCards, linkCards, settle, sorted, tempoCards, toolCards, veil, type View } from "../../apps/web/lib/parts/agentroom/model";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { agentroom, overview } from "../../apps/web/lib/server/ops/parts/agentroom";
import type { AgentNow } from "../../apps/web/lib/updates/types";

const now = Date.parse("2026-12-31T12:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60000).toISOString();
const update = (id: string, kind: "done" | "start", body: string, at: number) =>
  ({ id, kind, body, at, who: { kind: "job" as const, id, handle: null, name: "Tempo" } });
const job = (id: string, state: AgentNow["state"], more: Partial<AgentNow> = {}): AgentNow =>
  ({ who: { kind: "job", id, handle: null, name: "Tempo" }, state, doing: `Goal ${id}`, startedAt: null, since: null, last: null, ...more });
const room = (id: string, handle: string, name: string, state: AgentNow["state"], more: Partial<AgentNow> = {}): AgentNow =>
  ({ who: { kind: "room", id, handle, name }, state, doing: "Garden", startedAt: null, since: null, last: null, ...more });
const link = (id: string, more: Input = {}) => ({
  id, program: "Codex", rights: [], expires: ago(-600), seen: ago(3), polled: null, stopped: false, letters: [], nextLetter: null, ...more,
});

describe("cards say only what is saved", () => {
  test("background jobs are one card: the work now, the newest result and what waits", () => {
    const [card, ...rest] = tempoCards([
      job("a", "needs_yes", { since: 40 }),
      job("b", "working", { startedAt: 50, last: update("b", "start", "Started", 50) }),
      job("c", "resting", { since: 20, last: update("c", "done", "Older", 20) }),
      job("d", "resting", { since: 30, last: update("d", "done", "Newer", 30) }),
    ], []);
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ kind: "own", link: "builtin", state: "working", doing: "Goal b", since: 50, waits: 1,
      ask: { to: "jobs", id: "a" }, result: { text: "Newer", at: 30, door: { to: "jobs", id: "d" } } });
  });
  test("a room agent outside Tempo is not called connected before it answered", () => {
    const cards = tempoCards([room("r", "moss", "Moss", "resting"), room("r", "fern", "Fern", "working"), room("r", "ivy", "Ivy", "resting"), room("x", "new", "New", "resting")], [
      { room: "r", handle: "moss", outside: false, seen: null },
      { room: "r", handle: "fern", outside: true, seen: null },
      { room: "r", handle: "ivy", outside: true, seen: 9 },
    ]);
    expect(cards.map(({ name, kind, link, seen }) => [name, kind, link, seen])).toEqual([
      ["Moss", "own", "builtin", null], ["Fern", "called", "never", null], ["Ivy", "called", "connected", 9], ["New", "own", "unknown", null],
    ]);
    // The start is not saved, and the room's title is no description of the work.
    expect(cards[1]).toMatchObject({ state: "working", since: null, doing: null, place: "Garden" });
    // It answered once, and no update says what.
    expect(cards.map(({ resultKnown }) => resultKnown)).toEqual([true, true, false, false]);
  });
  test("a connected agent: seen, never seen, stopped and run out", () => {
    const cards = linkCards([link("1"), link("2", { seen: null }), link("3", { stopped: true }), link("4", { expires: ago(1) })], now);
    expect(cards.map((card) => card.link)).toEqual(["connected", "never", "ended", "ended"]);
    expect(cards[0].seen).toBe(now - 180000);
    expect(cards.map(({ note }) => note)).toEqual([null, null, "You stopped its access.", "Its access has run out."]);
  });
  test("its letters tell the work now, a question and the last result", () => {
    const letter = (id: string, work: string, kind: string, words: string | null, minutes: number) => ({ id, job: work, kind, words, sent: ago(minutes) });
    const [busy] = linkCards([link("1", { letters: [
      letter("6", "two", "working", "Half way", 2), letter("5", "three", "asks", "Which day?", 4), letter("4", "two", "taken", null, 5),
      letter("3", "two", "send", "Plan the trip", 6), letter("2", "one", "done", "Booked", 30), letter("1", "one", "send", "Book", 60),
    ] })], now);
    expect(busy).toMatchObject({ state: "working", doing: "Half way", since: now - 300000, waits: 1, ask: { to: "connect" },
      result: { text: "Booked", at: now - 1800000 } });
    const [cut, given, blind] = linkCards([
      link("2", { nextLetter: "x", letters: [letter("9", "two", "working", "Half way", 2)] }),
      link("3", { letters: [letter("1", "one", "send", "Book", 7)] }),
      link("4", { nextLetter: "x" }),
    ], now);
    expect(cut).toMatchObject({ state: "working", since: null, result: null, resultKnown: false });
    expect(given).toMatchObject({ state: "given", doing: "Book", since: now - 420000, resultKnown: true });
    expect(blind.state).toBe("unknown");
  });
  test("work together: the start is the yes, and a silent agent is unknown once the list is cut", () => {
    const board = {
      agents: [{ id: "o", kind: "outside", name: "Reader" }, { id: "t", kind: "coach", name: "Ink" }],
      tasks: [
        { id: "1", worker: "o", state: "working", created: ago(50), brief: { goal: "Read" } },
        { id: "2", worker: "t", state: "return", created: ago(40), answer: "Draft", brief: { goal: "Write" } },
      ],
      events: [{ action: "approve", task: "1", at: ago(10) }],
    };
    const [reader, ink] = crewCards(board);
    expect(reader).toMatchObject({ kind: "joined", link: "never", state: "working", doing: "Read", since: now - 600000 });
    expect(ink).toMatchObject({ kind: "own", link: "builtin", state: "asks", since: null, waits: 1, ask: { to: "controls" }, result: { text: "Draft", at: null } });
    expect(crewCards({ ...board, events: Array(50).fill(board.events[0]) })[0].link).toBe("unknown");
  });
  test("an outside tool: no connection, a lost sign-in and a call without an end", () => {
    const tools = [{ path: "tools.mailBox.readAll" }];
    const call = (state: string, at: number, result: string | null = null) => ({ path: tools[0].path, state, at, result, title: "Herbs", task: "t", total: 2 });
    expect(toolCards(tools, [], null)[0]).toMatchObject({ name: "Mail box", place: "read all", kind: "called", link: "never", door: { to: "integrations" } });
    expect(toolCards(tools, [], { status: "needs_reauth" })[0].link).toBe("broken");
    expect(toolCards(tools, [call("unknown", 9), call("done", 5, "Found")], { status: "connected" })[0])
      .toMatchObject({ link: "connected", state: "unknown", seen: 5, result: { text: "Found", at: 5, door: { to: "tasks", id: "t" } } });
    expect(toolCards(tools, [call("unknown", 3), call("done", 5, "Found")], { status: "connected" })[0].state).toBe("resting");
    expect(toolCards(tools, [call("needs you", 9)], { status: "connected" })[0]).toMatchObject({ state: "asks", waits: 2, ask: { to: "tasks", id: "t" } });
    expect(toolCards([], [call("done", 5, "Found")], { status: "connected" })[0].note).toBe("Tempo no longer calls this tool.");
  });
});

test("a key in an agent's words is hidden, and the fixed words of help stay whole", () => {
  const long = "a1".repeat(24);
  for (const secret of [`eyJhbGciOi.${"q".repeat(9)}.${"q".repeat(9)}`, `tmcp_${long}`, `sk-${long}`, `ghp_${long}`, `eyJhbGciOi.${long}.${long}`, long, `x_api_key="${"q".repeat(9)}"`, `password: ${"q".repeat(9)}`,
    `Authorization: Bearer ${long}`, `https://me:${"q".repeat(9)}@site.invalid/a`, `https://site.invalid/a?sig=${"q".repeat(9)}`])
    for (const part of [long, "q".repeat(9)]) expect(veil(`See ${secret} here`), secret).not.toContain(part);
  for (const plain of ["Booked for 12 January, see https://site.invalid/trips/12.", "שלום, three tasks done", "00000000-0000-4000-8000-000000000001"])
    expect(veil(plain)).toBe(plain);
  for (const fixed of [MEDICINE_LINES, `password: x\n${MEDICINE_LINES}`, ...LINES.emergency]) expect(veil(fixed)).toBe(fixed);
});

test("fresh facts keep every card in its place", () => {
  const [a, b, c] = linkCards([link("a"), link("b"), link("c")], now);
  const view = (cards: View["cards"], at: number, missing: View["missing"] = []): View => ({ owner: "u", at, self: false, cards, missing, more: false });
  const first = settle([], view([a, b], 1));
  const next = settle(first, view([c, { ...b, waits: 1 }, a], 2));
  expect(next.map(({ key, at }) => [key, at])).toEqual([["link:a", 2], ["link:b", 2], ["link:c", 2]]);
  expect(sorted(next)[0].key).toBe("link:b");
  // Not read is not gone, and it keeps its own time.
  expect(settle(next, view([], 3, ["links"])).map(({ at, gone }) => [at, gone])).toEqual([[2, undefined], [2, undefined], [2, undefined]]);
  expect(settle(next, view([a], 3)).map(({ gone }) => gone)).toEqual([undefined, true, true]);
});

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
function database(calls: { name: string; args: Input }[] = [], answers: Record<string, (u: string) => Input> = {}): Rpc {
  return async (name, args) => {
    calls.push({ name, args });
    const u = String(args.u);
    const of: Record<string, (u: string) => Input> = {
      part_agentroom: () => ({ rooms: [], calls: [], connection: null }),
      flow_updates: () => ({ agents: [job(`Job of ${u}`, "resting")] }),
      agent_link: () => ({ links: [link(u.slice(-1).repeat(8), { digest: "PRIVATE", letters: [{ kind: "done", job: "j", words: `Of ${u}`, sent: ago(1) }] })], next: null }),
      crew: () => ({ agents: [{ id: u, name: `Crew of ${u}`, kind: "outside" }], tasks: [], events: [] }),
      part_ways: () => ({ link: u.slice(-1).repeat(8), status: "called", address: "PRIVATE" }),
      ...answers,
    };
    if (!of[name]) throw Error(`unexpected ${name}`);
    return of[name](u);
  };
}
const use = { crew: true, ways: true, tools: undefined };

describe("who sees what", () => {
  test("every read is for the account of the session, and two people get only their own", async () => {
    for (const [mine, other] of [[A, B], [B, A]]) {
      const calls: { name: string; args: Input }[] = [];
      const request = new NextRequest("https://tempo.invalid/api/flow/agentroom", { method: "POST",
        headers: { "x-tempo-session": "1", "content-type": "application/json" }, body: JSON.stringify({ op: "read", u: other, owner: other }) });
      const response = await flowRoute(request, agentroom, database(calls), async () => mine);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(calls.map(({ name }) => name)).toContain("flow_updates");
      for (const { args } of calls) expect(args.u).toBe(mine);
      expect(body).toContain(`Of ${mine}`);
      expect(body).not.toContain(other);
    }
  });
  test("an agent account gets one card, and nothing else is even read", async () => {
    const calls: { name: string; args: Input }[] = [];
    const view = await overview(database(calls, { part_agentroom: () => ({ self: { seen: 7 } }) }), A, use, now);
    expect(calls.map(({ name }) => name)).toEqual(["part_agentroom"]);
    expect(view.self).toBe(true);
    expect(view.cards).toHaveLength(1);
    expect(view.cards[0]).toMatchObject({ name: "This agent account", seen: 7, state: "unknown", result: null, resultKnown: false });
  });
  test("without knowing who asks, nothing is shown", async () => {
    const calls: { name: string; args: Input }[] = [];
    for (const answer of [{ error: "approval" }, {}]) await expect(overview(database(calls, { part_agentroom: () => answer }), A, use, now)).rejects.toBeDefined();
    expect(new Set(calls.map(({ name }) => name))).toEqual(new Set(["part_agentroom"]));
  });
  test("no saved secret leaves, and only reading exists", async () => {
    const calls: { name: string; args: Input }[] = [];
    expect(JSON.stringify(await overview(database(calls), A, use, now))).not.toContain("PRIVATE");
    for (const { args } of calls) expect(["read", "list", "map"]).toContain(String(args.op));
    for (const op of ["stop", "save", "_tick"]) await expect(agentroom({ db: database(), u: A, op, input: {} })).rejects.toMatchObject({ code: "validation" });
  });
  test("a part that fails is named, and a refusal is never an empty list", async () => {
    const view = await overview(database([], { agent_link: () => ({ status: 403 }), crew: () => { throw Error("down"); } }), A, use, now);
    expect(view.missing).toEqual(["links", "crew"]);
    expect(view.cards.map(({ source }) => source)).toEqual(["tempo"]);
  });
  test("a switched-off neighbour is not asked, and 50 links are the most", async () => {
    const calls: { name: string; args: Input }[] = [];
    const view = await overview(database(calls, { agent_link: () => ({ links: [link("a")], next: "a" }) }), A, { ...use, crew: false, ways: false }, now);
    expect(calls.filter(({ name }) => name === "crew" || name === "part_ways")).toEqual([]);
    expect(calls.filter(({ name }) => name === "agent_link")).toHaveLength(5);
    expect(view.more).toBe(true);
  });
  test("the browser refuses the list of someone else who signed in meanwhile", async () => {
    const send = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
    const view = { owner: B, at: 1, cards: [], missing: [], self: false, more: false };
    expect(await readRoom(B, send(view))).toEqual(view);
    await expect(readRoom(A, send(view))).rejects.toMatchObject({ code: "closed" });
    await expect(readRoom(A, send({}, 403))).rejects.toMatchObject({ code: "closed" });
    for (const broken of [send({}, 503), send({}), send(null)]) await expect(readRoom(A, broken)).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("the switch", () => {
  const flag = "NEXT_PUBLIC_TEMPO_PART_AGENTROOM";
  const before = process.env[flag];
  afterEach(() => {
    if (before === undefined) delete process.env[flag];
    else process.env[flag] = before;
  });
  test("only the exact 1 opens the address", async () => {
    const ask = () => POST(new NextRequest("https://tempo.invalid/api/flow/agentroom", { method: "POST" }));
    delete process.env[flag];
    expect((await ask()).status).toBe(404);
    for (const value of ["", "0", "true", "01", " 1", "1 ", "on"]) {
      process.env[flag] = value;
      expect((await ask()).status, value).toBe(404);
    }
    process.env[flag] = "1";
    // Open now, and closed to a request without a session.
    expect((await ask()).status).toBe(403);
  });
});
