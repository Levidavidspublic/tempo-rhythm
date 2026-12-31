import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import * as session from "../../apps/web/lib/access/session";
import * as connect from "../../apps/web/lib/server/ops/connect";
import * as downloadMod from "../../apps/web/lib/parts/calendars/download";
const fetchCalendar = downloadMod.download;
import { GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS } from "../../apps/web/app/api/parts/calendars/route";

const origin = "https://example.invalid";
const path = origin + "/api/parts/calendars";
const address = "https://garden.example/private-feed";
const title = "Garden meeting";
const switchName = "NEXT_PUBLIC_TEMPO_PART_CALENDARS";
const keyName = "BYOK_ENCRYPTION_KEY";
const planner = readFileSync(new URL("../../apps/web/components/calendar/Planner.tsx", import.meta.url), "utf8");
const routeSrc = readFileSync(new URL("../../apps/web/app/api/parts/calendars/route.ts", import.meta.url), "utf8");

const person = (id: string, agent = false) => ({
  user: { id, email: id + "@example.invalid", emailVerified: true },
  gate: {
    user_id: id,
    approval_status: "approved" as const,
    is_active: true,
    deleted_at: null,
    legacy_convex_id: agent ? "agent:example" : null,
  },
});

const ics = (rows: string) => "BEGIN:VCALENDAR\nBEGIN:VEVENT\n" + rows + "\nEND:VEVENT\nEND:VCALENDAR";
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
const postHeaders = {
  "content-type": "application/json",
  "x-tempo-session": "1",
  origin,
  host: "example.invalid",
  "sec-fetch-site": "same-origin",
};

function req(method: string, url: string, headers: HeadersInit = {}, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

let restore: () => void;
let who: ReturnType<typeof person> | null;
let stores: Map<string, Record<string, unknown>>;
let hashes: Map<string, string>;
let fixture = ics(`UID:a\nDTSTART:20260308T140000Z\nDURATION:PT1H\nSUMMARY:${title}`);
let loads: string[] = [];

beforeEach(() => {
  const priorSwitch = process.env[switchName];
  const priorKey = process.env[keyName];
  process.env[switchName] = "1";
  process.env[keyName] = Buffer.alloc(32, 7).toString("base64");
  who = person("one");
  stores = new Map();
  hashes = new Map();
  loads = [];
  fixture = ics(`UID:a\nDTSTART:${stamp(Date.now() + 86400000)}\nDURATION:PT1H\nSUMMARY:${title}`);
  const identity = spyOn(session, "readBetaIdentity").mockImplementation(async () => who);
  const db = spyOn(connect, "rpc").mockImplementation(async (_name, args) => {
    const op = args.op as string;
    const data = (args.a ?? {}) as Record<string, unknown>;
    if (op === "publish") {
      const owner = hashes.get(String(data.hash));
      if (!owner) return { denied: true };
      const saved = stores.get(owner) ?? { revision: 0 };
      const settings = (saved.settings ?? { feeds: [] }) as { feeds: { entries?: { title: string }[] }[] };
      const events = (settings.feeds ?? []).flatMap((feed) =>
        (feed.entries ?? []).map((entry) => ({ title: entry.title }))
      );
      return { events: [] };
    }
    const u = String(args.u);
    const saved = stores.get(u) ?? { revision: 0 };
    if (op === "save") {
      const next = { ...data, revision: Number(saved.revision) + 1 };
      stores.set(u, next);
      if (typeof data.hash === "string") hashes.set(data.hash, u);
      if (data.hash == null) {
        for (const [hash, owner] of hashes) if (owner === u) hashes.delete(hash);
      }
      return structuredClone(next);
    }
    return structuredClone(saved);
  });
  const load = spyOn(downloadMod, "download").mockImplementation(async (raw) => {
    loads.push(raw);
    return fixture;
  });
  const net = spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw Error("outside request");
  });
  restore = () => {
    net.mockRestore();
    load.mockRestore();
    db.mockRestore();
    identity.mockRestore();
    if (priorSwitch === undefined) delete process.env[switchName];
    else process.env[switchName] = priorSwitch;
    if (priorKey === undefined) delete process.env[keyName];
    else process.env[keyName] = priorKey;
  };
});
afterEach(() => restore());

async function call(change: unknown, revision = Number(stores.get(who?.user.id ?? "")?.revision ?? 0), owner = who?.user.id) {
  return POST(
    req("POST", path, postHeaders, { owner, revision, zone: "UTC", change })
  );
}

