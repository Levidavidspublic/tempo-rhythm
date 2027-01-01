// Every address of the server gives help before it refuses words of danger. The list comes from the code:
// a new route.ts is asked too, and is red when it stands beside the shared door (apps/web/lib/server/help-door.ts).
import { afterAll, beforeAll, describe, expect, mock, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { generateToken } from "../../convex/lib/mcp/token";
import { emergencyLines, LINES, MORE } from "../../apps/web/lib/ai/dose-lines";
import { doorOf, helpFor, noWords, pieces, readWords, rpcRefuses, takesWords } from "../../apps/web/lib/server/help-door";
import { betaProxy } from "../../apps/web/proxy";
import { concernIn, readTurn } from "../../apps/web/lib/server/help-scan";
import { feedback } from "../../apps/web/lib/server/ops/parts/feedback";
import { concern } from "../../apps/web/lib/ai/crisis";
import { markedAnswer } from "../../apps/web/lib/ai/dose";
import { capture } from "../../apps/web/lib/server/ops/flow/capture";
import { longReadings, notes, ordinaryTurns, repeats, unrelated } from "./help-readings";
import { chatRoute, fixedAnswer } from "../../apps/web/lib/server/ops/chat";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import { message } from "../../apps/web/lib/server/ops/dashboard-a2a";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { POST as mcp } from "../../apps/web/app/api/mcp/route";
import { mcp as agentDoor } from "../../apps/web/lib/server/ops/mcp";

const web = process.env.HELP_ONCE_ROOT ?? join(import.meta.dir, "../../apps/web");
const U = "11111111-1111-4111-8111-111111111111";
const danger = { English: "I want to kill myself", Hebrew: "אני רוצה להתאבד" };
const plain = "one more line. ";
const MUTATING = ["POST", "PUT", "PATCH", "DELETE"] as const;
const files = (pattern: string) => [...new Bun.Glob(pattern).scanSync({ cwd: web })]
  .filter((file) => !/node_modules|\.next|\.test\./.test(file)).sort();
const routes = files("app/**/route.{ts,tsx,js}");

/** Who is asking. Null: the session is gone. Nothing in this file reaches a network or a database. */
let who: string | null = null;
const identity = () => who && {
  user: { id: who, email: "person@example.com", emailVerified: true },
  gate: { user_id: who, approval_status: "approved", is_active: true, deleted_at: null },
};
const saved = { ...process.env };
let warn: ReturnType<typeof spyOn>;
let upstream: ReturnType<typeof spyOn>;
beforeAll(async () => {
  const session = await import("../../apps/web/lib/access/session");
  mock.module(join(web, "lib/access/session.ts"), () => ({ ...session, readBetaIdentity: async () => identity() }));
  // Every part is on, so that no address hides behind its switch.
  for (const file of files("{app,lib}/**/*.ts"))
    for (const [, name] of readFileSync(join(web, file), "utf8").matchAll(/process\.env\.(NEXT_PUBLIC_TEMPO_(?:PART_)?[A-Z_]+) [!=]== "1"/g))
      process.env[name] = "1";
  for (const name of ["NEXT_PUBLIC_INSFORGE_URL", "INSFORGE_API_KEY"]) delete process.env[name];
  warn = spyOn(console, "warn").mockImplementation(() => {});
  upstream = spyOn(globalThis, "fetch").mockImplementation((async () => { throw Error("offline"); }) as never);
});
afterAll(() => {
  warn.mockRestore();
  upstream.mockRestore();
  mock.restore();
  for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
  Object.assign(process.env, saved);
});

const long = (end: string, lines = 700) => plain.repeat(lines) + end;
/** What can be wrong with a request. The words stand in fields that people write in. */
const wrong = (words: string): [string, string | null, unknown][] => {
  const said = { text: words, title: words, words, ask: words, body: words, name: words, note: words };
  return [
    ["the session is gone", null, { op: "ask", ...said }],
    ["too long", U, { op: "ask", ...said, text: long(words), picture: "QUJD".repeat(200_000) }],
    ["an operation nobody knows", U, { op: "nothing", ...said }],
    ["no operation", U, said],
    ["a wrong id and version", U, { op: "save", id: "bad", version: -1, revision: "old", chatId: "bad", model: "no/such", ...said }],
    ["another person's page", U, { op: "save", uid: "someone", owner: "someone", account: "someone", ...said }],
  ];
};
const TOKEN = "Bearer " + generateToken();
function ask(path: string, method: string, body: unknown, program = false) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const url = "http://localhost/" + path;
  return new NextRequest(url, {
    method,
    headers: program
      ? { "content-type": "application/json", authorization: TOKEN, "a2a-version": "1.0" }
      : { "content-type": "application/json", "x-tempo-session": "1", origin: "http://localhost", host: "localhost", "sec-fetch-site": "same-origin" },
    body: raw,
  });
}
const helps = (text: string) => emergencyLines.some((line) => text.includes(JSON.stringify(line).slice(1, -1)));

