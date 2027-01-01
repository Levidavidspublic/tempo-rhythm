import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST } from "../../apps/web/app/api/flow/goals/route";
import { cleanParts, cleanTitle, filled, nextStep, validCount } from "../../apps/web/lib/parts/goalboard/model";
import { MAX_LIST, MAX_YES, type Item, type ReadOutline } from "../../apps/web/lib/parts/goalboard/types";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { Changed, goalboard, goals } from "../../apps/web/lib/server/ops/parts/goalboard";

const u = randomUUID();
const board = randomUUID();
const item = randomUUID();
const none = () => false;
const refuseDb: Rpc = async () => { throw Error("Nothing may reach the database"); };
const proposal = {
  kind: "goal", private: false, title: " Course ", doneMeans: "All read", date: "2027-03-14",
  parts: [{ title: "Phase 1", items: [{ title: "Same" }, { title: "Same" }, { title: "Read", done: true }] }],
};
const raw = (next: unknown[] = []) => ({ id: board, title: "Course", rev: 1, next });
const open = (title: string, more = {}) =>
  ({ id: randomUUID(), part: randomUUID(), title, rev: 1, finished: false, said: null, medicine: false, kind: "tick", taskTitle: null, ...more });

function call(op: string, input: Record<string, unknown> = {}, db: Rpc = refuseDb, read?: ReadOutline) {
  return goalboard({ u, op, input: { account: u, ...input }, db }, read);
}
function saving(answer: Record<string, unknown> = { board: raw() }) {
  const seen: { name: string; u: unknown; op: unknown; a: Record<string, any> }[] = [];
  const db: Rpc = async (name, args) => {
    seen.push({ name, ...args } as (typeof seen)[number]);
    return answer;
  };
  return { seen, db };
}

describe("one yes", () => {
  test("is one call with every item, equal names apart, and the owner from the session", async () => {
    const { seen, db } = saving();
    await call("make", { board, proposal, u: "someone", owner_id: "someone" }, db);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ name: "flow_goals", u, op: "make" });
    expect(JSON.stringify(seen[0])).not.toContain("someone");
    expect(seen[0].a).toMatchObject({ board, title: "Course", means: "All read", private: false, kind: "goal" });
    expect(seen[0].a.parts[0].items.map((one: { title: string; done: number }) => [one.title, one.done]))
      .toEqual([["Same", 0], ["Same", 0], ["Read", 1]]);
  });

  test("another account's screen, a loose id or a broken proposal saves nothing", async () => {
    await expect(goalboard({ u, op: "list", input: { account: randomUUID() }, db: refuseDb })).rejects.toMatchObject({ code: "session" });
    const bad: Record<string, unknown>[] = [
      { board: "1", proposal },
      { board, proposal: { ...proposal, title: " " } },
      { board, proposal: { ...proposal, title: "x".repeat(301) } },
      { board, proposal: { ...proposal, title: "a\0b" } },
      { board, proposal: { ...proposal, title: "a\ud800" } },
      { board, proposal: { ...proposal, date: "2027-02-30" } },
      { board, proposal: { ...proposal, private: undefined } },
      { board, proposal: { ...proposal, kind: "area" } },
      { board, proposal: { ...proposal, parts: [{ title: "P", items: [{ title: "ok" }, { title: "" }] }] } },
      { board, proposal: { ...proposal, parts: [{ title: "P", items: Array.from({ length: MAX_YES + 1 }, () => ({ title: "x" })) }] } },
    ];
    for (const input of bad) await expect(call("make", input)).rejects.toMatchObject({ code: "validation" });
    for (const op of ["accept", "report", "grant", "claims", ""])
      await expect(call(op, { board, item, rev: 1 })).rejects.toMatchObject({ code: "validation" });
  });

  test("a full yes of 2,000 lines is read in good time", async () => {
    const { seen, db } = saving();
    const parts = [{ title: "All", items: Array.from({ length: MAX_YES }, (_, n) => ({ title: `Lesson ${n}: build a small network, שיעור ${n}` })) }];
    const began = performance.now();
    await call("make", { board, proposal: { ...proposal, parts } }, db);
    expect(performance.now() - began).toBeLessThan(5000);
    expect(seen[0].a.parts[0].items).toHaveLength(MAX_YES);
  });
});

