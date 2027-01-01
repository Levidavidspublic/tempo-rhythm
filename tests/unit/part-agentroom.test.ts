import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST } from "../../apps/web/app/api/flow/agentroom/route";
import { MEDICINE_LINES } from "../../apps/web/lib/ai/dose";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { readRoom } from "../../apps/web/lib/parts/agentroom/client";
import { crewCards, linkCards, settle, sorted, tempoCards, toolCards, veil, type View } from "../../apps/web/lib/parts/agentroom/model";
import * as session from "../../apps/web/lib/access/session";
import * as connect from "../../apps/web/lib/server/ops/connect";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { agentroom, answer, overview, readOnly } from "../../apps/web/lib/server/ops/parts/agentroom";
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
    expect(reader).toMatchObject({ kind: "joined", link: "unknown", state: "working", doing: "Read", since: now - 600000 });
    expect(ink).toMatchObject({ kind: "own", link: "builtin", state: "asks", since: null, waits: 1, ask: { to: "controls" }, result: { text: "Draft", at: null } });
    // Nothing came from the reader itself. Its first own line is what makes it connected.
    expect(crewCards({ ...board, events: [{ actor: "o", action: "finish", task: "9", at: ago(3) }, ...board.events] })[0])
      .toMatchObject({ link: "connected", seen: now - 180000 });
  });
  test("work together: a rest is only said when every open job was in the list", () => {
    const agents = [{ id: "o", kind: "outside", name: "Reader" }];
    const jobs = (count: number, state: string, worker = "t") => Array.from({ length: count }, (_, i) => ({ id: String(i), worker, state, created: ago(i), brief: {} }));
    const state = (tasks: Input[], open?: number) => crewCards({ agents, tasks, events: [], open })[0].state;
    expect(state(jobs(100, "working"), 101)).toBe("unknown");
    expect(state(jobs(100, "working"))).toBe("unknown");
    expect(state(jobs(100, "completed"), 0)).toBe("resting");
    expect(state(jobs(3, "completed", "o"))).toBe("resting");
    expect(state(jobs(1, "something new", "o"))).toBe("unknown");
  });
  test("a word this page does not know is unknown, never a rest or an end", () => {
    expect(tempoCards([job("a", "something new" as AgentNow["state"])], [])[0].state).toBe("unknown");
    expect(tempoCards([job("a", "something new" as AgentNow["state"]), job("b", "working")], [])[0].state).toBe("working");
    const letter = (kind: string) => link("1", { letters: [{ id: "2", job: "j", kind, words: "Tuesday", sent: ago(1) }] });
    // After the person's answer nothing says whether the agent went on.
    for (const kind of ["reply", "something new"]) expect(linkCards([letter(kind)], now)[0].state, kind).toBe("unknown");
    expect(linkCards([link("1", { expires: null })], now)[0]).toMatchObject({ link: "unknown", note: null });
    const tools = [{ path: "tools.mail.read" }];
    for (const status of ["something new", "constructor", null]) expect(toolCards(tools, [], { status })[0].link, String(status)).toBe("unknown");
    for (const status of ["revoking", "disconnected"]) expect(toolCards(tools, [], { status })[0].link).toBe("ended");
    expect(toolCards(tools, [{ path: tools[0].path, state: "something new", at: 9, task: "t" }], { status: "connected" })[0].state).toBe("unknown");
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
  for (const fixed of [MEDICINE_LINES, ...LINES.emergency]) expect(veil(fixed)).toBe(fixed);
});
test("in front of the fixed words of help the same is hidden, and the help stays whole", () => {
  const part = "q".repeat(9);
  for (const help of [MEDICINE_LINES, ...LINES.emergency])
    for (const secret of [`password: ${part}`, `tmcp_${part}`, `https://site.invalid/a?sig=${part}`, `-----BEGIN PRIVATE KEY-----\n${part}`, `password: ${part}\n${help}`]) {
      const shown = veil(`See ${secret}\n${help}`);
      expect(shown, secret).not.toContain(part);
      expect(shown.endsWith(`\n${help}`), secret).toBe(true);
    }
  expect(veil(`Take a walk.\n${MEDICINE_LINES}`)).toBe(`Take a walk.\n${MEDICINE_LINES}`);
});
test("a key inside the path of an address is hidden, and ordinary addresses stay readable", () => {
  // Made up here, and in pieces, so that no scan takes them for real ones.
  const mixed = ["aB3dE5", "fG7hJ9", "kL2mN4", "pQ6rS8"].join(""), hex = "3f9a1c7e5b2d8064", digits = "118273645591827364";
  for (const [address, keys] of [
    [`https://hooks.site.invalid/services/T0AB12/B0CD34/${mixed}`, [mixed, "T0AB12", "B0CD34"]],
    [`https://site.invalid/api/webhooks/${digits}/${mixed}`, [mixed, digits]],
    [`https://hooks.site.invalid/hooks/catch/123456/abc12de/`, ["123456", "abc12de"]],
    [`https://site.invalid/hook/${"q".repeat(9)}`, ["qqqqqqqqq"]],
    [`https://api.site.invalid/bot123456:${mixed}/sendMessage`, [mixed]],
    [`https://site.invalid/calendar/private-${hex}/basic.ics`, [hex]],
    [`https://site.invalid/a/${encodeURIComponent(`${hex}+/=`)}/b`, [hex]],
    [`https://site.invalid/invite/x7Gh2`, ["x7Gh2"]],
    [`(https://site.invalid/a/${mixed}).`, [mixed]],
    [`site.invalid/hooks/${mixed}`, [mixed]],
    [`http://localhost:3000/token/${hex}`, [hex]],
    [`https://me:pw@site.invalid/a/${mixed}`, [mixed]],
  ] as const) {
    const shown = veil(`See ${address} here`);
    for (const key of keys) expect(shown, address).not.toContain(key);
    expect(shown, address).toContain(address.includes("localhost") ? "localhost" : "site.invalid/");
    expect(shown.endsWith(" here"), address).toBe(true);
  }
  for (const plain of [
    "https://site.invalid/trips/12.", "(https://site.invalid/2026/12/31/a-day-in-the-garden)", "https://site.invalid/docs/webhooks/getting-started",
    "https://site.invalid/docs/webhooks/v2/overview", "https://he.site.invalid/wiki/%D7%A9%D7%9C%D7%95%D7%9D_%D7%A2%D7%95%D7%9C%D7%9D", "https://site.invalid/שלום/עולם", "https://github.com/some-people/some-project/pull/1234/files",
    "https://site.invalid/Windows11Update2025/iPhone15ProMax", "https://site.invalid/dp/B08N5WRWNW", "https://site.invalid/watch/dQw4w9WgXcQ",
    "https://site.invalid/tasks/00000000-0000-4000-8000-000000000001", "https://site.invalid/files/report-2026-q4-final_v2.pdf", "https://site.invalid/@32.0853,34.7818,15z",
    "https://site.invalid/readAllMessagesNow/index.html", "docs/notes/plan.md and 1/2 of it", "https://site.invalid/login/help", "https://site.invalid/a%zz/b", "https://site.invalid",
  ]) expect(veil(`See ${plain} here`)).toBe(`See ${plain} here`);
  // Long words of an agent never make the page wait.
  const start = performance.now();
  for (const long of ["a.", "a/", "a:", "https://a.b/", "a-", "%41"]) veil(long.repeat(8000 / long.length));
  expect(performance.now() - start).toBeLessThan(1500);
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
      flow_updates: () => ({ agents: [job(`Job of ${u}`, "resting")] }),
      agent_link: () => ({ links: [link(u.slice(-1).repeat(8), { digest: "PRIVATE", letters: [{ kind: "done", job: "j", words: `Of ${u}`, sent: ago(1) }] })], next: null }),
      part_agentroom: () => args.op === "crew" ? { agents: [{ id: u, name: `Crew of ${u}`, kind: "outside" }], tasks: [], events: [], open: 0 }
        : { rooms: [], calls: [], connection: null },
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
      const response = await answer(request, database(calls), async () => mine);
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
    // The whole list by name. The operation "crew" also writes when it only lists, so it is never asked.
    expect(new Set(calls.map(({ name, args }) => `${name} ${args.op}`)))
      .toEqual(new Set(["part_agentroom read", "part_agentroom crew", "flow_updates map", "agent_link list", "part_ways read"]));
    for (const op of ["stop", "save", "_tick"]) await expect(agentroom({ db: database(), u: A, op, input: {} })).rejects.toMatchObject({ code: "validation" });
  });
  test("whatever is sent to this address, it only reads", async () => {
    const flag = "NEXT_PUBLIC_TEMPO_PART_AGENTROOM", before = process.env[flag];
    process.env[flag] = "1";
    const calls: string[] = [];
    const db = spyOn(connect, "rpc").mockImplementation(async (name, args) => {
      calls.push(`${name} ${args.op}`);
      return name === "flow_proposal" ? { proposal: { id: "p", status: "accepted" }, proposals: [] } : database()(name, args);
    });
    const person = spyOn(session, "readBetaIdentity").mockResolvedValue({ user: { id: A, email: "a@example.invalid", emailVerified: true },
      gate: { user_id: A, is_active: true, deleted_at: null, approval_status: "approved" } });
    try {
      const ask = (op: string) => POST(new NextRequest("https://tempo.invalid/api/flow/agentroom", { method: "POST",
        headers: { "x-tempo-session": "1", "content-type": "application/json" }, body: JSON.stringify({ op, id: "p", version: 1 }) }));
      for (const op of ["proposals.accept", "proposals.reject", "proposals.undo", "proposals.list", "crew", "save"])
        expect((await ask(op)).status, op).toBe(400);
      expect(calls).toEqual([]);
      const read = await ask("read");
      expect([read.status, (await read.json()).owner]).toEqual([200, A]);
      expect(calls).toContain("part_agentroom read");
    } finally {
      db.mockRestore();
      person.mockRestore();
      if (before === undefined) delete process.env[flag];
      else process.env[flag] = before;
    }
    for (const [name, op] of [["crew", "list"], ["crew", "stopAll"], ["part_ways", "claim"], ["agent_link", "stop"], ["flow_updates", "settings"]])
      await expect(readOnly(database())(name, { u: A, op, a: {} })).rejects.toMatchObject({ code: "validation" });
  });
  test("a part that fails is named, and a refusal is never an empty list", async () => {
    const view = await overview(database([], { agent_link: () => ({ status: 403 }), part_agentroom: () => ({ rooms: [], calls: [], connection: null }) }), A, use, now);
    expect(view.missing).toEqual(["links", "crew"]);
    expect(view.cards.map(({ source }) => source)).toEqual(["tempo"]);
  });
  test("a switched-off neighbour is not asked, and 50 links are the most", async () => {
    const calls: { name: string; args: Input }[] = [];
    const view = await overview(database(calls, { agent_link: () => ({ links: [link("a")], next: "a" }) }), A, { ...use, crew: false, ways: false }, now);
    expect(calls.filter(({ name, args }) => args.op === "crew" || name === "part_ways")).toEqual([]);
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
