import { expect, test } from "bun:test";
import { makeInsforgeDataFetch, makeInsforgeSessionSource } from "../../apps/web/lib/insforge/client";
import { createInsforgeSessionStore } from "../../apps/web/lib/insforge/session";

const env = { url: "https://example.invalid", anonKey: "fixture" };
const user = { id: "reader", email: "reader@example.invalid" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const stub = (read: () => Promise<Response>) => Object.assign(read, { preconnect: fetch.preconnect });

for (const fault of [500, 502, 503, "timeout", "offline", "restart", "slow", "sleep", "background expiry", "gateway 401", "empty success"]) {
  test(`keeps the verified page during ${fault} and checks again`, async () => {
    const events = new EventTarget();
    let calls = 0;
    const source = makeInsforgeSessionSource(env, stub(async () => {
      if (++calls === 2) {
        if (typeof fault === "number") return new Response(null, { status: fault });
        if (fault === "gateway 401") return new Response("Gateway", { status: 401 });
        if (fault === "empty success") return Response.json({ user: null });
        if (fault === "slow") await tick();
        if (fault === "timeout" || fault === "slow") throw new DOMException("Late", "TimeoutError");
        if (fault === "background expiry") return new Response("Forbidden", { status: 403 });
        throw new TypeError(fault);
      }
      return Response.json({ user });
    }), events);
    const store = createInsforgeSessionStore(source);
    store.start();
    try {
      await tick();
      const verified = store.getSnapshot();
      expect(verified.status).toBe("signedIn");
      events.dispatchEvent(new Event(fault === "sleep" ? "pageshow" : "focus"));
      await tick();
      await tick();
      expect(store.getSnapshot()).toBe(verified);
      events.dispatchEvent(new Event("online"));
      await tick();
      expect(calls).toBe(3);
      expect(store.getSnapshot()).toBe(verified);
    } finally {
      store.stop();
    }
  });
}

test("a fast clock cannot override a server-verified access cookie", async () => {
  const token = `fixture.${btoa(JSON.stringify({ exp: 1 }))}.fixture`;
  const send = makeInsforgeDataFetch(async () => ({ data: { user }, error: null }),
    () => token, stub(async () => new Response(null, { status: 204 })));
  expect((await send(env.url)).status).toBe(204);
});

test("two tabs serialize cookie refresh before sending credentials", async () => {
  let active = 0;
  let peak = 0;
  let queue = Promise.resolve();
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    locks: { request: (_name: string, run: () => Promise<void>) => {
      queue = queue.then(run);
      return queue;
    } },
  } });
  try {
    const tab = () => makeInsforgeSessionSource(env, stub(async () => {
      peak = Math.max(peak, ++active);
      await tick();
      active--;
      return Response.json({ user });
    }))?.getCurrentUser();
    await Promise.all([tab(), tab()]);
    expect(peak).toBe(1);
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});

test("the shared provider shields a stalled session and restores the verified owner", async () => {
  const schedule = globalThis.setTimeout;
  let expire: (() => void) | undefined;
  let stalled = false;
  const store = createInsforgeSessionStore({
    subscribe: () => () => {},
    getCurrentUser: () => stalled ? new Promise(() => {}) : Promise.resolve({ data: { user }, error: null }),
  });
  try {
    globalThis.setTimeout = Object.assign((fn: () => void, delay: number) => {
      if (delay > 35_000 && delay <= 60_000) expire = fn;
      return schedule(fn, delay);
    }, schedule) as typeof setTimeout;
    store.start();
    await tick();
    expect(store.getSnapshot().status).toBe("signedIn");
    stalled = true;
    store.refetch();
    expire?.();
    expect(store.getSnapshot().status).toBe("loading");
    stalled = false;
    store.refetch();
    await tick();
    expect(store.getSnapshot().status).toBe("signedIn");
  } finally {
    globalThis.setTimeout = schedule;
    store.stop();
  }
});
