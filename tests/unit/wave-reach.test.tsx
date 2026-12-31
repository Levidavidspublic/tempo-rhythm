// Tests of the reach area. Its wave 1 branch adds to this file.
// The rules themselves run on a real Postgres: apps/web/lib/reach/flow-reach.sql.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, BrowserContext } from "@playwright/test";
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement, type ReactNode } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { generateVAPIDKeys } from "../../apps/web/node_modules/web-push";
import { BrowserMessages, CoachMessage, Notifications } from "../../apps/web/components/flow/Reach";
import { routes } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { reachReplies } from "../../apps/web/lib/ai/fakes/reach";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { pushService, pushTo, vapid } from "../../apps/web/lib/reach/push";
import { PUSH_LINE, type ReachItem, type ReachKind, type ReachSettings } from "../../apps/web/lib/reach/types";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { betaSignOutPath, sameOriginSignOut } from "../../apps/web/lib/surface";
import { betaProxy } from "../../apps/web/proxy";
import { announceJob, reach, reachTick, SERVER } from "../../apps/web/lib/server/ops/flow/reach";
import { clearOldPipes, launchChrome } from "./launch-chrome";

// What a browser does with the message. It comes with web-push.
const ece = createRequire(
  createRequire(join(import.meta.dir, "../../apps/web/package.json")).resolve("web-push")
)("http_ece");

test("reach sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await reach({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_reach", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(reachReplies)) expect(key).toStartWith("tool:reach-");
});

const A = "00000000-0000-4000-8000-00000000000a";
const message = (kind: ReachKind = "start"): ReachItem => ({
  id: "10000000-0000-4000-8000-000000000001",
  kind,
  body: "“Write report” starts now.",
  dueAt: 1,
  sentAt: Date.UTC(2027, 2, 1, 10),
  state: "sent",
  targetId: null,
});
const invented = generateVAPIDKeys();
const details = { ...invented, subject: "mailto:test@example.invalid" };
const env = {
  TEMPO_VAPID_PUBLIC_KEY: invented.publicKey,
  TEMPO_VAPID_PRIVATE_KEY: invented.privateKey,
  TEMPO_VAPID_SUBJECT: details.subject,
};
/** A browser with its own invented keys. */
function browser(endpoint = "https://fcm.googleapis.com/fcm/send/invented") {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    ecdh,
    auth,
    target: {
      id: "20000000-0000-4000-8000-000000000001",
      endpoint,
      keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
    },
  };
}
const before = { ...process.env };
afterEach(() => {
  for (const name of Object.keys(env))
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
});

describe("the reach route", () => {
  const ask = (body: unknown, who: string | null = A) => {
    const calls: Input[] = [];
    const db = async (name: string, args: Input) => {
      calls.push({ name, ...args });
      return { settings: { maxPerDay: 5 } };
    };
    const request = new NextRequest("https://beta.example.invalid/api/flow/reach", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(body),
    });
    return flowRoute(request, reach, db, async () => who).then(async (r) => ({
      status: r.status,
      data: await r.json(),
      calls,
    }));
  };
  test("takes the owner from the session, never from the input", async () => {
    const { calls } = await ask({ op: "inbox", u: "someone else", userId: "someone else" });
    expect(calls).toHaveLength(1);
    expect(calls[0].u).toBe(A);
    expect(await ask({ op: "inbox" }, null)).toMatchObject({ status: 403, calls: [] });
  });
  test("adds the public key to the settings, and nothing secret", async () => {
    expect((await ask({ op: "settings" })).data).toEqual({ settings: { maxPerDay: 5, pushKey: null } });
    Object.assign(process.env, env);
    const { data } = await ask({ op: "settings" });
    expect(data.settings.pushKey).toBe(invented.publicKey);
    expect(JSON.stringify(data)).not.toContain(invented.privateKey);
  });
  test("says whether this browser is the person's own, only when asked", async () => {
    const asked: Input[] = [];
    const settings = (input: Input) =>
      reach({
        u: A,
        op: "settings",
        input,
        db: async (_, { a }) => (asked.push(a as Input), { settings: { maxPerDay: 5 }, ...("endpoint" in (a as Input) && { here: false }) }),
      });
    expect(await settings({})).toEqual({ settings: { maxPerDay: 5, pushKey: null } });
    expect(await settings({ endpoint: "https://fcm.googleapis.com/x" })).toEqual({
      settings: { maxPerDay: 5, pushKey: null },
      here: false,
    });
    expect(asked).toEqual([{}, { endpoint: "https://fcm.googleapis.com/x" }]);
  });
  test("a browser address must belong to a browser's message service", async () => {
    const { keys } = browser().target;
    for (const endpoint of [
      undefined,
      7,
      "http://fcm.googleapis.com/x",
      "https://127.0.0.1/x",
      "https://fcm.googleapis.com.example.invalid/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user@fcm.googleapis.com/x",
      "https://example.invalid/?https://web.push.apple.com",
    ])
      expect(await ask({ op: "subscribe", endpoint, keys })).toMatchObject({ status: 400, calls: [] });
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/x",
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://web.push.apple.com/x",
      "https://wns2-am3p.notify.windows.com/w/?token=x",
    ])
      expect(pushService(endpoint), endpoint).toBe(true);
  });
});

