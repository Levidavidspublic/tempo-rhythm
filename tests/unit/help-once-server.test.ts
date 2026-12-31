// Every address of the server gives help before it refuses words of danger. The list comes from the code:
// a new route.ts is asked too, and is red when it stands beside the shared door (apps/web/lib/server/help-door.ts).
import { afterAll, beforeAll, describe, expect, mock, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { doorOf, helpFor, noWords, readWords, takesWords } from "../../apps/web/lib/server/help-door";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";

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
function ask(path: string, method: string, body: unknown) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const url = "http://localhost/" + path;
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json", "x-tempo-session": "1", origin: "http://localhost", host: "localhost", "sec-fetch-site": "same-origin" },
    body: raw,
  });
}
const helps = (text: string) => LINES.emergency.some((line) => text.includes(JSON.stringify(line).slice(1, -1)));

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
        const path = file.replace(/^app\/|\/route\.\w+$/g, "").replace(/\[\w+\]/g, "owner").replace(/\([^)]*\)\//g, "");
        const send = async (body: unknown) => {
          const response: Response = await handler(ask(path, method, body), { params: Promise.resolve(params) });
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
          expect(helps((await send(body)).text), `${file} shows help for ordinary words: ${name}`).toBe(false);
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
      const path = file.replace(/^app\/|\/route\.\w+$/g, "").replace(/\[\w+\]/g, "owner");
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
      for (const body of [{ rows: [{ text: words }] }, { history: [{ role: "user", content: words }] }, { text: plain.repeat(6_660) + words + ". " + plain.repeat(6_660) }])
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