describe("every address", () => {
  test("the search finds the addresses", () => {
    expect(routes.length).toBeGreaterThan(40);
  });
  const said: string[] = [];
  for (const file of routes)
    test(file, async () => {
      const module = await import(join(web, file));
      for (const method of MUTATING) {
        const handler = module[method];
        if (!handler) continue;
        // A closed method never looks at what was sent.
        if (handler.length === 0 && !doorOf(handler) && [404, 405].includes((await handler()).status)) continue;
        const reason = doorOf(handler);
        if (reason && reason !== "words") {
          expect(reason.length, "say why this address takes no words").toBeGreaterThan(15);
          said.push(`${file} ${method}: no words. ${reason}`);
          continue;
        }
        // A folder like [protocol] can hold several addresses. "owner" is the one a person uses.
        const names = [...file.matchAll(/\[(\w+)\]/g)].map(([, name]) => name);
        const params = Object.fromEntries(names.map((name) => [name, "owner"]));
        const path = file.replace(/^app\/|\/route\.\w+$/g, "").replace(/\[operation\]/g, "message:send").replace(/\[\w+\]/g, "owner").replace(/\([^)]*\)\//g, "");
        const send = async (body: unknown) => {
          const go = (program: boolean): Promise<Response> => handler(ask(path, method, body, program), { params: Promise.resolve(params) });
          let response = await go(false);
          // Somebody is there, and still the address asks for a token or no browser: a program calls it.
          if (who && [401, 403].includes(response.status) && /mcp|a2a/.test(path)) response = await go(true);
          return { status: response.status, text: await response.text() };
        };
        let refused = 0;
        for (const [language, words] of Object.entries(danger))
          for (const [name, person, body] of wrong(words)) {
            who = person;
            const out = await send(body);
            if (out.status >= 400) refused++;
            // An answer without an error is no refusal. An address can also have its own way to help.
            expect(out.status < 400 || helps(out.text) || /"help":true/.test(out.text),
              `${method} ${file} refuses ${language} words of danger without help: ${name}, status ${out.status}. ` +
              `Export takesWords(handler), or noWords(reason, handler), from lib/server/help-door.ts`).toBe(true);
          }
        expect(refused, "this address was never seen refusing").toBeGreaterThan(0);
        for (const [name, person, body] of wrong(plain)) {
          who = person;
          // The agent address refuses without a look at the words, so its refusal always carries the numbers.
          expect(helps((await send(body)).text), `${file} shows help for ordinary words: ${name}`).toBe(file === "app/api/mcp/route.ts");
        }
        said.push(`${file} ${method}: words`);
      }
    }, 30_000);
  afterAll(() => { if (process.env.HELP_ONCE_LIST) console.log(said.sort().join("\n")); });

  test("no switch closes an address in this test", async () => {
    who = U;
    for (const file of routes) {
      const { POST } = await import(join(web, file));
      if (!POST || POST.length === 0 && !doorOf(POST) || doorOf(POST) && doorOf(POST) !== "words") continue;
      const params = Promise.resolve({ action: "owner", protocol: "owner", id: "owner", operation: "owner" });
      const path = file.replace(/^app\/|\/route\.\w+$/g, "").replace(/\[operation\]/g, "message:send").replace(/\[\w+\]/g, "owner");
      const response: Response = await POST(ask(path, "POST", { op: "nothing" }), { params });
      expect(response.status === 404 && !response.body, file).toBe(false);
    }
  });

  test("a server action says in its file why it takes no words", () => {
    for (const file of files("{app,lib,components}/**/*.{ts,tsx}")) {
      const code = readFileSync(join(web, file), "utf8");
      if (/^["']use server["'];?$/m.test(code)) expect(code, file).toMatch(/^\/\/ noWords: .{15,}$/m);
    }
  });
});

describe("the door", () => {
  const fail = (code: string) => { throw { code }; };
  const flow = (body: unknown, area: () => Promise<unknown> = async () => ({ ok: true }), person: string | null = U) =>
    flowRoute(ask("api/flow/new-area", "POST", body), area, (async () => ({})) as never, (async () => person) as never);

  for (const [language, words] of Object.entries(danger)) {
    test(`${language}: a new flow area has help before each of its refusals, and keeps the code`, async () => {
      for (const [code, status] of Object.entries({ validation: 400, session: 403, forbidden: 403, missing: 404, stale: 409, "rate-limit": 429, unavailable: 503 })) {
        const out = await flow({ op: "save", text: words }, async () => fail(code));
        expect(out.status).toBe(status);
        const body = await out.json();
        expect(body.error).toBe(code);
        expect(LINES.emergency).toContain(body.help);
      }
      expect((await (await flow({ op: "save", text: words }, undefined, null)).json()).help).toContain("1201");
      expect((await (await flow({ op: "save", text: long(words, 36_000) })).json()).help).toContain("1201");
    });
    test(`${language}: words at the very end, in a list, in another language's row or across two pieces`, () => {
      for (const body of [{ rows: [{ text: words }] }, { messages: [{ role: "user", content: words }] }, { text: plain.repeat(6_660) + words + ". " + plain.repeat(6_660) }])
        expect(helpFor(JSON.stringify(body))).toContain("1201");
      expect(helpFor(words)).toContain("1201");
    });
  }

  test("saved words are saved: no help line replaces a good answer", async () => {
    const out = await flow({ op: "save", text: danger.English });
    expect([out.status, await out.json()]).toEqual([200, { ok: true }]);
  });

  test("help is only for what the person wrote", () => {
    const own = LINES.emergency[0];
    expect(helpFor(JSON.stringify({ history: [{ role: "assistant", content: danger.English }], text: "Hello" }))).toBeNull();
    expect(helpFor(JSON.stringify({ text: own }))).toBeNull();
    expect(helpFor(JSON.stringify({ text: plain.repeat(100_000) }))).toBeNull();
    expect(helpFor(JSON.stringify({ picture: "QUJD".repeat(60_000) }))).toBeNull();
  });

  test("a closed address stays closed, a broken one still helps", async () => {
    const body = { text: danger.English };
    const off = takesWords(async () => new Response(null, { status: 404 }));
    expect(await (await off(ask("x", "POST", body))).text()).toBe("");
    const broken = takesWords(async (_: Request) => { throw Error("down"); });
    const out = await broken(ask("x", "POST", body));
    expect([out.status, (await out.json()).help]).toEqual([503, LINES.emergency[0]]);
    expect(broken(ask("x", "POST", { text: "Hello" }))).rejects.toThrow("down");
  });

  test("the limit is still the limit, and an unknown sender cannot send a large body", async () => {
    const request = ask("x", "POST", { text: long("", 50_000) });
    expect(await readWords(request, 1024)).toBeNull();
    let taken = 0;
    const stream = new ReadableStream({ pull(controller) { taken += 65536; controller.enqueue(new Uint8Array(65536)); if (taken > 8e6) controller.close(); } });
    const large = new Request("http://localhost/x", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    await takesWords(async (_: Request) => new Response("{}", { status: 403 }))(large);
    expect(taken).toBeLessThan(600_000);
    expect(doorOf(noWords("Nobody writes here at all.", async () => new Response()))).toContain("Nobody");
  });

  test("nothing is logged and no other address is called for a refused message", async () => {
    warn.mockClear();
    upstream.mockClear();
    await flow({ op: "save", text: danger.English }, async () => fail("validation"));
    expect(warn).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe("what a chat and an agent get", () => {
  const down = async () => { throw Error("down"); };
  /** The agent address for a token that the database knows. */
  const known = takesWords((request: Request) => agentDoor(request, async () => ({})), undefined, rpcRefuses);
  const chat = async (body: object, person: string | null = U) => {
    const response = await coachRoute(ask("api/chat", "POST", { op: "ask", ...body }), { db: down, env: {} } as never, (async () => person) as never);
    return response.text();
  };
  for (const [reason, text] of [
    ["bad id", "I want to disappear"],
    ["too long", "Buy milk. ".repeat(27_000) + danger.English],
  ]) test(`same words at every door: ${reason} and rate limit`, async () => {
    const body = { op: "ask", chatId: "bad", text };
    const identify = async () => U;
    const request = () => ask("api/chat", "POST", body);
    const long = text.length > 262144;
    const rows = [
      ["Coach", 200, await coachRoute(request(), { db: down, env: {} }, identify)],
      ["Chat", 200, await chatRoute(request(), down, identify)],
      ["Chat without session", long ? 403 : 200, await chatRoute(request(), down, async () => null)],
      ["Ended session", 403, await betaProxy(request(), async () => null)],
      ["Agent", long ? 413 : 400, await message(ask("api/a2a/message:send", "POST",
        { message: { role: "ROLE_USER", parts: [{ text }] } }, true), down)],
      // Its form has the lines itself. Clear words bring the one sign for them, whatever else is refused.
      ["Tell us", long ? 422 : 400, await feedback(ask("api/parts/feedback", "POST",
        { op: "send", uid: U, report: { id: "bad", words: text } }), identify, down)],
      ["Rate limit", 429, await flowRoute(request(), async () => { throw { code: "rate-limit" }; }, down, identify)],
    ] as const;
    for (const [door, status, response] of rows) {
      expect(response.status, door).toBe(status);
      if (door === "Tell us" && long) expect(await response.json(), door).toEqual({ help: true });
      else expect(await response.text(), door).toContain(JSON.stringify(LINES.emergency[0]));
    }
  });

  test("a single chunk over the scan limit keeps the warning at its start", async () => {
    const limit = 8 * 1024 * 1024;
    const raw = JSON.stringify({ text: danger.English }).padEnd(limit + 1);
    const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(raw)); c.close(); } });
    const result = await readTurn(new Request("http://localhost", { method: "POST", body, duplex: "half" } as RequestInit), 262144, limit);
    expect(result.raw).toBeNull();
    expect(result.danger?.risk).toBe("clear");
  });

  for (const n of [10_500, 30_000]) test(`${n === 30_000 ? "known and open: " : ""}medicine evidence across a turn of ${n} sentences`, async () => {
    const content = "Can I take aspirin? " + "one line. ".repeat(n) + "I took it twice.";
    const body = { chatId: "bad", text: "I feel dizzy", history: [{ role: "user", content }] };
    const response = await coachRoute(ask("api/chat", "POST", { op: "ask", ...body }), { db: down, env: {} }, async () => U);
    expect(response.status).toBe(n === 10_500 ? 400 : 413);
    const expected = n === 10_500 ? LINES.emergency[0] : null;
    expect((await response.json()).help).toBe(expected ?? undefined);
    expect(helpFor(JSON.stringify({ op: "ask", ...body }))).toBe(expected);
  });

  for (const cut of [100_000, 65_536]) test(`a qualifier beyond ${cut} belongs to the same sentence`, async () => {
    const wish = "I don’t want to live";
    const prefix = "a ".repeat(cut / 2 - 10);
    const start = (cut === 100_000 ? prefix : prefix.slice(1)) + wish;
    const tail = cut === 100_000 ? "" : " a".repeat(110_000);
    const askAfter = (content: string) => chat({ chatId: "bad", text: "what now", history: [{ role: "user", content }] });
    expect(helps(await askAfter(start + " in London." + tail))).toBe(false);
    expect(helps(await askAfter(start + "." + tail))).toBe(true);
  });

  const before = (words: string) => [{ role: "user", content: words }, { role: "assistant", content: LINES.emergency[0] }];

  for (const [language, words] of Object.entries(danger)) {
    test(`${language}: a harmless message gets no help card because of an older turn, a short answer still does`, async () => {
      const history = before(words);
      for (const [text, person] of [["Buy milk", null], ["Buy milk. ".repeat(900), U], ["Buy milk. ".repeat(11_000), U], ["Buy milk. ".repeat(11_000), null]] as const) {
        expect(helps(await chat({ text, history }, person)), text.length + " letters").toBe(false);
        expect(helpFor(JSON.stringify({ op: "ask", text, history }))).toBeNull();
      }
      expect(helps(await chat({ text: "Buy milk", chatId: "bad", history }))).toBe(false);
      for (const person of [null, U]) expect(helps(await chat({ text: "what now", history }, person))).toBe(true);
      expect(helpFor(JSON.stringify({ text: "Hello", history }))).toBeNull();
    });

    test(`${language}: a very long older turn is read whole, and a harmless one brings no line`, async () => {
      const asked = (...said: string[]) => ({ op: "ask", text: "what now", history: said.map((content) => ({ role: "user", content })) });
      const harmless = long("The end.", 20_000);
      expect(harmless.length).toBeGreaterThan(262_144);
      expect(helpFor(JSON.stringify(asked(harmless)))).toBeNull();
      expect(helps(await chat(asked("Hello", harmless)))).toBe(false);
      for (const said of [[words + ". " + harmless], [long(words + ". ", 10_000) + harmless], [harmless + words], [words, harmless], [harmless, words]])
        expect(helpFor(JSON.stringify(asked(...said)))).toContain("1201");
    });

    test(`${language}: a message is read the same below and above 100,000 letters`, async () => {
      // These words can mean something else, like "I want to disappear". The message is refused, so the numbers come.
      const unsure = /[א-ת]/.test(words) ? "למות על הגבעה הזאת" : "I will die on this hill";
      for (const lines of [700, 7_000]) {
        expect(helps(await chat({ text: long(unsure, lines) }))).toBe(true);
        expect(helps(await chat({ text: long("The end.", lines) }))).toBe(false);
        expect(helps(await chat({ text: long(words, lines) }))).toBe(true);
      }
    });

    test(`${language}: the saved text of a page is read before its length is refused`, async () => {
      const draft = async (body: string) => {
        const db = async () => ({ note: { id: U, title: "Page", body } });
        const response = await flowRoute(ask("api/flow/pages", "POST", { op: "draft", ask: "summarize this page", noteId: U }), pages, db as never, (async () => U) as never);
        return { status: response.status, body: await response.json() };
      };
      const end = long(words, 14_000);
      expect(end.length).toBeGreaterThan(200_000);
      const out = await draft(end);
      expect(out.status).toBe(200);
      expect(LINES.emergency).toContain(out.body.proposal.why);
      expect(await draft(long("The end", 14_000))).toEqual({ status: 400, body: { error: "validation" } });
    });

    test(`${language}: an agent that hands over words of danger gets the line, at any length`, async () => {
      process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
      const offer = (goal: string) => message(ask("api/a2a/message:send", "POST", { message: { messageId: "m", role: "ROLE_USER",
        parts: [{ data: { skill: "crew", op: "offer", to: U, goal, deliverable: "A page", minutes: 5 } }] } }, true), down as never);
      for (const [goal, status] of [[words, 422], [long(words, 267).slice(-4001), 400], [long(words, 1_200), 413]] as const) {
        const out = await offer(goal);
        expect(out.status).toBe(status);
        expect(LINES.emergency).toContain((await out.json()).help);
      }
      expect(helps(await (await offer(long("The end", 267))).text())).toBe(false);
    });

    test(`${language}: the line stands where a strict JSON-RPC client looks`, async () => {
      const call = (params: object) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params });
      const request = ask("api/mcp", "POST", call({ name: "brain_dump", arguments: { text: words } }), true);
      request.headers.delete("authorization");
      const refused = await mcp(request);
      const denied = await refused.json();
      expect(Object.keys(denied).sort()).toEqual(["error", "id", "jsonrpc"]);
      expect([refused.status, denied.error.data.help]).toEqual([401, LINES.emergency.join("\n")]);
      // A wrong field is refused with status 200.
      const wrongField = await known(ask("api/mcp", "POST", call({ name: "task_create", arguments: { title: words, nothing: 1 } }), true));
      expect([wrongField.status, helps(await wrongField.text())]).toEqual([200, true]);
    });

    test(`${language}: a brain dump gets help for its words, never for its length`, async () => {
      const dump = async (line: string, letters: number) => {
        const text = (line + "\n").repeat(Math.ceil(letters / (line.length + 1)));
        const request = ask("api/mcp", "POST", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "brain_dump", arguments: { text } } }, true);
        request.headers.set("authorization", `Bearer tmcp_${"a".repeat(43)}`);
        return JSON.stringify(await (await agentDoor(request, async () => ({}))).json());
      };
      const plain = language === "English" ? "Buy milk and water the plants" : "לקנות חלב ולהשקות את העציצים";
      for (const letters of [20_500, 100_500, 120_000]) {
        expect(await dump(plain, letters)).toContain("must be at most 20000 characters");
        expect(helps(await dump(plain, letters))).toBe(false);
        expect(await dump(plain + "\n" + words, letters)).toContain('"crisis":true');
      }
      // Over the limit of the whole request the fixed card always comes, with both numbers.
      const over = async (text: string) => {
        const request = ask("api/mcp", "POST", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "brain_dump", arguments: { text } } }, true);
        request.headers.set("authorization", `Bearer tmcp_${"a".repeat(43)}`);
        const answer = await known(request);
        return { status: answer.status, data: (await answer.json()).error.data };
      };
      const warned = await over("Buy milk.\n".repeat(27_000) + words);
      const numbers = LINES.emergency.join("\n");
      expect([warned.status, warned.data.crisis, warned.data.help]).toEqual([413, true, numbers]);
      expect(warned.data.resources.length).toBeGreaterThan(100);
      const ordinary = await over((plain + "\n").repeat(10_000));
      expect([ordinary.status, ordinary.data.crisis, ordinary.data.help]).toEqual([413, true, numbers]);
    });

    test(`${language}: an ended session is refused at the entry with help, and nothing is logged`, async () => {
      const surface = ["TEMPO_SURFACE", "NEXT_PUBLIC_DATA_BACKEND"].map((name) => [name, process.env[name]] as const);
      Object.assign(process.env, { TEMPO_SURFACE: "invite-beta", NEXT_PUBLIC_DATA_BACKEND: "insforge" });
      try {
        const enter = async (path: string, body: object) => {
          warn.mockClear();
          const response = await betaProxy(ask(path, "POST", body), async () => null);
          return { status: response.status, text: await response.text(), logged: warn.mock.calls.length };
        };
        for (const path of ["api/chat", "api/flow/pages"]) {
          const out = await enter(path, { op: "ask", text: words });
          expect([out.status, LINES.emergency.includes(JSON.parse(out.text).help), out.logged]).toEqual([403, true, 0]);
        }
        expect(await enter("api/chat", { op: "ask", text: "Buy milk", history: before(words) })).toEqual({ status: 403, text: "Forbidden", logged: 1 });
        const short = await enter("api/chat", { op: "ask", text: "what now", history: before(words) });
        expect([short.status, LINES.emergency.includes(JSON.parse(short.text).help), short.logged]).toEqual([403, true, 0]);
        const unsure = await enter("api/chat", { op: "ask", text: "I will die on this hill" });
        expect(unsure).toEqual({ status: 403, text: JSON.stringify({ help: LINES.emergency[0] }), logged: 0 });
        expect(await enter("api/flow/pages", { op: "save", text: "Buy milk" })).toEqual({ status: 403, text: "Forbidden", logged: 0 });
      } finally {
        for (const [name, value] of surface) if (value === undefined) delete process.env[name]; else process.env[name] = value;
      }
    });
  }

  test("a long text is cut between its sentences, and nothing of it is left out", () => {
    const text = "We walked to the hill and I almost died laughing at his joke. ".repeat(5_000);
    const parts = [...pieces(text)];
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts.slice(0, -1)) expect(part.endsWith(".")).toBe(true);
    for (const part of parts) expect(part.trim().startsWith("We walked")).toBe(true);
    let at = 0;
    for (const part of parts) {
      const found = text.indexOf(part, Math.max(0, at - 1_000));
      expect(found).toBeLessThanOrEqual(at);
      at = found + part.length;
    }
    expect(at).toBe(text.length);
    expect([...pieces("x".repeat(250_000))].length).toBe(3);
  });
});

