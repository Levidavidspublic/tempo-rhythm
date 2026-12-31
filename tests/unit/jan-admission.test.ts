import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import type { BetaIdentity } from "../../apps/web/lib/insforge/beta-admission";
import { admissions } from "../../apps/web/lib/parts/admission";
import { betaProxy } from "../../apps/web/proxy";

const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const people = ["signed-out", "pending", "agent", "tester", "owner"] as const;
type Person = typeof people[number];
const origin = "https://example.invalid";

function identity(person: Person): BetaIdentity {
  if (person === "signed-out") return null;
  return {
    user: { id: person, email: "person@example.org", emailVerified: true },
    gate: {
      user_id: person,
      approval_status: person === "pending" ? "pending" : "approved",
      is_active: true,
      deleted_at: null,
      legacy_convex_id: person === "agent" ? "agent:example" : null,
    },
  };
}

async function probe(path: string, method: string, person: Person, headers: HeadersInit = {}) {
  let reads = 0;
  const response = await betaProxy(new NextRequest(origin + path, { method, headers }), async () => {
    reads++;
    return identity(person);
  });
  const location = response.headers.get("location");
  const target = location && new URL(location);
  if (target && target.pathname === "/sign-in") {
    expect(target.searchParams.get("next")).toBe(path);
    target.searchParams.delete("next");
  }
  return {
    status: response.status,
    next: response.headers.get("x-middleware-next"),
    cache: response.headers.get("cache-control"),
    location: target && target.pathname + target.search,
    body: await response.text(),
    reads,
  };
}

type Entry = typeof admissions[number];
function credentials(row: Entry): [string, Record<string, string>] {
  if (row.via === "mail")
    return ["?via=mail", { "x-tempo-time": "0", "x-tempo-signature": "invalid" }];
  if (row.via === "telegram")
    return ["?via=telegram", { "x-telegram-bot-api-secret-token": "invalid" }];
  if (row.access === "feed") return ["?key=invalid", {}];
  return ["", {}];
}