test("switch off answers 404 and does not need a session", async () => {
  process.env[switchName] = "0";
  expect((await GET(req("GET", path + "?key=" + "a".repeat(64)))).status).toBe(404);
  expect((await POST(req("POST", path, postHeaders, { owner: "one", revision: 0, zone: "UTC", change: { op: "read" } }))).status).toBe(404);
  process.env[switchName] = "true";
  expect((await GET(req("GET", path + "?key=" + "a".repeat(64)))).status).toBe(404);
});

test("GET answers only a live private token, never caches, and hides whether a token existed", async () => {
  const added = await (await call({ op: "add", address, label: { name: "Garden", colour: "Moss" } })).json();
  expect(added.feeds).toHaveLength(1);
  const shared = await (await call({ op: "share" })).json();
  const token = shared.token as string;
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  const live = await GET(req("GET", path + "?key=" + token));
  expect(live.status).toBe(200);
  expect(live.headers.get("cache-control")).toBe("private, no-store");
  const body = await live.text();
  expect(body).toContain("BEGIN:VCALENDAR");
  const wrong = await GET(req("GET", path + "?key=" + "b".repeat(64)));
  const missing = await GET(req("GET", path));
  expect(wrong.status).toBe(404);
  expect(missing.status).toBe(404);
  expect(await wrong.text()).toBe(await missing.clone().text());
  await call({ op: "stop" });
  const dead = await GET(req("GET", path + "?key=" + token));
  expect(dead.status).toBe(404);
  expect(await dead.text()).toBe("{}");
  expect(dead.headers.get("cache-control")).toBe("private, no-store");
});

test("POST needs an approved person, own origin, and refuses an agent", async () => {
  expect((await POST(req("POST", path, { ...postHeaders, origin: "https://other.invalid" }, { owner: "one", revision: 0, zone: "UTC", change: { op: "read" } }))).status).toBe(403);
  expect((await POST(req("POST", path, { "content-type": "application/json", "x-tempo-session": "1", host: "example.invalid" }, { owner: "one", revision: 0, zone: "UTC", change: { op: "read" } }))).status).toBe(403);
  expect((await POST(req("POST", path, { ...postHeaders, authorization: "Bearer x" }, { owner: "one", revision: 0, zone: "UTC", change: { op: "read" } }))).status).toBe(403);
  who = person("bot", true);
  expect((await call({ op: "read" }, 0, "bot")).status).toBe(403);
  who = null;
  expect((await call({ op: "read" }, 0, "one")).status).toBe(403);
  who = person("one");
  expect((await call({ op: "read" })).status).toBe(200);
});

test("other methods are refused", async () => {
  for (const method of [PUT, PATCH, DELETE, HEAD, OPTIONS]) {
    expect((await method()).status).toBe(404);
  }
});

test("refresh replaces events without doubles across zones, clocks, days, repeats and a cancelled instance", async () => {
  fixture = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:meet",
    "DTSTART;TZID=America/New_York:20270307T090000",
    "DURATION:PT1H",
    "RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=SU",
    "EXDATE;TZID=America/New_York:20270321T090000",
    "SUMMARY:Weekly",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:meet",
    "RECURRENCE-ID;TZID=America/New_York:20270328T090000",
    "DTSTART;TZID=America/New_York:20270328T090000",
    "STATUS:CANCELLED",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:day",
    "DTSTART;VALUE=DATE:20270308",
    "DTEND;VALUE=DATE:20270309",
    "SUMMARY:Whole day",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\n");
  const first = await (await call({ op: "add", address, label: { name: "Garden", colour: "Moss" } })).json();
  expect(loads).toEqual([address]);
  const titles = first.feeds[0].entries.map((e: { title: string }) => e.title);
  expect(titles.filter((t: string) => t === "Weekly").length).toBe(2);
  expect(titles).toContain("Whole day");
  const hours = first.feeds[0].entries
    .filter((e: { title: string }) => e.title === "Weekly")
    .map((e: { start: number }) => new Date(e.start).getUTCHours());
  expect(hours).toEqual([14, 13]);
  fixture = ics(`UID:meet\nDTSTART:${stamp(Date.now() + 2 * 86400000)}\nDURATION:PT1H\nSUMMARY:Moved`);
  const second = await (await call({ op: "refresh" })).json();
  expect(second.feeds[0].entries).toHaveLength(1);
  expect(second.feeds[0].entries[0].title).toBe("Moved");
  fixture = ics(`UID:new\nDTSTART:${stamp(Date.now() + 3 * 86400000)}\nDURATION:PT1H\nSUMMARY:Added`);
  const third = await (await call({ op: "refresh" })).json();
  expect(third.feeds[0].entries.map((e: { title: string }) => e.title)).toEqual(["Added"]);
});

