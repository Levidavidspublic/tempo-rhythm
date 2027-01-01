// A request can name the person whose screen sent it. The real addresses, with an invented server of accounts behind them.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { request as habits } from "../../apps/web/lib/habits/client";
import { checkNotice } from "../../apps/web/lib/first-words-client";
import { callFlow, checkTime, openPerson, showPerson } from "../../apps/web/lib/insforge/flow/operations";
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
    stored.push(url.pathname);
    return Response.json({});
  }, { preconnect: real.preconnect });
});
beforeEach(() => { here = moss; stored = []; });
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
function visit(path: string, person?: string) {
  const headers: Record<string, string> = { "x-tempo-session": "1" };
  if (person !== undefined) headers["x-tempo-person"] = person;
  if (path.endsWith("/upload")) {
    const body = new FormData();
    body.append("file", new File(["Quiet words"], "note.txt", { type: "text/plain" }));
    return send(path, { headers, body });
  }
  return send(path, { headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ op: "proposals.list", text: "Quiet words" }) });
}
const addresses = [
  ...areas.map((area) => `/api/flow/${area}`),
  "/api/chat", "/api/rooms", "/api/ai-keys", "/api/sources/upload", "/api/sources/link",
  "/api/connect/agents", "/api/connect/memory", "/api/connect/skills", "/api/connect/tokens",
];

for (const path of addresses)
  test(`${path} takes nothing from the screen of somebody else`, async () => {
    for (const person of [fern, moss + "2", moss.slice(0, -1), `${moss}, ${fern}`, ""]) {
      expect((await visit(path, person)).status).toBe(403);
      expect(stored).toEqual([]);
    }
    // An older tab or an agent does not say it, and then it is as it was.
    for (const person of [moss, undefined]) expect((await visit(path, person)).status).not.toBe(403);
  });

test("the name gives nobody a right", async () => {
  here = "";
  for (const path of addresses) expect((await visit(path, moss)).status).toBe(403);
  expect(stored).toEqual([]);
});

test("each way to send says whose screen it is, and a refusal asks at once who is here", async () => {
  const given = Object.getOwnPropertyDescriptor(globalThis, "window");
  const heard: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent: (event: Event) => heard.push(event.type) } });
  const now = Date.now;
  let time = now();
  Date.now = () => time;
  try {
    const sends = [() => callFlow("pages", "create_week"), () => habits("create", { name: "Quiet words" }), () => roomsApi({ op: "post" }), () => checkNotice(fern)];
    showPerson(fern);
    for (const act of sends) {
      time += 31_000;
      heard.length = 0;
      await expect(act()).rejects.toBeDefined();
      expect(heard).toEqual(["tempo:insforge-session-changed"]);
      // A server that keeps saying no does not make the page ask without an end.
      await expect(act()).rejects.toBeDefined();
      expect(heard).toHaveLength(1);
    }
    expect(stored).toEqual([]);
    // The right person gets through, and nobody asks.
    heard.length = 0;
    here = fern;
    for (const act of sends) await act().catch(() => {});
    expect(stored.length).toBeGreaterThan(0);
    expect(heard).toEqual([]);
  } finally {
    Date.now = now;
    if (given) Object.defineProperty(globalThis, "window", given);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("a request that waited for an answer keeps its first person", async () => {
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
  const waited = async (act: () => Promise<unknown>, requests: number) => {
    people.length = 0;
    answers.splice(0, 9, { overlap }, {}, {});
    choose = () => {};
    showPerson(fern);
    const done = act();
    const question = choose;
    while (choose === question) await Bun.sleep(1);
    // Somebody else is let in while the question stands there.
    showPerson(moss);
    choose();
    await done;
    expect(people).toEqual(Array(requests).fill(fern));
  };
  try {
    await waited(() => callFlow("today", "move", { title: "Quiet words" }, play), 3);
    await waited(() => checkTime("block:1", 0, 60_000), 2);
    expect(openPerson()).toBe(moss);
  } finally {
    globalThis.fetch = fetched;
    for (const [name, was] of given) {
      if (was) Object.defineProperty(globalThis, name, was);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
