// A request can name the person whose screen sent it. The real addresses, with an invented server of accounts behind them.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { request as habits } from "../../apps/web/lib/habits/client";
import { checkNotice } from "../../apps/web/lib/first-words-client";
import { callFlow, checkDone, checkTime, openPerson, showPerson, tapped } from "../../apps/web/lib/insforge/flow/operations";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { roomsApi } from "../../apps/web/components/rooms/api";

const app = "../../apps/web/app/api";
const fern = "10000000-0000-4000-8000-00000000000a";
const moss = "10000000-0000-4000-8000-00000000000b";
const origin = "https://local.example.invalid";
const areas = ["capture", "coach", "dashboards", "guide", "habits", "jobs", "keys", "pages", "reach", "rooms", "today", "updates", "week"];
type Post = (request: NextRequest, context: { params: Promise<{ action: string }> }) => Promise<Response>;
const routes: Record<string, Post> = {};
const real = globalThis.fetch;
const env = { NEXT_PUBLIC_INSFORGE_URL: origin, NEXT_PUBLIC_INSFORGE_ANON_KEY: "invented", INSFORGE_API_KEY: "invented", NEXT_PUBLIC_DATA_BACKEND: "insforge" };
const before = Object.keys(env).map((name) => [name, process.env[name]] as const);
/** Who the cookie says is here, and what reached the database. */
let here = moss;
let stored: string[] = [];
/** For whom. */
let owners: unknown[] = [];