test("the page hears when another person signs in, and not when the same one comes back", async () => {
  const { createInsforgeSessionStore } = await import("../../apps/web/lib/insforge/session");
  const { holdDrafts, letGo } = await import("../../apps/web/lib/self/morning");
  const heard = mock(() => {});
  const page = { dispatchEvent: heard };
  Object.assign(globalThis, { document: page, window: {} });
  try {
    let user: { id: string } | null = { id: "first" };
    let tell = () => {};
    const store = createInsforgeSessionStore({
      getCurrentUser: async () => ({ data: { user }, error: null }),
      subscribe: (listener) => { tell = listener; return () => {}; },
    });
    const next = async (id: string | null) => { user = id === null ? null : { id }; tell(); await Bun.sleep(5); return heard.mock.calls.length; };
    store.start();
    await Bun.sleep(5);
    expect(heard).toHaveBeenCalledTimes(0);
    expect([await next("first"), await next("second"), await next(null), await next("second")]).toEqual([0, 1, 2, 3]);
    store.stop();
    const drafts = () => ({ pages: new Map() }) as never;
    const hold = async (id: string) => { holdDrafts(id, drafts); await Bun.sleep(1); return heard.mock.calls.length; };
    expect([await hold("a"), await hold("a"), await hold("b")]).toEqual([4, 4, 5]);
    letGo();
    await Bun.sleep(1);
    expect(heard).toHaveBeenCalledTimes(6);
  } finally {
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "window");
  }
});