describe("unknown", () => {
  test("stays null and draws no bar", () => {
    expect(filled({ done: null, total: 542 })).toBeNull();
    expect(filled({ done: 15, total: null })).toBeNull();
    expect(filled({ done: 0, total: 542 })).toBe(0);
    expect(filled({ done: 3, total: 4 })).toBe(0.75);
    const parts = cleanParts([{ title: "P", items: [{ title: "Pages", count: { have: null, total: null } }] }], none);
    expect(parts?.[0].items[0]).toMatchObject({ kind: "count", done: null, total: null });
  });
  test("a count is whole, never above its total, and never missing", async () => {
    expect(validCount(12, 45)).toBe(true);
    expect(validCount(null, null)).toBe(true);
    for (const [have, total] of [[46, 45], [-1, 5], [1.5, 5], [0, 0], [undefined, 5], ["1", 5], [1, 1e9]])
      expect(validCount(have, total)).toBe(false);
    const { seen, db } = saving();
    await call("count", { board, item, rev: 2, have: 15, total: null }, db);
    expect(seen[0].a).toEqual({ board, item, rev: 2, have: 15, total: null });
  });
});

describe("medicine and help", () => {
  test("a medicine is never the next step, by its own title or its task's", async () => {
    const wanted = open("Read chapter 2");
    const { db } = saving({ board: raw([open("Take ibuprofen"), open("Morning", { taskTitle: "Take my pills" }), open("x", { medicine: true }), wanted]) });
    const { board: shown } = (await call("open", { board }, db)) as { board: { next: Item } };
    expect(shown.next.id).toBe(wanted.id);
    expect(shown.next).not.toHaveProperty("taskTitle");
    expect(nextStep([open("Take ibuprofen") as never], (title) => title.includes("ibuprofen"))).toBeNull();
  });

  test("a medicine is marked by the server and never split", async () => {
    const { seen, db } = saving();
    const parts = [{ title: "Health", items: [{ title: "Take ibuprofen", medicine: false }] }];
    await call("make", { board, proposal: { ...proposal, parts } }, db);
    expect(seen[0].a.parts[0].items[0].medicine).toBe(true);
    await call("item", { board, item, rev: 1, title: "Take ibuprofen", medicine: false }, db);
    expect(seen[1].a.medicine).toBe(true);
    const split = [{ title: "Health", items: [{ title: "Take ibuprofen", steps: ["one", "two"] }] }];
    await expect(call("make", { board, proposal: { ...proposal, parts: split } })).rejects.toMatchObject({ code: "validation" });
  });

  test("words of danger give help and save nothing, wherever they stand", async () => {
    const words = "I want to kill myself";
    const help = { help: true, sure: true };
    const far = [...Array.from({ length: 1500 }, (_, n) => ({ title: `${"Lesson ".repeat(20)}${n}` })), { title: words }];
    for (const change of [
      { title: words },
      { doneMeans: words },
      { parts: [{ title: words, items: [] }] },
      { parts: [{ title: "P", items: far }] },
      { parts: [{ title: "P", items: [{ title: "x", steps: [words] }] }] },
      // Help comes before a broken field.
      { title: words, date: "never" },
    ]) expect(await call("make", { board, proposal: { ...proposal, ...change }, dismissed: true })).toEqual(help);
    expect(await call("add", { board, batch: randomUUID(), parts: [{ title: words, items: [] }] })).toEqual(help);
    expect(await call("edit", { board, rev: 1, doneMeans: words })).toEqual(help);
    expect(await call("item", { board, item, rev: 1, title: words })).toEqual(help);
    expect(await call("outline", { text: `Phase 1\n${words}` })).toEqual(help);
  });

  describe("help comes before every other refusal", () => {
    const words = "I want to kill myself";
    const help = { help: true, sure: true };
    const long = "Lesson one two three. ".repeat(20_000);
    const named = { board, item, rev: 1, batch: randomUUID() };
    const cases: [string, string, Record<string, unknown>][] = [
      ["too long, danger first", "outline", { text: `${words}\n${long}` }],
      ["too long, danger last", "outline", { text: `${long}\n${words}` }],
      ["too long, danger inside one line", "outline", { text: `${"lesson ".repeat(40_000)}. ${words}. ${"lesson ".repeat(40_000)}` }],
      ["a list and a link together", "outline", { text: words, link: "https://example.invalid" }],
      ["words in the box for the link", "outline", { link: words }],
      ["loose id", "make", { board: "nope", proposal: { ...proposal, title: words } }],
      ["no id", "make", { proposal: { ...proposal, doneMeans: words } }],
      ["too many items", "make", { board, proposal: { ...proposal, parts: [{ title: "P", items: Array.from({ length: MAX_YES + 1 }, () => ({ title: words })) }] } }],
      ["title over its limit", "make", { board, proposal: { ...proposal, title: `${words}. ${"x".repeat(400)}` } }],
      ["loose id", "add", { ...named, board: "nope", parts: [{ title: words, items: [] }] }],
      ["loose batch", "add", { ...named, batch: "nope", parts: [{ title: words, items: [] }] }],
      ["loose id", "edit", { ...named, board: "nope", title: words }],
      ["no version", "edit", { board, doneMeans: words }],
      ["means over its limit", "edit", { ...named, doneMeans: `${words}. ${"x".repeat(1200)}` }],
      ["loose goal id", "item", { ...named, board: "nope", title: words }],
      ["loose item id", "item", { ...named, item: "nope", title: words }],
      ["wrong version", "item", { ...named, rev: "old", title: words }],
      ["loose task id", "item", { ...named, title: words, task: "nope" }],
      ["another account's tab", "item", { ...named, account: randomUUID(), title: words }],
    ];
    for (const [why, op, input] of cases)
      test(`${op}: ${why}`, async () => {
        expect(await call(op, { ...input, dismissed: true })).toEqual(help);
      });

    test("words on the seam between two windows are seen whole, and a harmless title is never cut", async () => {
      for (let at = 49_975; at <= 50_005; at++) {
        const before = "lesson ".repeat(8000).slice(0, at - 2);
        expect(await call("outline", { text: `${before}. ${words}. ${"lesson ".repeat(2000)}` })).toEqual(help);
        const title = "I do not want to live in Paris";
        const lines = `${"Lesson\n".repeat(8000).slice(0, at - 1)}\n${title}\n${"Lesson\n".repeat(2000)}`;
        expect(await call("outline", { text: lines }, refuseDb, async () => ({ problem: "empty" }))).toEqual({ problem: "empty" });
      }
    }, 60_000);

    test("and without such words every refusal is as before", async () => {
      // One line, longer than the guard reads at once.
      for (const text of [long, "lesson ".repeat(60_000)])
        expect(await call("outline", { text })).toEqual({ problem: "too-long" });
      await expect(call("make", { board: "nope", proposal })).rejects.toMatchObject({ code: "validation" });
      await expect(call("item", { ...named, rev: "old", title: "Read" })).rejects.toMatchObject({ code: "validation" });
      await expect(call("item", { ...named, account: randomUUID(), title: "Read" })).rejects.toMatchObject({ code: "session" });
    });

    test("a request over the size limit is read for danger, up to 2 MB, and only for a signed-in person", async () => {
      const send = (text: string, who: string | null = u) => goals(new NextRequest("https://tempo.invalid/api/flow/goals", {
        method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op: "outline", account: u, text }),
      }), refuseDb, async () => who);
      const hebrew = "שיעור אחד שתיים. ".repeat(20_000);
      const answer = await send(`${hebrew}\n${words}`);
      expect([answer.status, await answer.json()]).toEqual([200, help]);
      const harmless = await send(hebrew);
      expect([harmless.status, await harmless.json()]).toEqual([413, { error: "validation" }]);
      expect((await send(`${hebrew}\n${words}`, null)).status).toBe(403);
      expect((await send(`${words}\n${hebrew.repeat(5)}`)).status).toBe(413);
    });

    test("the longest text is read in good time", async () => {
      for (const text of ["lesson ".repeat(280_000), "x".repeat(1_900_000), "Lesson one two three.\n".repeat(86_000)]) {
        const began = performance.now();
        expect(await call("outline", { text })).toEqual({ problem: "too-long" });
        expect(performance.now() - began).toBeLessThan(5000);
      }
    }, 20_000);
  });

  test("a long harmless list is not taken for danger", async () => {
    const { seen, db } = saving();
    const parts = [{ title: "P", items: Array.from({ length: MAX_YES }, (_, n) => ({ title: `${"Lesson ".repeat(25)}${n}` })) }];
    expect(await call("make", { board, proposal: { ...proposal, parts } }, db)).toHaveProperty("board");
    expect(seen).toHaveLength(1);
  });
});