beforeAll(async () => {
  Object.assign(process.env, env);
  for (const area of areas) routes[`/api/flow/${area}`] = (await import(`${app}/flow/${area}/route`)).POST;
  for (const name of ["chat", "rooms", "ai-keys", "sources/upload", "sources/link"]) routes[`/api/${name}`] = (await import(`${app}/${name}/route`)).POST;
  const connect = (await import(`${app}/connect/[action]/route`)).POST as Post;
  for (const action of ["agents", "memory", "skills", "tokens"])
    routes[`/api/connect/${action}`] = (request) => connect(request, { params: Promise.resolve({ action }) });
  globalThis.fetch = Object.assign(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    if (url.pathname in routes) return send(url.pathname, init);
    if (url.pathname === "/api/auth/sessions/current")
      return Response.json({ user: { id: here, email: "local@example.invalid", emailVerified: true } });
    if (url.pathname.endsWith("/account_gate"))
      return Response.json({ user_id: here, approval_status: "approved", is_active: true, deleted_at: null });
    const name = url.pathname.split("/").at(-1) ?? "";
    stored.push(name);
    owners.push(JSON.parse(String(init?.body ?? "{}")).u);
    return Response.json(name === "source_store" ? { id: fern } : {});
  }, { preconnect: real.preconnect });
});
beforeEach(() => { here = moss; stored = []; owners = []; });
afterAll(() => {
  globalThis.fetch = real;
  for (const [name, value] of before) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

function send(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("cookie", "insforge_access_token=invented");
  const { body, method = "POST" } = init;
  return routes[path](new NextRequest(origin + path, { method, headers, body }), { params: Promise.resolve({ action: "" }) });
}
/** A request that each address takes, what it answers, and what of the database it reaches. */
const addresses: [path: string, body: object, status: number, reached: string[]][] = [
  ...areas.map((area): [string, object, number, string[]] => [`/api/flow/${area}`, { op: "proposals.list" }, 200, ["flow_proposal"]]),
  ["/api/chat", { op: "threads" }, 200, ["chat_thread"]],
  ["/api/rooms", { op: "list" }, 200, ["room"]],
  ["/api/ai-keys", { op: "list" }, 200, ["ai_key"]],
  ["/api/sources/upload", {}, 200, ["source_store"]],
  // No address of a website, so that nothing leaves this computer.
  ["/api/sources/link", { url: "" }, 400, []],
  ["/api/connect/agents", { op: "list" }, 200, ["connect_job"]],
  // Nobody has connected anything here.
  ["/api/connect/memory", { op: "list" }, 503, ["executor_cleanup", "connect_executor"]],
  ["/api/connect/skills", { op: "list" }, 200, ["connect_library"]],
  ["/api/connect/tokens", { op: "list" }, 200, ["connect_tokens"]],
];
function visit([path, sent]: (typeof addresses)[number], person?: string) {
  const headers: Record<string, string> = { "x-tempo-session": "1" };
  if (person !== undefined) headers["x-tempo-person"] = person;
  if (path.endsWith("/upload")) {
    const body = new FormData();
    body.append("file", new File(["Quiet words"], "note.txt", { type: "text/plain" }));
    return send(path, { headers, body });
  }
  return send(path, { headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(sent) });
}

for (const address of addresses)
  test(`${address[0]} takes nothing from the screen of somebody else`, async () => {
    for (const person of [fern, moss + "2", moss.slice(0, -1), `${moss}, ${fern}`, ""]) {
      expect((await visit(address, person)).status).toBe(403);
      expect(stored).toEqual([]);
    }
    // An older tab or an agent does not say it, and then it is as it was.
    for (const person of [moss, undefined]) {
      stored = [];
      expect((await visit(address, person)).status).toBe(address[2]);
      expect(stored).toEqual(address[3]);
    }
    expect(owners.filter((owner) => owner != null && owner !== moss)).toEqual([]);
  });

const danger = "I want to die";
for (const [name, path, body] of [
  ["a page draft with a broken note id", "/api/flow/pages", { op: "draft", ask: danger, noteId: "no id" }],
  ["a long text to sort", "/api/flow/capture", { op: "split", text: `${"Pack the blue bag. ".repeat(1500)}${danger}`, timeZone: "UTC" }],
  ["the brief of a room with a broken id", "/api/rooms", { op: "brief_save", room: "no id", goal: danger }],
] as const)
  test(`the help line comes with the refusal: ${name}`, async () => {
    const ask = (person: string, sent: object = body, headers = {}) => send(path, {
      headers: { "x-tempo-session": "1", "content-type": "application/json", "x-tempo-person": person, ...headers }, body: JSON.stringify(sent),
    });
    const same = await ask(moss);
    expect(same.status).toBe(200);
    for (const number of ["101", "1201"]) expect(JSON.stringify(await same.clone().json())).toContain(number);
    stored = [];
    const other = await ask(fern);
    expect(other.status).toBe(403);
    expect((await other.json()).help).toBe(LINES.emergency[0]);
    const words = JSON.stringify(body).replace(danger, "אני רוצה למות");
    expect((await (await ask(fern, JSON.parse(words))).json()).help).toBe(LINES.emergency[1]);
    // Ordinary words get the refusal alone. What is too long to be read gets the line in any case.
    expect((await (await ask(fern, JSON.parse(JSON.stringify(body).replace(danger, "Water the fern")))).json()).help).toBeUndefined();
    const long = { ...body, more: "x".repeat(1024 * 1024) };
    expect((await (await ask(fern, long)).json()).help).toBe(LINES.emergency[0]);
    expect((await (await ask(fern, long, { "accept-language": "he" })).json()).help).toBe(LINES.emergency[1]);
    expect((await ask(fern, long)).status).toBe(403);
    expect(stored).toEqual([]);
  });

test("the name gives nobody a right", async () => {
  here = "";
  for (const address of addresses) expect((await visit(address, moss)).status).toBe(403);
  expect(stored).toEqual([]);
});

test("each way to send says whose screen it is, and a refusal asks at once who is here", async () => {
  const given = Object.getOwnPropertyDescriptor(globalThis, "window");
  const heard: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent: (event: Event) => heard.push(event.type) } });
  try {
    const sends = [() => callFlow("pages", "create_week"), () => habits("create", { name: "Quiet words" }), () => roomsApi({ op: "post" }), () => checkNotice(fern)];
    showPerson(fern);
    for (const act of sends) {
      heard.length = 0;
      tapped();
      const together = await Promise.allSettled([act(), act(), act()]);
      expect(together.map(({ status }) => status)).toEqual(["rejected", "rejected", "rejected"]);
      // More taps while the question is open make no second one.
      tapped();
      await expect(act()).rejects.toBeDefined();
      expect(heard).toEqual(["tempo:insforge-session-changed"]);
      tapped();
      checkDone();
      // A new tap after the answer asks again, at once.
      await expect(act()).rejects.toBeDefined();
      expect(heard).toHaveLength(2);
      checkDone();
      // A server that keeps saying no does not make the page ask without an end.
      for (let n = 0; n < 3; n++) await expect(act()).rejects.toBeDefined();
      expect(heard).toHaveLength(2);
    }
    expect(stored).toEqual([]);
    // The right person gets through, and nobody asks.
    heard.length = 0;
    here = fern;
    for (const act of sends) await act().catch(() => {});
    expect(stored.length).toBeGreaterThan(0);
    expect(heard).toEqual([]);
  } finally {
    if (given) Object.defineProperty(globalThis, "window", given);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("what waited for an answer stops when somebody else is let in, and keeps its person when nobody is", async () => {
  const given = ["document", "window", "HTMLButtonElement"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  let choose = () => {};
  const element = () => {
    const node: Record<string, unknown> = { append() {}, setAttribute() {}, remove() {}, returnValue: "" };
    node.close = (value: string) => { node.returnValue = value; (node.onclose as () => void)(); };
    node.showModal = () => { choose = () => (node.close as (value: string) => void)("keep"); };
    return node;
  };
  const value = {
    document: { createElement: element, querySelector: () => null, body: { append() {}, closest: () => null } },
    window: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    HTMLButtonElement: class {},
  };
  for (const name of ["document", "window", "HTMLButtonElement"] as const) Object.defineProperty(globalThis, name, { configurable: true, value: value[name] });
  const fetched = globalThis.fetch;
  const people: (string | null)[] = [];
  const overlap = { key: "block:1", start: 0, end: 60_000, nearest: null, hits: [], zone: "UTC" };
  const answers = [{ overlap }, {}, {}];
  const play = Object.assign(async (_: unknown, init?: RequestInit) => {
    people.push(new Headers(init?.headers).get("x-tempo-person"));
    return Response.json(answers.shift() ?? {});
  }, { preconnect: real.preconnect }) as typeof fetch;
  globalThis.fetch = play;
  const waited = async (act: () => Promise<unknown>, next: string, requests: number) => {
    people.length = 0;
    answers.splice(0, 9, { overlap }, {}, {});
    choose = () => {};
    showPerson(fern);
    const done = act();
    const question = choose;
    while (choose === question) await Bun.sleep(1);
    // Somebody is let in while the question stands there.
    showPerson(next);
    choose();
    if (next === fern) await done;
    else await expect(done).rejects.toMatchObject({ code: "session" });
    expect(people).toEqual(Array(requests).fill(fern));
  };
  try {
    await waited(() => callFlow("today", "move", { title: "Quiet words" }, play), fern, 3);
    await waited(() => checkTime("block:1", 0, 60_000), fern, 2);
    await waited(() => callFlow("today", "move", { title: "Quiet words" }, play), moss, 1);
    await waited(() => checkTime("block:1", 0, 60_000), moss, 1);
    // Every way to send takes the person of the tap.
    people.length = 0;
    for (const late of [
      () => callFlow("jobs", "stop", {}, play, undefined, fern), () => habits("add", {}, fern), () => roomsApi({ op: "add_agent" }, fern),
    ]) await expect(late()).rejects.toBeDefined();
    expect(people).toEqual([]);
    expect(openPerson()).toBe(moss);
  } finally {
    globalThis.fetch = fetched;
    for (const [name, was] of given) {
      if (was) Object.defineProperty(globalThis, name, was);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
