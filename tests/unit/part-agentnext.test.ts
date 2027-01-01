import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { NextRequest } from "next/server";
import { ask, NextError } from "../../apps/web/lib/parts/agent-next/client";
import { arrange, type Item, line, name, NOTICE, says } from "../../apps/web/lib/parts/agent-next/model";
import { agentnext, nextTick } from "../../apps/web/lib/server/ops/parts/agent-next";
import { SERVER } from "../../apps/web/lib/server/ops/flow/reach";
import type { Input } from "../../apps/web/lib/server/ops/connect";

const u = "00000000-0000-4000-8000-0000000000aa";
const CUT = 1_000_000;
const item = (key: string, kind: Item["kind"], at: number, more: Partial<Item> = {}): Item =>
  ({ key, source: "link", id: key, kind, who: "Codex", about: key, words: "Some words", at, ...more });
const show = (items: Item[], dayLater = false, small = false) => arrange({ items, cut: CUT, dayLater }, small);
const flag = "NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT";
const before = process.env[flag];
afterEach(() => {
  if (before === undefined) delete process.env[flag];
  else process.env[flag] = before;
});

test("three agents finish at once: one result on the card, two are counted", () => {
  const { card, more, day } = show([item("a", "result", CUT + 1), item("b", "result", CUT + 3), item("c", "result", CUT + 2)]);
  expect(card).toMatchObject({ type: "one", item: { key: "b" } });
  expect(more.map(({ key }) => key)).toEqual(["c", "a"]);
  expect(day).toBeNull();
});

test("a question comes before a yes, a yes before what could not be done, and all before a result", () => {
  const { card, more } = show([item("done", "result", CUT + 9), item("stuck", "stuck", 1), item("yes", "yes", 2),
    item("new", "question", 8), item("old", "question", 5)]);
  expect(card).toMatchObject({ item: { key: "old" } });
  expect(more.map(({ key }) => key)).toEqual(["new", "yes", "stuck", "done"]);
});

test("after five days the old news is three lines, and a question still comes first", () => {
  const old = [1, 2, 3, 4, 5].map((n) => item(`r${n}`, "result", n));
  const alone = show([...old, item("busy", "news", 9)]);
  expect(alone.card).toMatchObject({ type: "day", rest: 3 });
  expect(alone.card?.type === "day" && alone.card.lines.map(({ key }) => key)).toEqual(["r5", "r4", "r3"]);
  const asked = show([...old, item("q", "question", 1)]);
  expect(asked.card).toMatchObject({ type: "one", item: { key: "q" } });
  expect(asked.more).toEqual([]);
  expect(asked.day?.lines).toHaveLength(3);
});

test("the lines come once a day: not after Later, and news of today waits for tomorrow", () => {
  expect(show([item("old", "result", 1)], true).card).toBeNull();
  expect(show([item("busy", "news", CUT + 1)]).card).toBeNull();
});

test("a small day shows only what needs the person", () => {
  const items = [item("r", "result", CUT + 1), item("old", "result", 1)];
  expect(show(items, false, true)).toEqual({ card: null, more: [], day: null });
  expect(show([...items, item("y", "yes", 1)], false, true).card).toMatchObject({ item: { key: "y" } });
});

test("the words are plain, and an agent that could not do it says so", () => {
  expect(says({ kind: "stuck", words: "I can’t call" })).toBe("can’t do this one");
  expect(says({ kind: "stuck", words: null })).toBe("didn’t finish this one");
  expect(name({ source: "tool", who: "tools.mail.sendLetter" })).toBe("Mail send letter");
  expect(line(`a\n ${"😀".repeat(9)}`, 5)).toBe("a 😀😀…");
});

test("closed unless the switch is exactly 1", async () => {
  const { POST } = await import("../../apps/web/app/api/flow/agentnext/route");
  const request = () => new Request("https://example.invalid/api/flow/agentnext", { method: "POST" }) as NextRequest;
  for (const value of [undefined, "", "0", "true", "1 "]) {
    if (value === undefined) delete process.env[flag];
    else process.env[flag] = value;
    expect((await POST(request())).status).toBe(404);
  }
  process.env[flag] = "1";
  expect((await POST(request())).status).not.toBe(404);
});

test("the server passes on only its own five commands, and never for the server's id", async () => {
  const calls: unknown[] = [];
  const db = async (fn: string, args: Input) => (calls.push([fn, args]), { items: [] });
  const run = (op: string, input: Input = {}, who = u) =>
    agentnext({ db, u: who, op, input, request: {} as NextRequest });
  await run("read", { key: "extra" });
  await run("later", { key: "link:1", stray: true });
  await run("day", { cut: 7 });
  expect(calls).toEqual([
    ["agent_next", { u, op: "read", a: {} }], ["agent_next", { u, op: "later", a: { key: "link:1" } }],
    ["agent_next", { u, op: "day", a: { cut: 7 } }],
  ]);
  for (const bad of [() => run("tick"), () => run("seen"), () => run("seen", { key: "x".repeat(201) }),
    () => run("day", { cut: "7" }), () => run("read", {}, SERVER)]) await expect(bad()).rejects.toThrow();
  expect(calls).toHaveLength(3);
});

test("the minute's turn asks once as the server, and a person who failed is not hidden", async () => {
  const calls: unknown[] = [];
  await nextTick(5, async (fn, args) => (calls.push([fn, args]), { failed: 0 }));
  expect(calls).toEqual([["agent_next", { u: SERVER, op: "tick", a: { now: 5 } }]]);
  await expect(nextTick(5, async () => ({ failed: 1 }))).rejects.toThrow();
  await expect(nextTick(5, async () => ({ error: "x" }))).rejects.toThrow();
});

test("the browser takes only its own person's card", async () => {
  const answer = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
  const saved = { owner: u, items: [] };
  expect(await ask(u, { op: "read" }, answer(saved))).toEqual(saved as never);
  const code = (send: typeof fetch) => ask(u, { op: "read" }, send).then(() => "ok", (e: NextError) => e.code);
  expect(await code(answer({ ...saved, owner: "someone" }))).toBe("closed");
  expect(await code(answer({ error: "session" }, 401))).toBe("closed");
  expect(await code(answer({ error: "missing" }, 404))).toBe("gone");
  expect(await code(answer({}))).toBe("unavailable");
});

test("the notice has one id in the database, the rules and the door", () => {
  const read = (path: string) => readFileSync(`${import.meta.dir}/../../${path}`, "utf8");
  expect(read("insforge/migrations/20270103129100_agent-next.sql")).toContain(NOTICE);
  expect(read("apps/web/components/parts/agent-next/Door.ts")).toContain(NOTICE);
});