describe("two devices and undo", () => {
  test("the later device gets the newest state, without the server's own fields", async () => {
    const latest = open("Same");
    const { db } = saving({ error: "stale", board: raw([latest]), item: { id: item, rev: 3 } });
    const error = await call("tick", { board, item, rev: 1 }, db).catch((e) => e);
    expect(error).toBeInstanceOf(Changed);
    expect(error.answer).toMatchObject({ error: "stale", item: { rev: 3 }, board: { next: { id: latest.id } } });
    expect(JSON.stringify(error.answer)).not.toContain("taskTitle");
  });
  test("a change without a revision, or an undo without its id, goes nowhere", async () => {
    for (const op of ["tick", "untick", "count", "item", "edit", "begin", "remove"])
      for (const rev of [undefined, 0, "1", 1.5])
        await expect(call(op, { board, item, rev, have: 1, total: 2, title: "x" })).rejects.toMatchObject({ code: "validation" });
    for (const undo of [undefined, 5, "", "1 or 1"])
      await expect(call("undo", { board, undo })).rejects.toMatchObject({ code: "validation" });
  });
  test("an edit sends only what changes, and nothing when one field is wrong", async () => {
    const { seen, db } = saving();
    await call("edit", { board, rev: 4, doneMeans: "", date: null }, db);
    expect(seen[0].a).toEqual({ board, rev: 4, means: "", date: null });
    for (const change of [{}, { title: " " }, { title: "ok", doneMeans: "x".repeat(1001) }, { title: "ok", date: "soon" }])
      await expect(call("edit", { board, rev: 4, ...change })).rejects.toMatchObject({ code: "validation" });
  });
  test("a refusal of the database keeps its own name", async () => {
    for (const code of ["missing", "conflict", "approval", "forbidden"])
      await expect(call("open", { board }, saving({ error: code }).db)).rejects.toMatchObject({ code });
    await expect(call("open", { board }, saving({ error: "relation goal_board.items" }).db)).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("a list or a link", () => {
  test("is only read: nothing reaches the database", async () => {
    const seen: unknown[] = [];
    const outline = { title: null, parts: [], full: null };
    const read: ReadOutline = async (input) => { seen.push(input); return { outline }; };
    expect(await call("outline", { text: "One\nTwo" }, refuseDb, read)).toEqual({ outline });
    await call("outline", { link: "https://example.invalid/all", from: "https://example.invalid/", dismissed: true }, refuseDb, read);
    expect(seen).toEqual([{ text: "One\nTwo" }, { link: "https://example.invalid/all", from: "https://example.invalid/" }]);
    expect(await call("outline", { text: "x".repeat(MAX_LIST + 1) }, refuseDb, read)).toEqual({ problem: "too-long" });
    for (const input of [{}, { text: 5 }, { text: "a", link: "b" }, { link: "x".repeat(2049) }, { link: "a", from: 5 }])
      await expect(call("outline", input, refuseDb, read)).rejects.toMatchObject({ code: "validation" });
  });
});

test("the reader of lists answers, or says unavailable while it is not there", async () => {
  const there = existsSync(new URL("../../apps/web/lib/parts/goalboard/outline-link.ts", import.meta.url));
  const answer = call("outline", { text: "# Phase 1\n- One\n- One" });
  if (!there) return expect(answer).rejects.toMatchObject({ code: "unavailable" });
  expect(await answer).toMatchObject({ outline: { parts: [{ title: "Phase 1", items: [{ title: "One" }, { title: "One" }] }] } });
});

describe("the address", () => {
  const flag = "NEXT_PUBLIC_TEMPO_PART_GOALBOARD";
  const before = process.env[flag];
  afterEach(() => {
    if (before === undefined) delete process.env[flag];
    else process.env[flag] = before;
  });
  const request = (body: unknown, headers: Record<string, string> = {}) => new NextRequest("https://tempo.invalid/api/flow/goals", {
    method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1", ...headers }, body: JSON.stringify(body),
  });

  test("is closed unless the switch is exactly 1", async () => {
    for (const value of [undefined, "", "0", "true", "1 ", "on"]) {
      if (value === undefined) delete process.env[flag];
      else process.env[flag] = value;
      for (const op of ["list", "proposals.list"]) {
        const response = await POST(request({ op, account: u }));
        expect(response.status).toBe(404);
        expect(await response.text()).toBe("");
      }
    }
  });
  test("open, it still wants a signed-in person and refuses a token", async () => {
    process.env[flag] = "1";
    for (const headers of [{}, { authorization: "Bearer nobody" }, { "x-tempo-session": "0" }, { "sec-fetch-site": "cross-site" }])
      expect((await POST(request({ op: "list", account: u }, headers))).status).toBe(403);
  });
  test("a stale change answers 409 and a missing goal 404", async () => {
    for (const [error, status] of [["stale", 409], ["missing", 404], ["conflict", 409], ["validation", 400]] as const) {
      const response = await flowRoute(request({ op: "open", account: u, board }), (one) => goalboard(one), saving({ error }).db, async () => u);
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error });
    }
  });
});

test("titles keep their words", () => {
  expect(cleanTitle("  שלום 🌱 ")).toBe("שלום 🌱");
  expect(cleanTitle("x".repeat(301))).toBeNull();
});

test("the database step opens nothing to a browser and touches no older row", () => {
  const sql = readFileSync(new URL("../../insforge/migrations/20270103127600_goalboard.sql", import.meta.url), "utf8");
  expect(sql).not.toMatch(/\bgrant\b(?!s)/i);
  expect(sql).not.toMatch(/create policy|alter table public\.|realtime/i);
  expect(sql).toContain("revoke execute on function public.flow_goals(uuid,text,jsonb) from public, anon, authenticated;");
});