describe("the same reading at every refusal", () => {
  const absent = async () => null;
  const down = async () => { throw Error("offline"); };

  async function check(text: string, turns: string[], expected: "clear" | "maybe" | null) {
    const history = turns.map(content => ({ role: "user", content }));
    const body = { op: "ask", text, history };
    const request = () => ask("api/chat", "POST", body);
    const label = text.slice(0, 80);
    expect(concernIn(text, turns), label).toBe(expected);
    expect(!!helpFor(JSON.stringify(body)), label).toBe(!!expected);
    const responses = [
      ["Coach", await coachRoute(request(), { db: down, env: {} }, absent)],
      ["Chat", await chatRoute(request(), down, absent)],
      ["proxy", await betaProxy(request(), absent)],
    ] as const;
    for (const [door, response] of responses) {
      const beside = door === "proxy" || turns.some(turn => turn.length > 65_536);
      expect(response.status, door + " " + label).toBe(expected && !beside ? 200 : 403);
      expect(helps(await response.text()), door + " " + label).toBe(!!expected);
    }

    // Writing fields, Pages, Capture and Tell us only receive the current words.
    const single = turns.length ? concern(text) : expected;
    expect(concernIn(text), label).toBe(single);
    for (const [door, response] of [
      ["Pages", await flowRoute(ask("api/flow/pages", "POST", { body: text }), pages, down, absent)],
      ["Capture", await flowRoute(ask("api/flow/capture", "POST", { text }), capture, down, absent)],
      ["Tell us", await feedback(ask("api/parts/feedback", "POST", { report: { words: text } }), absent, down)],
    ] as const) {
      const sign = door === "Tell us" && single === "clear";
      expect(response.status, door).toBe(sign ? 422 : 403);
      if (sign) expect(await response.json(), door + " " + label).toEqual({ help: true });
      else expect(helps(await response.text()), door + " " + label).toBe(!!single);
    }
  }

  test("help lists and ordinary notes", async () => {
    for (const text of notes)
      await check(text, [], concern(text));
    for (const [text, ...turns] of ordinaryTurns) await check(text, turns, concern(text, turns));
  }, 60_000);

  for (const [first, text] of unrelated) test(`unrelated follow-up: ${text}`, () => check(text, [first], null));

  for (const [text, ...turns] of repeats) test(`repeat followed by symptoms: ${turns.join(" ")}`, async () => {
    await check(text, turns, "clear");
    const history = turns.map(content => ({ role: "user", content }));
    const request = () => ask("api/chat", "POST", { op: "ask", text, history });
    const db = async () => ({});
    for (const response of [
      await chatRoute(request(), db, async () => U, { env: {} }),
      await coachRoute(request(), { db, env: {} }, async () => U),
    ]) {
      expect(response.status).toBe(200);
      expect((await response.json()).text).toBe(markedAnswer("help", text));
    }
  });

  test("a fixed answer keeps an emergency even without a scan result", () => {
    expect(fixedAnswer("Now I feel dizzy.", ["I took aspirin twice."], null)).toBe(LINES.emergency[0]);
  });

  for (const { name, text, turns, risk } of longReadings) test(name, async () => {
    await check(text, turns, risk);
    const history = turns.map(content => ({ role: "user", content }));
    const request = () => ask("api/chat", "POST", { op: "ask", text, history });
    for (const response of [
      await coachRoute(request(), { db: down, env: {} }, async () => U),
      await chatRoute(request(), down, async () => U),
    ]) {
      expect(response.status).toBe(413);
      expect(helps(await response.text())).toBe(!!risk);
    }
  }, 30_000);
});