async function withSwitches(run: () => Promise<void>) {
  const keys = new Set(admissions.map(row => row.flag));
  const names = [...keys, "TEMPO_BUILD_PARTS", "TEMPO_OWNER_ID", "TEMPO_SWITCHBOARD_OWNER_ID"];
  const before = names.map(name => [name, process.env[name]] as const);
  try {
    for (const flag of keys) delete process.env[flag];
    delete process.env.TEMPO_BUILD_PARTS;
    process.env.TEMPO_OWNER_ID = process.env.TEMPO_SWITCHBOARD_OWNER_ID = "owner";
    await run();
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test("every admission has an exact switch, method, path and audience", async () => {
  await withSwitches(async () => {
    const seen = new Set<string>();
    const hidden = await probe("/missing", "GET", "tester");
    for (const row of admissions) {
      const { path, method, access, flag } = row;
      const [query, headers] = credentials(row);
      const url = path + query;
      const label = [flag, method, url].join(" ");
      expect(seen.has(label), label).toBe(false);
      seen.add(label);
      if (row.switchboard) process.env.NEXT_PUBLIC_TEMPO_PART_OWNER = "1";
      const unknown = path.startsWith("/api/") ? "/api/missing" : "/missing";
      for (const verb of methods) {
        for (const person of people) {
          const off = await probe(url, verb, person, headers);
          if (row.shared || path === "/plans") {
            // A shared transport or previously closed page keeps its base policy.
            process.env[flag] = "1";
            expect(await probe(url, verb, person, headers), label).toEqual(off);
            delete process.env[flag];
          } else if (row.access === "machine" || path === "/api/mcp" || path === "/api/agent-link/owner") {
            // These paths already had a beta policy. Off must keep that policy.
          } else {
            expect(off, label).toEqual(await probe(unknown, verb, person, headers));
          }
        }
      }
      for (const value of ["0", "true", "01", " 1", "1 "]) {
        process.env[flag] = value;
        if (!row.shared && row.access !== "machine" && path !== "/api/mcp" && path !== "/api/agent-link/owner")
          expect((await probe(url, method, "owner", headers)).status, label).toBe(404);
      }
      process.env[flag] = "1";
      for (const person of people) {
        const result = await probe(url, method, person, headers);
        if (access === "public" || access === "delivery" || access === "feed" || access === "machine") {
          // Passing to a handler is not proof of a valid signature or a published feed.
          expect(result.next, label).toBe("1");
          expect(result.reads, label).toBe(0);
          if (access === "machine") {
            expect((await probe(url, method, person, { ...headers, cookie: "browser=1" })).status).toBe(404);
            expect((await probe(url, method, person, { ...headers, origin: "https://example.invalid" })).status).toBe(404);
          } else if (access !== "public") {
            const bare = await probe(path + (row.via ? query : ""), method, person);
            expect(bare.status, label).toBe(404);
            expect(bare.reads, label).toBe(0);
            expect((await probe(url, method, person, { ...headers, cookie: "browser=1" })).status).toBe(404);
          }
        } else if (access === "cron" || access === "paid") {
          expect(result.status, label).toBe(404);
          expect(result.reads, label).toBe(0);
        } else if (person === "signed-out" || person === "pending") {
          expect(result, label).toEqual(await probe(unknown, method, person));
        } else if ((access === "owner" && person !== "owner") ||
                   (access === "personal" && person === "agent")) {
          expect(result, label).toEqual(hidden);
        } else if (row.redirect) {
          expect(result.status, label).toBe(307);
          expect(result.location, label).toBe("/rooms?life=1");
        } else {
          expect(result.next, label).toBe("1");
        }
      }
      for (const verb of methods) {
        if (admissions.some(other => other.path === path && other.method === verb)) continue;
        if (row.access === "machine" || path === "/api/mcp" || path === "/api/agent-link/owner") continue;
        expect((await probe(url, verb, "owner", headers)).status, label).toBe(404);
      }
      const slash = path.lastIndexOf("/");
      for (const bad of [path + "/", path + "x", path + "/x", path + "%2Fx",
        path.slice(0, slash) + "/" + path.slice(slash),
        path.slice(0, slash) + "/%2f" + path.slice(slash + 1)]) {
        if (row.access === "machine" || path === "/api/mcp" || path === "/api/agent-link/owner") continue;
        expect((await probe(bad + query, method, "owner", headers)).status, label).toBe(404);
      }
      for (const name of ["next-action", "x-nextjs-data"]) {
        expect((await probe(url, method, "owner", { ...headers, [name]: "" })).status, label).toBe(404);
      }
      delete process.env[flag];
      if (row.switchboard) delete process.env.NEXT_PUBLIC_TEMPO_PART_OWNER;
    }
    expect(seen.size).toBe(42);
  });
}, 20000);

test("a build pin, owner binding and credential boundaries survive runtime overrides", async () => {
  await withSwitches(async () => {
    for (const row of admissions) process.env[row.flag] = "1";
    process.env.TEMPO_BUILD_PARTS = "";
    expect((await probe("/api/flow/map", "POST", "tester")).status).toBe(404);
    process.env.TEMPO_BUILD_PARTS = "NEXT_PUBLIC_TEMPO_PART_MAP";
    expect((await probe("/api/flow/map", "POST", "tester")).next).toBe("1");
    expect((await probe("/api/flow/search", "POST", "tester")).status).toBe(404);
    delete process.env.TEMPO_BUILD_PARTS;
    delete process.env.NEXT_PUBLIC_TEMPO_PART_OWNER;
    expect((await probe("/switchboard", "GET", "owner")).status).toBe(404);
    process.env.NEXT_PUBLIC_TEMPO_PART_OWNER = "1";
    process.env.TEMPO_SWITCHBOARD_OWNER_ID = "tester";
    expect((await probe("/switchboard", "GET", "owner")).status).toBe(404);
    for (const path of ["/owner", "/switchboard", "/rooms", "/settings/ai-keys", "/rooms/life"]) {
      expect((await probe(path, "GET", "agent")).status).toBe(404);
    }
    for (const path of ["/api/flow/keys", "/api/ai-keys", "/api/rooms", "/api/ways", "/api/owner",
      "/api/flow/medtimes"]) {
      expect((await probe(path, "POST", "agent")).status).toBe(404);
    }
    for (const path of ["/checkout", "/api/checkout", "/plans", "/api/plans", "/billing", "/upgrade"]) {
      for (const method of methods) expect((await probe(path, method, "owner")).status).toBe(404);
    }
    expect((await probe("/api/flow/medtimes", "POST", "tester")).next).toBe("1");
    for (const path of ["/week", "/week/2026-W01"]) {
      expect((await probe(path, "GET", "tester")).next).toBe("1");
    }
    const machine = { "x-telegram-bot-api-secret-token": "invalid" };
    const misplaced = await probe("/addons?key=invalid", "GET", "signed-out");
    expect(misplaced.status).toBe(404);
    expect(misplaced.location).toBeNull();
    expect((await probe("/api/parts/messages", "POST", "signed-out", machine)).status).toBe(404);
    expect((await probe("/api/parts/messages?via=mail", "POST", "tester", machine)).status).toBe(404);
    expect((await probe("/api/parts/messages?via=unknown", "POST", "tester")).status).toBe(404);
    expect((await probe("/api/parts/calendars?key=invalid", "POST", "signed-out")).status).toBe(404);
  });
});