test("download checks stay in the add and refresh path", async () => {
  const resolve = async () => ["8.8.8.8"];
  const link = "https://calendar.example/feed";
  let calls = 0;
  const connect = () => async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: "https://localhost" } });
  };
  for (const raw of ["http://calendar.example", "https://127.0.0.1", "https://[::1]", "https://x.local"])
    await expect(fetchCalendar(raw, { resolve, connect })).rejects.toThrow();
  await expect(fetchCalendar(link, { resolve: async () => ["8.8.8.8", "10.0.0.1"], connect })).rejects.toThrow();
  expect(calls).toBe(0);
  await expect(fetchCalendar(link, { resolve, connect })).rejects.toThrow();
  expect(calls).toBe(1);
  await expect(fetchCalendar(link, { resolve, connect: () => async () => new Response("x".repeat(1048577)) })).rejects.toThrow();
  await expect(fetchCalendar(link, { resolve: () => new Promise(() => {}), timeoutMs: 5 })).rejects.toThrow();
  (downloadMod.download as unknown as { mockImplementation: (fn: typeof fetchCalendar) => void }).mockImplementation(
    async (raw) => fetchCalendar(raw, { resolve, connect })
  );
  const refused = await call({ op: "add", address: link, label: { name: "Garden", colour: "Moss" } });
  expect(refused.status).toBe(422);
  expect(await refused.text()).toBe("{}");
});

test("disconnect removes outside events and a second account sees nothing", async () => {
  const added = await (await call({ op: "add", address, label: { name: "Garden", colour: "Moss" } })).json();
  expect(added.feeds[0].entries.length).toBeGreaterThan(0);
  const removed = await (await call({ op: "remove", id: added.feeds[0].id })).json();
  expect(removed.feeds).toEqual([]);
  who = person("two");
  const other = await (await call({ op: "read" }, 0, "two")).json();
  expect(other.feeds).toEqual([]);
  who = person("one");
  const again = await (await call({ op: "read" })).json();
  expect(again.feeds).toEqual([]);
});

test("planner loads calendars only when opened and keeps outside events fixed", () => {
  expect(planner).toContain('process.env.NEXT_PUBLIC_TEMPO_PART_CALENDARS === "1"');
  expect(planner).toContain('lazy(() => import("../parts/calendars"))');
  expect(planner).toContain("openedCalendars");
  expect(planner).toContain('item.id.startsWith("feed:")');
  expect(planner).toContain("Fixed · ");
  expect(planner).toContain('role="group"');
  expect(planner).toContain('aria-label={"Fixed · " + item.title}');
  expect(planner).not.toMatch(/^import (?!type ).*parts\/calendars/m);
  expect(routeSrc).toContain("calendars(request)");
  expect(routeSrc).toContain('NEXT_PUBLIC_TEMPO_PART_CALENDARS === "1"');
  const op = readFileSync(new URL("../../apps/web/lib/server/ops/parts/calendars.ts", import.meta.url), "utf8");
  expect(op).toContain("load = download");
  expect(op).toContain("await load(c.address)");
  expect(op).toContain("await load(await open(secret, u, f.id, f.cipher))");
});

test("errors and answers never carry the address, token or event title", async () => {
  const logs: string[] = [];
  const log = spyOn(console, "log").mockImplementation((...args) => {
    logs.push(args.map(String).join(" "));
  });
  const error = spyOn(console, "error").mockImplementation((...args) => {
    logs.push(args.map(String).join(" "));
  });
  const added = await call({ op: "add", address, label: { name: "Garden", colour: "Moss" } });
  const text = await added.text();
  const shared = await (await call({ op: "share" })).json();
  const feed = await (await GET(req("GET", path + "?key=" + shared.token))).text();
  const blob = logs.join("\n") + text + feed + JSON.stringify([...stores.values()]);
  expect(text).not.toContain(address);
  expect(JSON.stringify([...stores.values()])).not.toContain(address);
  expect(blob).not.toContain(address);
  expect(logs.join("\n")).not.toContain(title);
  expect(logs.join("\n")).not.toContain(shared.token);
  log.mockRestore();
  error.mockRestore();
});
