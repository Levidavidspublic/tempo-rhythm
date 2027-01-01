import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import * as server from "../../apps/web/node_modules/next/headers";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { POST } from "../../apps/web/app/api/owner/route";
import OwnerPage from "../../apps/web/app/owner/page";
import { GET } from "../../apps/web/app/switchboard/route";
import * as session from "../../apps/web/lib/insforge/server-session";
import * as operation from "../../apps/web/lib/server/ops/parts/owner";
import * as db from "../../apps/web/lib/access/db";
import { AGENT_COOKIE } from "../../apps/web/lib/access/visit";
import { example } from "../../apps/web/lib/parts/owner/data";
import { version } from "../../apps/web/package.json";

const settings = {
  NEXT_PUBLIC_TEMPO_PART_OWNER: "1",
  NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD: "1",
  TEMPO_OWNER_ID: "fixture",
  TEMPO_SWITCHBOARD_OWNER_ID: "fixture",
  TEMPO_BUILD_PARTS: "NEXT_PUBLIC_TEMPO_PART_OWNER,NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD",
  TEMPO_BUILD_REVISION: "abc1234",
  TEMPO_MAIL_URL: "hidden-marker",
  TEMPO_MAIL_ADDRESS: "",
};
const original = Object.entries(settings).map(([key]) => [key, process.env[key]] as const);
const calls: string[] = [];
let identity = "fixture";
let headers: Headers;
let badData = false;
const restore: (() => void)[] = [];

beforeEach(() => {
  Object.assign(process.env, settings);
  identity = "fixture";
  calls.length = 0;
  badData = false;
  headers = new Headers({ "x-tempo-session": "1", "content-type": "application/json" });
  const auth = spyOn(session, "readInsforgeEntryIdentity").mockImplementation(async () => {
    if (!identity) return null;
    const id = ["pending", "agent"].includes(identity) ? "fixture" : identity;
    return {
      user: { id, email: "hidden@example.invalid", emailVerified: true },
      gate: {
        user_id: id,
        is_active: true,
        deleted_at: null,
        approval_status: identity === "pending" ? "pending" : "approved",
        legacy_convex_id: identity === "agent" ? "agent:fixture" : null,
      },
    };
  });
  const rpc = spyOn(db, "accessRpc").mockImplementation(async (name, args) => {
    calls.push(String(args.op));
    if (name === "ai_budget") return { usd: 123.45 };
    return { ...example, today: badData ? "hidden-marker" : 12, text: "hidden-marker" };
  });
  const pageHeaders = spyOn(server, "headers").mockImplementation(async () => headers);
  restore.push(
    () => auth.mockRestore(),
    () => rpc.mockRestore(),
    () => pageHeaders.mockRestore()
  );
});

afterEach(() => {
  for (const undo of restore.splice(0)) undo();
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const api = (body = '{"op":"read"}') =>
  POST(
    new NextRequest("https://example.invalid/api/owner", {
      method: "POST",
      headers,
      body,
    })
  );
const board = () => GET(new NextRequest("https://example.invalid/switchboard", { headers }));
async function closed(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.text()).toBe("Not found");
}
async function denied() {
  await closed(await api());
  await closed(await board());
  await expect(OwnerPage()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
}

test("disabled routes stop before session lookup", async () => {
  const room = spyOn(operation, "ownerRoom");
  restore.push(() => room.mockRestore());
  delete process.env.NEXT_PUBLIC_TEMPO_PART_OWNER;
  const request = new NextRequest("https://example.invalid/api/owner", {
    method: "POST",
    headers,
    body: '{"op":"read"}',
  });
  await closed(await POST(request));
  expect(request.bodyUsed).toBe(false);
  await POST.read(headers);
  expect(room).not.toHaveBeenCalled();
  await denied();
  expect(session.readInsforgeEntryIdentity).not.toHaveBeenCalled();
  process.env.NEXT_PUBLIC_TEMPO_PART_OWNER = "1";
  delete process.env.NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD;
  await closed(await board());
  expect(session.readInsforgeEntryIdentity).not.toHaveBeenCalled();
});

test("all three entrances conceal access from non-owners and agents", async () => {
  for (identity of ["", "pending", "tester", "agent"]) await denied();
  identity = "fixture";
  headers.set("cookie", AGENT_COOKIE + "=fixture");
  await denied();
  headers.delete("cookie");
  headers.set("authorization", "Bearer fixture");
  await denied();
  headers.delete("authorization");
  process.env.TEMPO_SWITCHBOARD_OWNER_ID = "different";
  await closed(await board());
  expect(calls).toEqual([]);
});

test("only bounded session reads reach the operation", async () => {
  for (const body of ["{", '{"op":"approve"}', '{"op":"undo"}', " ".repeat(2049) + '{"op":"read"}'])
    await closed(await api(body));
  headers.set("sec-fetch-site", "cross-site");
  await closed(await api());
  headers.delete("sec-fetch-site");
  headers.delete("x-tempo-session");
  await closed(await api());
  expect(calls).toEqual([]);
});

test("build and counts only, with keyboard navigation and no stored responses", async () => {
  const json = await api();
  const html = await board();
  for (const response of [json, html]) {
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  const data = await json.json();
  expect(Object.keys(data).sort()).toEqual(["commit", "counts", "missing", "parts", "version"]);
  expect(data.counts).toEqual({
    Waiting: 1,
    "Active today": 12,
    "Active this week": 21,
    "Link failures today": 0,
  });
  expect(data.parts).toContainEqual({ name: "Owner", on: true });
  expect(data.parts).toContainEqual({ name: "Welcome", on: false });
  expect(data.missing).not.toContain("TEMPO_MAIL_URL");
  const views = [await html.text(), renderToStaticMarkup(await OwnerPage())];
  for (const view of views) {
    expect(view).toContain('href="#');
    expect(view).toContain("anywhere");
    expect(view).not.toMatch(/<(button|input|form)\b/i);
    expect(view).toMatch(/TEMPO_MAIL_ADDRESS<\/dt><dd[^>]*>missing/);
  }
  for (const output of [...views, JSON.stringify(data)]) {
    for (const value of [version, "abc1234", "Active today", "12", "TEMPO_MAIL_ADDRESS"])
      expect(output).toContain(value);
    expect(output).not.toMatch(/hidden|@|river|123\.45|people|stamp|budget|fixture|kitProof/i);
  }
  expect(calls).toEqual(["read", "spent_today", "read", "spent_today", "read", "spent_today"]);
});

test("invalid database counts fail closed without returning the error", async () => {
  badData = true;
  await denied();
  expect(calls).toContain("read");
});