describe("the beta gate", () => {
  const ask = (path: string, method: string, status?: string) =>
    betaProxy(new NextRequest(`https://beta.example.invalid${path}`, { method }), async () =>
      status
        ? {
            user: { id: A, email: "a@example.invalid", emailVerified: true },
            gate: { user_id: A, approval_status: status, is_active: true, deleted_at: null },
          }
        : null
    );
  test("any visitor can read the message worker, and only that", async () => {
    for (const status of [undefined, "pending", "revoked", "approved"]) {
      const worker = await ask("/sw.js", "GET", status);
      expect([worker.status, worker.headers.get("x-middleware-next")]).toEqual([200, "1"]);
      for (const method of ["POST", "PUT", "DELETE"]) expect((await ask("/sw.js", method, status)).ok).toBe(false);
      for (const path of ["/sw.js/x", "/sw.js.map", "/SW.js", "/x/sw.js"])
        expect((await ask(path, "GET", status)).ok, path).toBe(false);
    }
  });
  test("a pending account is still refused on an app page", async () => {
    for (const path of ["/today", "/notifications"]) {
      const page = await ask(path, "GET", "pending");
      expect(page.status).toBe(307);
      expect(new URL(page.headers.get("location")!).pathname).toBe("/sign-in");
    }
    expect((await ask("/api/flow/reach", "POST", "pending")).status).toBe(403);
    expect((await ask("/today", "GET", "approved")).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("the tick", () => {
  const target = browser().target;
  const db = (answers: Record<string, Input>) => {
    const calls: Input[] = [];
    return { calls, db: async (_: string, args: Input) => (calls.push(args), answers[String(args.op)] ?? {}) };
  };
  test("tells each browser once, and forgets the ones that are gone", async () => {
    const other = { ...target, id: "20000000-0000-4000-8000-000000000002" };
    const { calls, db: rpc } = db({
      tick: { sent: [{ ...message(), subscriptions: [target, other] }], failed: 0 },
    });
    const told: string[] = [];
    await reachTick(1234, rpc, async (to) => (told.push(to.id), to === other ? "gone" : "sent"));
    expect(told).toEqual([target.id, other.id]);
    expect(calls).toEqual([
      { u: SERVER, op: "tick", a: { now: 1234 } },
      { kind: "push", ref: target.id },
      { u: SERVER, op: "gone", a: { ids: [other.id] } },
    ]);
  });
  test("a browser that fails is not tried again and does not fail the tick", async () => {
    let tries = 0;
    const { calls, db: rpc } = db({ tick: { sent: [{ ...message(), subscriptions: [target] }], failed: 0 } });
    await reachTick(1, rpc, async () => (tries++, "failed"));
    expect([tries, calls.length]).toEqual([1, 1]);
  });
  test("says when one person failed, after everyone else was told", async () => {
    let told = 0;
    const { db: rpc } = db({ tick: { sent: [{ ...message(), subscriptions: [target] }], failed: 1 } });
    await expect(reachTick(1, rpc, async () => (told++, "sent"))).rejects.toThrow();
    expect(told).toBe(1);
    await expect(reachTick(1, async () => ({ error: "validation" }))).rejects.toThrow();
  });
  test("fails aloud when the database is only half set up", async () => {
    const names = ["NEXT_PUBLIC_INSFORGE_URL", "INSFORGE_API_KEY"];
    const saved = names.map((name) => process.env[name]);
    try {
      for (const name of names) {
        for (const each of names) delete process.env[each];
        process.env[name] = name === names[0] ? "https://127.0.0.1:1" : "invented";
        await expect(reachTick(1), name).rejects.toThrow();
      }
    } finally {
      names.forEach((name, i) => {
        if (saved[i] === undefined) delete process.env[name];
        else process.env[name] = saved[i];
      });
    }
  });
  test("the jobs area can leave a message", async () => {
    const { calls, db: rpc } = db({ job: { queued: true } });
    expect(await announceJob(rpc, A, { key: "run:done", body: "Your job is done." })).toEqual({ queued: true });
    expect(calls[0]).toEqual({
      u: SERVER,
      op: "job",
      a: { userId: A, key: "run:done", body: "Your job is done.", targetId: null },
    });
  });
});

describe("a browser message", () => {
  test("is encrypted for that browser only and signed with the site's key", async () => {
    const { ecdh, auth, target } = browser();
    const sent: { url: string; init: RequestInit }[] = [];
    const out = await pushTo(target, message(), details, async (url, init) => {
      sent.push({ url, init });
      return new Response(null, { status: 201 });
    });
    expect(out).toBe("sent");
    expect(sent).toHaveLength(1);
    const { url, init } = sent[0];
    expect(url).toBe(target.endpoint);
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toStartWith("vapid t=");
    expect(headers.get("ttl")).toBe("900");
    const body = Buffer.from(init.body as Uint8Array);
    expect(body.toString("latin1")).not.toContain("report");
    const plain = ece.decrypt(body, { version: "aes128gcm", privateKey: ecdh, authSecret: auth.toString("base64url") });
    // An id and a fixed line. None of the person's own words, not even encrypted.
    expect(JSON.parse(plain.toString("utf8"))).toEqual({ id: message().id, body: "Tempo has a message for you" });
  });
  test("sends the task id with one reminder and the count with several, and no task words", async () => {
    const { ecdh, auth, target } = browser();
    const plain = async (item: Parameters<typeof pushTo>[1]) => {
      let body = Buffer.alloc(0);
      await pushTo(target, item, details, async (_url, init) => {
        body = Buffer.from(init.body as Uint8Array);
        return new Response(null, { status: 201 });
      });
      return JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: ecdh, authSecret: auth.toString("base64url") }).toString("utf8"));
    };
    const task = "00000000-0000-4000-8000-0000000000aa";
    expect(await plain({ ...message("job"), kind: "task", targetId: task, body: "Call the clinic" })).toEqual({
      id: message().id,
      body: "Tempo has a message for you",
      taskId: task,
    });
    expect(await plain({ ...message("job"), kind: "task", targetId: task, waited: 3, previewDevice: target.id, body: "Call the clinic" })).toEqual({
      id: message().id,
      body: "Tempo has a message for you",
      waited: 3,
    });
  });
  test("never throws, and knows a browser that is gone", async () => {
    const { target } = browser();
    const answer = (status: number) => pushTo(target, message(), details, async () => new Response(null, { status }));
    expect([await answer(410), await answer(404), await answer(500), await answer(201)]).toEqual([
      "gone",
      "gone",
      "failed",
      "sent",
    ]);
    const lost = async () => Promise.reject(new Error("offline"));
    expect(await pushTo(target, message(), details, lost)).toBe("failed");
    // Without keys, or to an address that is not a message service, nothing leaves the server.
    const never = async () => {
      throw new Error("must not send");
    };
    expect(await pushTo(target, message(), null, never)).toBe("failed");
    let left = 0;
    await pushTo({ ...target, endpoint: "https://127.0.0.1/x" }, message(), details, async () => (left++, new Response()));
    expect(left).toBe(0);
  });
  test("needs all three settings", () => {
    expect(vapid(env)).toEqual(details);
    for (const name of Object.keys(env)) expect(vapid({ ...env, [name]: " " })).toBeNull();
    expect(vapid({ ...env, TEMPO_VAPID_SUBJECT: "someone" })).toBeNull();
  });
});

describe("public/sw.js", () => {
  const source = readFileSync(join(import.meta.dir, "../../apps/web/public/sw.js"), "utf8");
  function worker(push?: { endpoint: string; gone?: boolean }, answer: (to: string | Request, init?: RequestInit) => Promise<Response> = async () => new Response(null, { status: 204 })) {
    const on: Record<string, (event: unknown) => void> = {};
    const log = { shown: [] as [string, Record<string, any>][], sent: [] as string[], opened: [] as string[], told: 0 };
    const self = {
      addEventListener: (name: string, run: (event: unknown) => void) => (on[name] = run),
      registration: {
        showNotification: async (title: string, options: Record<string, any>) => log.shown.push([title, options]),
        pushManager: {
          getSubscription: async () =>
            push && !push.gone
              ? { toJSON: () => ({ endpoint: push.endpoint, keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => (push.gone = true) }
              : null,
        },
      },
      clients: {
        matchAll: async () => [{ postMessage: () => log.told++ }],
        openWindow: async (path: string) => log.opened.push(path),
        claim: async () => {},
      },
      skipWaiting() {},
    };
    const send = async (to: string | Request, init?: RequestInit) => {
      log.sent.push(typeof to === "string" ? `${to} ${init?.body}` : new URL(to.url).pathname);
      return answer(to, init);
    };
    // Three seconds pass at once.
    new Function("self", "fetch", "setTimeout", source)(self, send, (run: () => void) => setTimeout(run, 20));
    const fire = async (name: string, event: object) => {
      const work: unknown[] = [];
      let response: Promise<Response> | undefined;
      on[name]({ ...event, waitUntil: (p: unknown) => work.push(p), respondWith: (p: Promise<Response>) => (response = p) });
      await Promise.all(work);
      return response;
    };
    return { log, fire, push };
  }
  const post = (path: string) => ({ request: new Request(`https://beta.example.invalid${path}`, { method: "POST" }) });
  test("shows one fixed line, whatever was sent, and tells an open Tempo", async () => {
    const { log, fire } = worker();
    // Also a message that an older server sent with words in it.
    await fire("push", { data: { json: () => ({ id: "m1", kind: "start", body: "Call the clinic", url: "/tracking" }) } });
    expect(log.shown).toEqual([["Tempo", { body: PUSH_LINE, tag: "m1" }]]);
    expect(log.told).toBe(1);
    for (const data of [null, { json: () => null }, { json: () => ({ id: { words: "Call the clinic" } }) }]) await fire("push", { data });
    expect(log.shown.slice(1)).toEqual(Array(3).fill(["Tempo", { body: PUSH_LINE, tag: undefined }]));
  });
  test("a tap opens the coach's messages and sends nothing", async () => {
    const { log, fire } = worker();
    await fire("notificationclick", { action: "", notification: { close() {}, data: { url: "https://example.invalid" } } });
    expect([log.opened, log.sent]).toEqual([["/notifications"], []]);
    expect(Object.values(routes).map((r) => r.path)).toContain("/notifications");
  });
  test("a tap that cannot ask leaves the reminder closed, and a gone task says so", async () => {
    const task = "00000000-0000-4000-8000-0000000000aa";
    const tap = { action: "", notification: { close() {}, data: { id: task } } };
    const signedOut = worker(undefined, async () => Response.json({ error: "session" }, { status: 403 }));
    await signedOut.fire("notificationclick", tap);
    expect(signedOut.log.opened).toEqual(["/reminder-wait"]);
    const offline = worker(undefined, async () => {
      throw Error("offline");
    });
    await offline.fire("notificationclick", tap);
    expect(offline.log.opened).toEqual(["/reminder-wait"]);
    const gone = worker(undefined, async () => Response.json({ here: false }));
    await gone.fire("notificationclick", tap);
    expect(gone.log.opened).toEqual(["/reminder-gone"]);
    expect(source).toContain("This reminder can't be opened right now");
  });
  test("a tap on a very slow network gives up and says so", async () => {
    const real = AbortSignal.timeout;
    const waits: number[] = [];
    AbortSignal.timeout = ms => (waits.push(ms), real.call(AbortSignal, 1));
    try {
      const slow = worker(undefined, (_url, init) =>
        new Promise<Response>((_, no) => init?.signal?.addEventListener("abort", () => no(init.signal!.reason))));
      await slow.fire("notificationclick", { action: "", notification: { close() {}, data: { id: "00000000-0000-4000-8000-0000000000aa" } } });
      expect([waits, slow.log.opened]).toEqual([[3000], ["/reminder-wait"]]);
    } finally {
      AbortSignal.timeout = real;
    }
  }, 2000);
  test("signing out turns the browser off first, on the server too", async () => {
    const { log, fire, push } = worker({ endpoint: "https://fcm.googleapis.com/one" });
    expect((await (await fire("fetch", post(betaSignOutPath)))!).status).toBe(204);
    expect(push!.gone).toBe(true);
    expect(log.sent).toEqual([
      `/api/flow/reach ${JSON.stringify({ endpoint: "https://fcm.googleapis.com/one", keys: { p256dh: "p", auth: "a" }, op: "unsubscribe" })}`,
      betaSignOutPath,
    ]);
  });
  test("nothing keeps a person from signing out, and other requests are left alone", async () => {
    let calls = 0;
    const slow = worker({ endpoint: "x" }, () => (calls++ ? Promise.resolve(new Response(null, { status: 204 })) : new Promise(() => {})));
    expect((await (await slow.fire("fetch", post(betaSignOutPath)))!).status).toBe(204);
    const broken = worker({ endpoint: "x" }, async () => {
      if (!calls--) return new Response(null, { status: 204 });
      throw Error("offline");
    });
    calls = 1;
    expect((await (await broken.fire("fetch", post(betaSignOutPath)))!).status).toBe(204);
    const other = worker({ endpoint: "x" });
    for (const path of ["/api/flow/reach", "/api/chat", betaSignOutPath + "/x"]) expect(await other.fire("fetch", post(path))).toBeUndefined();
    expect(await other.fire("fetch", { request: new Request(`https://beta.example.invalid${betaSignOutPath}`) })).toBeUndefined();
    expect([other.push!.gone, other.log.sent]).toEqual([undefined, []]);
  });
});

// Two people, one after the other, in one real Chrome with the real worker and the real lib/reach/browser.ts. Only the
// browser's push address is invented, because a real one needs Google's service. The server keeps one owner per address,
// as the SQL does (apps/web/lib/reach/flow-reach.sql tests that part).
describe("two people in one browser", () => {
  const words = "Call the clinic about my results";
  let chrome: Browser;
  let context: BrowserContext;
  let site: ReturnType<typeof Bun.serve>;
  let owners: Map<string, string>;
  let calls: string[];
  /** The invented address lives in the browser's own cache, so the page and the worker share it. */
  const inventedPush = `
    const endpoint = "https://fcm.googleapis.com/fcm/send/one";
    const saved = async () => (await caches.open("push")).match("/push");
    const push = {
      endpoint, options: {}, toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => (await caches.open("push")).delete("/push"),
    };
    PushManager.prototype.getSubscription = async () => ((await saved()) ? push : null);
    PushManager.prototype.subscribe = async () => (await (await caches.open("push")).put("/push", new Response("on")), push);
  `;
  beforeAll(async () => {
    const built = await Bun.build({ entrypoints: [join(import.meta.dir, "../../apps/web/lib/reach/browser.ts")], target: "browser" });
    const library = await built.outputs[0].text();
    const javascript = { headers: { "content-type": "text/javascript" } };
    clearOldPipes(); // Before the server opens: launchChrome clears them too, and could close the server's own connection.
    site = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        const who = /who=(\w)/.exec(request.headers.get("cookie") ?? "")?.[1];
        if (pathname === "/sw.js")
          return new Response(inventedPush + readFileSync(join(import.meta.dir, "../../apps/web/public/sw.js"), "utf8"), javascript);
        if (pathname === "/push.js") return new Response(inventedPush, javascript);
        if (pathname === "/reach.js") return new Response(library, javascript);
        if (pathname === betaSignOutPath) {
          calls.push(`${who} sign-out`);
          if (!sameOriginSignOut(request)) return new Response(null, { status: 403 });
          return new Response(null, { status: 204, headers: { "set-cookie": "who=; Path=/; Max-Age=0" } });
        }
        if (pathname === "/api/flow/reach") {
          const { op, endpoint, keys } = (await request.json()) as { op: string; endpoint: string; keys?: { auth: string } };
          calls.push(`${who} ${op}`);
          if (!who) return Response.json({ error: "session" }, { status: 403 });
          if (op === "subscribe") owners.set(endpoint, who);
          if (op === "unsubscribe" && (owners.get(endpoint) === who || keys?.auth === "a")) owners.delete(endpoint);
          return Response.json({ here: owners.get(endpoint) === who });
        }
        return new Response("<!doctype html><title>Tempo</title><script src=/push.js></script>", { headers: { "content-type": "text/html" } });
      },
    });
    // The full Chrome without a window. The smaller headless shell cannot show notifications.
    chrome = await launchChrome({ args: ["--no-sandbox", "--headless=new"], ignoreDefaultArgs: ["--headless", "--headless=old"] });
  }, 60_000);
  afterAll(async () => {
    await chrome?.close();
    await site?.stop(true);
  });
  afterEach(() => context?.close());

  async function open() {
    owners = new Map();
    calls = [];
    context = await chrome.newContext();
    await context.grantPermissions(["notifications"], { origin: site.url.origin });
    const page = await context.newPage();
    const signIn = async (who: string) => {
      await context.addCookies([{ name: "who", value: who, url: site.url.origin }]);
      await page.goto(site.url.href);
    };
    /** Runs lib/reach/browser.ts the way Reach.tsx does. */
    const reachDoes = (what: "turn on" | "look") =>
      page.evaluate(async (what) => {
        const from = "/reach.js";
        const { subscribePush, checkPush } = await import(from);
        const call = async (op: string, input: object) => {
          const response = await fetch("/api/flow/reach", { method: "POST", body: JSON.stringify({ ...input, op }) });
          if (!response.ok) throw Error("refused");
          return response.json();
        };
        if (what === "turn on") return subscribePush("key", (push: object) => call("subscribe", push));
        return checkPush(
          async (endpoint: string) => (await call("settings", { endpoint })).here,
          (push: object) => call("unsubscribe", push)
        );
      }, what);
    const address = () => page.evaluate(async () => !!(await (await navigator.serviceWorker.ready).pushManager.getSubscription()));
    return { page, signIn, reachDoes, address };
  }

  test("signing out ends it for the browser and on the server, before the session ends", async () => {
    const { page, signIn, reachDoes, address } = await open();
    await signIn("a");
    expect(await reachDoes("turn on")).toBeNull();
    expect([await reachDoes("look"), await address(), owners.size]).toEqual([true, true, 1]);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    calls.length = 0;
    // The same request that the app makes (lib/insforge/flow/adapter.ts).
    const status = await page.evaluate(
      async (path) => (await fetch(path, { method: "POST", headers: { "x-tempo-session": "1" }, mode: "same-origin", redirect: "error" })).status,
      betaSignOutPath
    );
    expect(status).toBe(204);
    expect(calls).toEqual(["a unsubscribe", "a sign-out"]);
    expect([await address(), owners.size]).toEqual([false, 0]);
    expect((await context.cookies()).filter((c) => c.name === "who")).toEqual([]);
  }, 30_000);

  test("the next person never gets the words of the one before, and the browser stops being theirs", async () => {
    const { page, signIn, reachDoes, address } = await open();
    await signIn("a");
    await reachDoes("turn on");
    // A's session ended without a sign-out, so B finds a browser that is still set to A.
    await signIn("b");
    const devtools = await context.newCDPSession(page);
    const registered = new Promise<string>((found) =>
      devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => registrations[0] && found(registrations[0].registrationId))
    );
    await devtools.send("ServiceWorker.enable");
    // Chrome says what it shows and when the worker has finished with the message. Asking for the notifications before
    // that can lose one for good: Chrome shows it, but its list stays empty.
    const displayed: Record<string, string>[] = [];
    let completed = false;
    let settle = () => {};
    const finished = new Promise<void>((done) => (settle = done));
    const heard = ({ backgroundServiceEvent: event }: { backgroundServiceEvent: { origin: string; eventName: string; eventMetadata: { key: string; value: string }[] } }) => {
      if (new URL(event.origin).origin !== site.url.origin) return;
      if (event.eventName === "Notification displayed") displayed.push(Object.fromEntries(event.eventMetadata.map(({ key, value }) => [key, value])));
      if (event.eventName === "Push event completed") completed = true;
      if (completed && displayed.length) settle();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown: { title: string; body: string; data: unknown }[];
    devtools.on("BackgroundService.backgroundServiceEventReceived", heard);
    try {
      for (const service of ["pushMessaging", "notifications"] as const) {
        await devtools.send("BackgroundService.setRecording", { shouldRecord: true, service });
        await devtools.send("BackgroundService.startObserving", { service });
      }
      // A message that was already on its way, even one that carries A's words.
      await devtools.send("ServiceWorker.deliverPushMessage", {
        origin: site.url.href,
        registrationId: await registered,
        data: JSON.stringify({ id: "m1", body: words, url: "/tracking" }),
      });
      const late = new Promise<never>((_, fail) => {
        timer = setTimeout(
          () => fail(Error(`5 seconds after the message: Chrome showed ${displayed.length} notifications, and the worker had ${completed ? "" : "not "}finished with it`)),
          5000
        );
      });
      const read = finished.then(() =>
        page.evaluate(async () => {
          const all = await (await navigator.serviceWorker.ready).getNotifications();
          return all.map((n) => ({ title: n.title, body: n.body, data: n.data }));
        })
      );
      shown = await Promise.race([read, late]);
    } finally {
      clearTimeout(timer);
      devtools.off("BackgroundService.backgroundServiceEventReceived", heard);
    }
    // Everything that was on the screen, also what another notification replaced at once.
    expect(displayed).toEqual([{ Title: "Tempo", Body: PUSH_LINE }]);
    expect(shown).toEqual([{ title: "Tempo", body: PUSH_LINE, data: null }]);
    expect(JSON.stringify(shown)).not.toContain("clinic");
    expect(await reachDoes("look")).toBe(false);
    expect([await address(), owners.size]).toEqual([false, 0]);
    // B can turn it on for themselves. A who comes back finds it off again.
    await reachDoes("turn on");
    expect([await reachDoes("look"), [...owners.values()]]).toEqual([true, ["b"]]);
    await signIn("a");
    expect([await reachDoes("look"), await address(), owners.size]).toEqual([false, false, 0]);
  }, 30_000);

  test("a server that cannot answer changes nothing", async () => {
    const { signIn, reachDoes, address } = await open();
    await signIn("a");
    await reachDoes("turn on");
    await context.clearCookies();
    await expect(reachDoes("look")).rejects.toThrow("refused");
    expect([await address(), owners.size]).toEqual([true, 1]);
  }, 30_000);
});

describe("on the screen", () => {
  const show = (node: ReactNode, mock = true) =>
    renderToStaticMarkup(
      createElement(
        Context.Provider,
        { value: { cal: calendar("Europe/Berlin"), mock, rows: { nags: [], notifications: [] }, answers: {} } as unknown as View },
        node
      )
    );
  test("each message says what it is, when it came, and has three answers in words", () => {
    for (const kind of ["morning", "start", "evening", "job"] as const) {
      const html = show(createElement(CoachMessage, { item: message(kind), answer: () => {} }));
      // The sentence of a morning or a start has its own hours, so the heading has none.
      if (kind === "morning" || kind === "start") expect(html).toMatch(/<time [^>]*><\/time>/);
      expect(html.includes("11:00 AM")).toBe(kind === "evening" || kind === "job");
      expect(html.match(/<button/g)).toHaveLength(3);
      expect(html).toContain("Skip this one");
      expect(html).toContain(kind === "start" ? "In 10 minutes" : "In an hour");
      expect(html).not.toMatch(/Reminder:|overdue|missed|failed/i);
    }
  });
  test("practice says that the coach does not write first", () => {
    expect(show(createElement(Notifications))).toContain("does not write first in practice");
  });
  test("says that it is loading, so a slow answer is never a blank screen", () => {
    expect(show(createElement(Notifications), false)).toContain("Loading the coach’s messages…");
    expect(show(createElement(Notifications))).not.toContain("Loading");
  });
  test("says On only when this browser is the signed-in person's own", () => {
    const settings = { browserOn: true, pushKey: "key" } as ReachSettings;
    const words = (here: boolean, browserOn = true) =>
      show(createElement(BrowserMessages, { settings: { ...settings, browserOn }, here, load: () => {} }));
    expect(words(true)).toContain("On. The coach can reach you here");
    // Turned on in another browser, or this one is still set to someone else.
    expect(words(false)).toContain("Off. Turn this on");
    expect(words(true, false)).toContain("Off. Turn this on");
  });
});