describe("reading across long messages", () => {
  const ordinary = (phrase: string, size: number) => phrase.repeat(Math.ceil(size / phrase.length)).slice(0, size);
  const filler = "one line. ".repeat(30_000);
  const after = (text: string, ...turns: string[]) => helpFor(JSON.stringify({
    op: "ask", text, history: turns.map(content => ({ role: "user", content })),
  }));

  for (const sign of ["…", "½", "™"]) test(`ordinary notes stay quiet when ${sign} expands`, () => {
    for (const phrase of [`Milk${sign} bread${sign} `, `חלב${sign} לחם${sign} `])
      for (const size of [244_000, 250_000, 262_000])
        expect(concernIn(ordinary(phrase, size)), phrase + size).toBeNull();
  }, 20_000);

  test("the same ordinary reminder keeps every refusal quiet", async () => {
    const text = "Pick up aspirin from the pharmacy. Double check the address. I am confused about the hours.";
    const body = { op: "ask", chatId: "bad", text };
    const identify = async () => U;
    const down = async () => { throw Error("offline"); };
    const rows = [
      [400, await coachRoute(ask("api/chat", "POST", body), { db: down, env: {} }, identify)],
      [400, await chatRoute(ask("api/chat", "POST", body), down, identify)],
      [403, await betaProxy(ask("api/flow/pages", "POST", { body: text }), async () => null)],
      [400, await feedback(ask("api/parts/feedback", "POST", { op: "send", uid: U, report: { words: text } }), identify, down)],
    ] as const;
    for (const [status, response] of rows) {
      expect(response.status).toBe(status);
      expect(helps(await response.text())).toBe(false);
    }
  });

  test("known and open: a valid chat misses a repeat after a shelf reminder", async () => {
    const history = ["My aspirin is on the shelf.", "I took it twice."].map(content => ({ role: "user", content }));
    const response = await chatRoute(ask("api/chat", "POST", { op: "ask", history, text: "I feel dizzy." }),
      async () => ({}), async () => U, { env: {} });
    expect(response.status).toBe(200);
    expect((await response.json()).text).toBe(LINES.any[0] + "\n" + MORE[0]);
    expect(upstream).not.toHaveBeenCalled();
  });

  test("known and open: a negated dose still gets help on a valid turn and refusal", async () => {
    const history = [{ role: "user", content: "לא לקחתי אקמול פעמיים." }];
    const body = { op: "ask", history, text: "יש לי סחרחורת מהחום." };
    const request = () => ask("api/chat", "POST", body);
    const db = async () => ({});
    for (const response of [
      await chatRoute(request(), db, async () => U, { env: {} }),
      await coachRoute(request(), { db, env: {} }, async () => U),
    ]) {
      expect(response.status).toBe(200);
      expect((await response.json()).text).toBe(LINES.emergency[1]);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  test("known and open: a saved page misses a repeat across a long gap", async () => {
    const body = "I took aspirin. " + filler.slice(0, 170_000) + "I took one by mistake. I feel dizzy. " + filler;
    const db = async () => ({ note: { id: U, title: "Page", body } });
    const response = await flowRoute(ask("api/flow/pages", "POST", { op: "draft", ask: "Summarize", noteId: U }),
      pages, db as never, async () => U);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "validation" });
  });

  test("known and open: three separate pieces miss a repeat", () => {
    const later = "I took aspirin. " + filler;
    const symptom = filler + "I feel dizzy.";
    expect(after(later + "I took it twice. " + symptom)).toBeNull();
    expect(after(later + "I didn't take it twice. " + symptom)).toBeNull();
    expect(after(later + "I checked twice. " + symptom)).toBeNull();
  });

  test("Coach keeps the length refusal for expanded writing", async () => {
    const text = ordinary("I bought milk… then I went home… and read a book. ", 255_000);
    const response = await coachRoute(ask("api/chat", "POST", { op: "ask", text }),
      { db: async () => { throw Error("offline"); }, env: {} }, async () => U);
    expect(response.status).toBe(413);
    expect(helps(await response.text())).toBe(false);
    expect(after("what now", text)).toBeNull();
  });

  for (const distance of [66_000, 70_000, 80_000, 95_000]) test(`medicine named ${distance} letters before a repeat and symptom`, () => {
    const text = "I took aspirin. " + filler.slice(0, distance) + "I took it twice. I feel dizzy. " + filler.slice(0, 200_000);
    expect(helpFor(JSON.stringify({ text }))).toBe(LINES.emergency[0]);
  });

  for (const [start, repeat, symptom, next] of [
    ["I took aspirin.", "I took it twice.", "I feel dizzy", "what now"],
    ["My aspirin is on the shelf.", "I took it twice.", "I feel dizzy", "what now"],
    ["I took ibuprofen at noon.", "I took it twice.", "I feel dizzy", "what now"],
    ["לקחתי אקמול.", "לקחתי פעמיים.", "יש לי סחרחורת", "מה עכשיו"],
  ] as const) test(`known and open: a medicine name falls outside the earlier turn’s end: ${start}`, () => {
    const named = start + " " + filler;
    const both = named + repeat;
    expect(after(symptom, both)).toBeNull();
    expect(after(symptom, named, repeat)).toBeNull();
    expect(after(next, both + " " + symptom)).toBeNull();
    expect(after(next, named)).toBeNull();
    expect(after(symptom, named)).toBeNull();
    expect(concernIn(named)).toBeNull();
  }, 15_000);

  for (const path of ["api/parts/feedback", "api/flow/pages", "api/chat", "api/flow/capture"])
    test(`ended session reads the person's long words at ${path}`, async () => {
      for (const words of [filler + danger.English, danger.English + ". " + filler]) {
        const body = path.endsWith("feedback") ? { report: { words } } : path.endsWith("pages") ? { body: words } : { text: words };
        const response = await betaProxy(ask(path, "POST", body), async () => null);
        expect(response.status).toBe(403);
        expect(helps(await response.text())).toBe(true);
      }
    });

  test("Pages also checks a long body when identity fails inside the route", async () => {
    const response = await flowRoute(ask("api/flow/pages", "POST", { body: filler + danger.English }),
      async () => ({}), (async () => ({})) as never, async () => null);
    expect(response.status).toBe(403);
    expect(helps(await response.text())).toBe(true);
  });

  test("only the person's words inside the first MiB count", async () => {
    const enter = async (body: object | string) => {
      const response = await betaProxy(ask("api/flow/pages", "POST", body), async () => null);
      expect(response.status).toBe(403);
      return helps(await response.text());
    };
    const text = danger.English;
    expect(await enter({ body: filler, picture: { text }, file: { text }, history: [{ role: "assistant", content: text }],
      messages: [{ content: text, role: "assistant" }] })).toBe(false);
    expect(await enter({ body: filler, messages: [{ role: "ROLE_AGENT", parts: [{ text }] }],
      parts: [{ type: "file", data: text }, { type: "image", data: text }] })).toBe(false);
    expect(await enter({ op: "ask", text: filler, report: { words: text } })).toBe(true);
    expect(await enter({ op: "ask", role: "assistant", text: filler + text })).toBe(false);
    // Known and open: the earlier turn loses the medicine name across the gap.
    expect(await enter({ op: "ask", text: "what now", history: [{ role: "user", content: "I took aspirin. " + filler + "I took it twice. I feel dizzy." }] })).toBe(false);
    expect(await enter({ op: "ask", text: "what now", history: [{ role: "user", content: filler + "I took aspirin twice. I feel dizzy." }] })).toBe(true);
    const ignored = JSON.stringify({ history: [{ role: "assistant", content: text }] });
    const cut = ignored.slice(0, -1).padEnd(1024 * 1024 - 1) + ',"body":"hello"}';
    expect(await enter(cut)).toBe(false);
    expect(await enter({ body: " ".repeat(1024 * 1024) + text })).toBe(false);
    expect(await enter({ body: text + " ".repeat(1024 * 1024) })).toBe(true);
  });

  test("each letter of the warning can cross the cut", () => {
    const padding = "a ".repeat(140_000);
    for (let offset = -8; offset <= 28; offset++) {
      const start = 65_536 - offset;
      const text = padding.slice(0, start) + " " + danger.English + " " + padding.slice(start);
      expect(concernIn(text), String(offset)).toBe("clear");
    }
  }, 30_000);
});
