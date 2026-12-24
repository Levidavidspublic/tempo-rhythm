// Tests of the reach area. Its wave 1 branch adds to this file.
// The rules themselves run on a real Postgres: apps/web/lib/reach/flow-reach.sql.
import { afterEach, describe, expect, test } from "bun:test";
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement, type ReactNode } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { generateVAPIDKeys } from "../../apps/web/node_modules/web-push";
import { CoachMessage, Notifications } from "../../apps/web/components/flow/Reach";
import { routes } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { reachReplies } from "../../apps/web/lib/ai/fakes/reach";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { pushService, pushTo, vapid } from "../../apps/web/lib/reach/push";
import { type ReachItem, type ReachKind, reachPaths } from "../../apps/web/lib/reach/types";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { betaProxy } from "../../apps/web/proxy";
import { announceJob, reach, reachTick, SERVER } from "../../apps/web/lib/server/ops/flow/reach";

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
    expect(JSON.parse(plain.toString("utf8"))).toEqual({
      id: message().id,
      kind: "start",
      body: message().body,
      url: "/tracking",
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
  function worker(answers = true) {
    const on: Record<string, (event: unknown) => void> = {};
    const log = { shown: [] as [string, Record<string, any>][], posted: [] as Input[], opened: [] as string[], told: 0 };
    const self = {
      addEventListener: (name: string, run: (event: unknown) => void) => (on[name] = run),
      registration: { showNotification: async (title: string, options: Record<string, any>) => log.shown.push([title, options]) },
      clients: {
        matchAll: async () => [{ postMessage: () => log.told++ }],
        openWindow: async (path: string) => log.opened.push(path),
        claim: async () => {},
      },
      skipWaiting() {},
    };
    const send = async (_: string, init: RequestInit) => {
      log.posted.push(JSON.parse(String(init.body)));
      return new Response(null, { status: answers ? 200 : 403 });
    };
    new Function("self", "fetch", readFileSync(join(import.meta.dir, "../../apps/web/public/sw.js"), "utf8"))(self, send);
    const fire = async (name: string, event: object) => {
      const work: unknown[] = [];
      on[name]({ ...event, waitUntil: (p: unknown) => work.push(p) });
      await Promise.all(work);
    };
    return { log, fire };
  }
  const data = { id: "m1", kind: "start", body: "Ready?", url: "/tracking" };
  const click = (action: string, given: object = data) => ({ action, notification: { close() {}, data: given } });
  test("shows the coach's words, once per message, and tells an open Tempo", async () => {
    const { log, fire } = worker();
    await fire("push", { data: { json: () => data } });
    expect(log.shown[0][1]).toMatchObject({ body: "Ready?", tag: "m1" });
    expect(log.told).toBe(1);
    await fire("push", { data: null });
    expect(log.shown[1][1].body).toBe("The coach left you a message.");
  });
  test("answers from the message, and opens only pages of this site", async () => {
    const { log, fire } = worker();
    await fire("notificationclick", click(""));
    await fire("notificationclick", click("skip"));
    await fire("notificationclick", click("snooze"));
    expect(log.posted.map((p) => [p.op, p.id, p.action, p.minutes])).toEqual([
      ["answer", "m1", "open", 10],
      ["answer", "m1", "skip", 10],
      ["answer", "m1", "snooze", 10],
    ]);
    expect(log.opened).toEqual(["/tracking"]);
    for (const url of ["https://example.invalid", "//example.invalid", undefined])
      await fire("notificationclick", click("", { ...data, url }));
    expect(log.opened.slice(1)).toEqual(["/notifications", "/notifications", "/notifications"]);
  });
  test("an answer that is lost opens the messages", async () => {
    const { log, fire } = worker(false);
    await fire("notificationclick", click("skip"));
    expect(log.opened).toEqual(["/notifications"]);
  });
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
      expect(html).toContain("11:00");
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
  test("a browser message opens the same page as the button in the app", () => {
    const paths = Object.values(routes).map((r) => r.path);
    for (const path of Object.values(reachPaths)) expect(paths).toContain(path);
  });
});
