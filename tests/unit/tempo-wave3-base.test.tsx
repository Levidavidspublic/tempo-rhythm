// Wave 3 base (docs/specs/tempo-wave/wave3.md): four screens, their API paths, and empty files per area.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { Explore } from "../../apps/web/components/flow/Explore";
import { Content } from "../../apps/web/components/flow/registry";
import { betaRoute, betaScreens, resolve, routes, type Screen } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { guide } from "../../apps/web/lib/server/ops/flow/guide";
import { keys } from "../../apps/web/lib/server/ops/flow/keys";
import { type AreaHandler, flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { rooms } from "../../apps/web/lib/server/ops/flow/rooms";
import { updates } from "../../apps/web/lib/server/ops/flow/updates";
import { BETA_API_POSTS, wave3Areas } from "../../apps/web/lib/surface";
import { betaProxy } from "../../apps/web/proxy";

const ROOT = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const origin = "https://beta.example.invalid";
const A = "00000000-0000-4000-8000-00000000000a";
const user = { id: A, email: "tester@example.invalid", emailVerified: true };
const session = (approval_status: string) => async () => ({
  user,
  gate: { user_id: A, approval_status, is_active: true, deleted_at: null },
});
const request = (path: string, method = "GET", headers: Record<string, string> = {}, body?: string) =>
  new NextRequest(origin + path, { method, headers, body });
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

const SCREENS: [Screen, string, string, string?][] = [
  ["rooms", "/rooms", "Rooms"],
  ["agentMap", "/agents", "Who is doing what"],
  ["aiKeys", "/settings/ai-keys", "Who answers?", "מי עונה?"],
  ["guide", "/guide", "Guide"],
  ["needsYou", "/needs-you", "Needs you"],
];
const NEW_POSTS = [
  "/api/flow/rooms",
  "/api/flow/updates",
  "/api/flow/keys",
  "/api/flow/guide",
  "/api/flow/dashboards",
  "/api/rooms",
  "/api/ai-keys",
];

/** A screen drawn as an approved tester (mock false) or in practice (mock true). */
function draw(screen: Screen, node: Parameters<typeof renderToStaticMarkup>[0], mock = false) {
  const view = { screen, id: "", mock, rows: {}, account: { access: { isAdmin: false } }, go: () => {} };
  return renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(Context.Provider, { value: view as unknown as View }, node))
  );
}

describe("the wave 3 screens", () => {
  test.each(SCREENS)("%s opens at %s for an approved session only", async (key, path, name, he = name) => {
    expect(routes[key]).toMatchObject({ path, en: name });
    expect(routes[key].he).toBe(he);
    expect(resolve(path)?.screen).toBe(key);
    expect(betaRoute(path)?.screen).toBe(key);
    expect(betaScreens.has(key)).toBe(true);
    for (const method of ["GET", "HEAD"]) {
      expect(passed(await betaProxy(request(path, method), session("approved")))).toBe(true);
      for (const status of ["pending", "revoked"])
        expect((await betaProxy(request(path, method), session(status))).status).toBe(404);
    }
    expect((await betaProxy(request(path), async () => null)).status).toBe(307);
    expect((await betaProxy(request(path, "POST"), session("approved"))).status).toBe(404);
    for (const extra of ["/x", "%2fx"])
      expect((await betaProxy(request(path + extra), session("approved"))).status).toBe(404);
    // Without a page file Next.js answers 404 after the proxy.
    expect(existsSync(join(ROOT, `apps/web/app/(tempo)${path}/page.tsx`))).toBe(true);
  });
  test("the menu's list of destinations has all five, and no single room", () => {
    const menu = draw("command", createElement(Explore));
    for (const [, , name] of SCREENS) expect(menu).toContain(`>${name}<`);
    expect(menu).not.toContain(">Room<");
  });
  // The live rooms list needs the Next.js router, so the walk checks that one in a browser.
  test.each([
    ["agentMap", "No agents are working"],
    ["aiKeys", "Loading your choices…"],
    ["guide", 'class="guide"'],
    ["needsYou", 'data-component="NeedsYou"'],
    ["room", "<output"],
  ] as [Screen, string][])("%s draws its own screen", (key, words) => {
    expect(draw(key, createElement(Content, { screen: key }))).toContain(words);
  });
  test("practice draws no rooms and no keys, so it never calls the server", () => {
    for (const key of ["rooms", "room", "needsYou"] as Screen[])
      expect(draw(key, createElement(Content, { screen: key }), true)).toContain("Rooms are off in practice.");
    const practice = draw("aiKeys", createElement(Content, { screen: "aiKeys" }), true);
    for (const job of ["Chat", "Plans and lists", "Voice", "Agents"]) expect(practice).toContain(`>${job}<`);
    expect(practice).not.toContain('type="password"');
    expect(practice).toContain(
      "AI providers are off in practice."
    );
  });
  test("one room opens at its own address, for an approved session only", async () => {
    const path = `/rooms/${A}`;
    expect(routes.room).toMatchObject({ path: "/rooms/:id", en: "Room", he: "Room" });
    expect(betaRoute(path)).toMatchObject({ screen: "room", id: A });
    for (const method of ["GET", "HEAD"]) {
      expect(passed(await betaProxy(request(path, method), session("approved")))).toBe(true);
      for (const status of ["pending", "revoked"])
        expect((await betaProxy(request(path, method), session(status))).status).toBe(404);
    }
    expect((await betaProxy(request(path), async () => null)).status).toBe(307);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"])
      expect((await betaProxy(request(path, method), session("approved"))).status, method).toBe(404);
    expect(existsSync(join(ROOT, "apps/web/app/(tempo)/rooms/[id]/page.tsx"))).toBe(true);
  });
  test("only an id opens a room: nothing wider", async () => {
    for (const path of [
      "/rooms/",
      "/rooms/new",
      "/rooms/agent-reply",
      `/rooms/${A}/`,
      `/rooms/${A}/x`,
      `/rooms/${A}%2fx`,
      `/rooms/${A}%0a`,
      `/rooms/x${A}`,
      `/rooms/${A}0`,
      `/rooms/${A.toUpperCase()}`,
      `/rooms/${A.replaceAll("-", "")}`,
      `/Rooms/${A}`,
      `/x/rooms/${A}`,
      `/api/rooms/${A}`,
    ]) {
      expect((await betaProxy(request(path), session("approved"))).status, path).toBe(404);
      for (const status of ["pending", "revoked"])
        expect(passed(await betaProxy(request(path), session(status))), status + path).toBe(false);
    }
  });
});

describe("the beta proxy", () => {
  test("passes the seven new POSTs for an approved session, and no other method", async () => {
    for (const path of NEW_POSTS) {
      expect(passed(await betaProxy(request(path, "POST"), session("approved"))), path).toBe(true);
      for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE"])
        expect((await betaProxy(request(path, method), session("approved"))).status, method + path).toBe(404);
      for (const status of ["pending", "revoked"])
        expect((await betaProxy(request(path, "POST"), session(status))).status, status + path).toBe(403);
      expect((await betaProxy(request(path, "POST"), async () => null)).status).toBe(403);
      for (const extra of ["/", "/x", "%2fx"])
        expect(passed(await betaProxy(request(path + extra, "POST"), session("approved"))), path + extra).toBe(false);
      expect((await betaProxy(request(path, "POST", { "next-action": "x" }), session("approved"))).status).toBe(404);
    }
  });
  test("the whole list contains only the original routes and these seven", () => {
    expect([...BETA_API_POSTS].sort()).toEqual(
      [
        ...["today", "capture", "pages", "coach", "reach", "jobs", "habits"].map((a) => `/api/flow/${a}`),
        "/api/chat",
        "/api/sources/upload",
        "/api/sources/link",
        ...NEW_POSTS,
      ].sort()
    );
  });
});

describe("the agent account", () => {
  // The mark that SQL gives it (lib/access/session.ts, isAgent). It is approved, like a person.
  const as = (gate: Record<string, unknown>) => async () => ({
    user,
    gate: { user_id: A, approval_status: "approved", is_active: true, deleted_at: null, ...gate },
  });
  const agent = as({ legacy_convex_id: `agent:${A}` });
  const others = { person: as({ role: "user", legacy_convex_id: "k57abc" }), admin: as({ role: "admin" }) };
  const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

  test.each(["/rooms", `/rooms/${A}`, "/needs-you", "/settings/ai-keys"])(
    "%s is 404 for it, and open for a person and the admin",
    async (path) => {
      for (const method of methods)
        expect((await betaProxy(request(path, method), agent)).status, method).toBe(404);
      for (const [who, session] of Object.entries(others))
        for (const method of ["GET", "HEAD"])
          expect(passed(await betaProxy(request(path, method), session)), who + method).toBe(true);
    }
  );
  test.each(["/api/rooms", "/api/flow/rooms", "/api/ai-keys", "/api/flow/keys"])(
    "%s is 404 for it with every method, and open for a person and the admin",
    async (path) => {
      for (const method of methods)
        for (const extra of ["", "/", "/x", "/agent-reply"])
          expect((await betaProxy(request(path + extra, method), agent)).status, method + extra).toBe(404);
      for (const [who, session] of Object.entries(others))
        expect(passed(await betaProxy(request(path, "POST"), session)), who).toBe(true);
    }
  );
  test("/billing stays 404 for everyone in the beta, so for it too", async () => {
    for (const session of [agent, others.person, others.admin])
      for (const path of ["/billing", "/billing/trial-end"])
        expect((await betaProxy(request(path), session)).status, path).toBe(404);
  });
  test("it keeps the rest", async () => {
    for (const path of ["/today", "/tasks", "/chat", "/jobs", "/agents", "/guide", "/settings", "/notifications"])
      expect(passed(await betaProxy(request(path), agent)), path).toBe(true);
    const closed = ["/api/rooms", "/api/flow/rooms", "/api/ai-keys", "/api/flow/keys"];
    for (const path of BETA_API_POSTS)
      expect(passed(await betaProxy(request(path, "POST"), agent)), path).toBe(!closed.includes(path));
  });
});

const handlers: Record<(typeof wave3Areas)[number], AreaHandler> = { rooms, updates, keys, guide };
describe("one set of files per area", () => {
  const sql = read("insforge/migrations/20261225100000_lead3-areas.sql");
  const undo = read("insforge/undo/lead3_areas.sql");
  test.each([...wave3Areas])("%s has every file, a function and an undo", (area) => {
    for (const path of [
      `apps/web/lib/server/ops/flow/${area}.ts`,
      `apps/web/lib/ai/fakes/${area}.ts`,
      `apps/web/components/flow/areas/${area}.css`,
      `tests/unit/wave-${area}.test.tsx`,
      `scripts/walk/${area}.ts`,
    ])
      expect(existsSync(join(ROOT, path)), path).toBe(true);
    expect(sql).toContain(`create function public.flow_${area}(u uuid, op text, a jsonb) returns jsonb`);
    expect(undo).toContain(`drop function public.flow_${area}(uuid,text,jsonb);`);
    expect(read("apps/web/components/flow/registry.tsx")).toContain(`import "./areas/${area}.css";`);
    // The guide uses two names of its pretend model; the others import it bare, so its replies are always registered.
    expect(read(`apps/web/lib/server/ops/flow/${area}.ts`)).toContain(
      area === "guide"
        ? 'import { fakeReading, guideSample } from "../../../ai/fakes/guide";'
        : `import "../../../ai/fakes/${area}";`
    );
  });
  test.each([...wave3Areas])("POST /api/flow/%s refuses an unknown op, never with a 500", async (area) => {
    // The real route: no session, so it refuses before it reads anything.
    const { POST } = await import(`../../apps/web/app/api/flow/${area}/route`);
    const post = (body: string) =>
      request(`/api/flow/${area}`, "POST", { "content-type": "application/json", "x-tempo-session": "1" }, body);
    expect((await POST(post('{"op":"nope"}'))).status).toBe(403);
    // Signed in, with the empty SQL function's answer.
    const calls: [string, Input][] = [];
    const db = async (name: string, args: Input): Promise<Input> => {
      calls.push([name, args]);
      return { error: "validation" };
    };
    for (const op of ["nope", "", "__proto__", "_tick"]) {
      const r = await flowRoute(post(JSON.stringify({ op, u: "someone else" })), handlers[area], db, async () => A);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "validation" });
      if (area === "guide") {
        // The guide refuses before the database: a body with a picture never gets that far.
        expect(calls).toEqual([]);
        continue;
      }
      expect(calls.at(-1)?.[0]).toBe(`flow_${area}`);
      expect(calls.at(-1)?.[1].u).toBe(A);
    }
  });
});
