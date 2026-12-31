import { Transpiler } from "bun";
import { expect, mock, test } from "bun:test";
import { mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { EventEmitter } from "node:events";
const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "delivery-"));
const server = "http://127.0.0.1:3171";
let who = "one",
  online = true,
  confirm = false;
const saved = new Map<string, string>();
const requests: string[] = [];
const arrivals: string[] = [];
let holdPages: Promise<void> | null = null;
let loseReply = false;
const ses = {
  cookies: new EventEmitter(),
  clearStorageData: async () => {},
  clearCache: async () => {},
  async fetch(url: string, init: RequestInit) {
    requests.push(url);
    if (init.signal?.aborted) throw new Error("aborted");
    if (!online) throw new Error();
    if (url.endsWith("/refresh")) return Response.json({ user: { id: who } });
    if (url !== `${server}/api/flow/pages`) throw new Error();
    const input = JSON.parse(String(init.body));
    if (input.op !== "from_template") throw new Error();
    arrivals.push(input.attemptId);
    saved.set(input.attemptId, input.body);
    if (holdPages) {
      await Promise.race([
        holdPages,
        new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        }),
      ]);
    }
    if (loseReply || !confirm) throw new Error();
    return Response.json({ saved: true, noteId: input.attemptId });
  },
};
mock.module("electron", () => ({
  session: { defaultSession: ses },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));
test("offline send, restart, account change, lost acknowledgement and confirmed retry", async () => {
  const { captureService } = await import("../core/capture");
  const restart = () =>
    captureService(
      dir,
      () => server,
      () => {},
      () => {}
    );
  const first = restart();
  await first.sync();
  online = false;
  expect(first.edit("local words")).toBe(true);
  expect(first.submit("local words").locked).toBe(true);
  await new Promise((resolve) => setImmediate(resolve));
  const second = restart();
  expect(second.state().text).toBe("");
  online = true;
  who = "two";
  await second.sync();
  expect(second.state().text).toBe("");
  expect(saved.size).toBe(0);
  who = "one";
  await second.sync();
  expect(second.state().text).toBe("local words");
  expect(saved.size).toBe(1);
  const third = restart();
  confirm = true;
  await third.sync();
  expect([...saved.values()]).toEqual(["local words"]);
  expect(third.state().text).toBe("");
  expect(
    requests.every(
      (url) => url === `${server}/api/auth/insforge/refresh` || url === `${server}/api/flow/pages`
    )
  ).toBe(true);
});

test("cold offline, permanent refusal and confirmed recovery have distinct states", async () => {
  const { captureService } = await import("../core/capture");
  const service = captureService(
    mkdtempSync(join(root, "retry-")),
    () => server,
    () => {},
    () => {}
  );
  online = false;
  await service.sync();
  expect(service.state().message).toBe(process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.");
  expect(service.edit("cold words")).toBe(true);
  expect(service.state().text).toBe("cold words");
  online = true;
  await service.sync();
  expect(service.state().text).toBe("");
  service.answer(service.state().offer!, true);
  expect(service.state().text).toBe("cold words");
  const send = ses.fetch;
  try {
    for (const code of [400, 404, 413]) {
      ses.fetch = async (url, init) =>
        url.endsWith("/pages")
          ? Response.json({ error: "validation" }, { status: code })
          : send(url, init);
      service.submit("keep this");
      await new Promise((resolve) => setImmediate(resolve));
      expect(service.state()).toMatchObject({ text: "keep this", locked: false });
      expect(service.state().message).toMatch(/edit/i);
    }
  } finally {
    ses.fetch = send;
  }
  confirm = true;
  service.submit("revised");
  await new Promise((resolve) => setImmediate(resolve));
  expect(service.state().message).toMatch(/saved to pages/i);
});

test("a second offline note and an unfinished edit survive earlier receipts", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "batch-"));
  const start = () =>
    captureService(
      profile,
      () => server,
      () => {},
      () => {}
    );
  const service = start();
  online = true;
  await service.sync();
  online = false;
  for (const note of ["first", "second"]) {
    service.submit(note);
    await new Promise((resolve) => setImmediate(resolve));
    expect(service.another().text).toBe("");
  }
  service.edit("unfinished");
  const restarted = start();
  online = confirm = true;
  await restarted.sync();
  await restarted.sync();
  expect(restarted.state().text).toBe("");
  restarted.answer(restarted.state().offer!, true);
  await restarted.sync();
  restarted.answer(restarted.state().offer!, true);
  expect(restarted.state().text).toBe("unfinished");
  expect([...saved.values()].slice(-2)).toEqual(["first", "second"]);
});

test("revalidation holds delivery and retires the editor for a different account", async () => {
  const { captureService } = await import("../core/capture");
  let closed = 0;
  online = true;
  who = "previous";
  const service = captureService(
    mkdtempSync(join(root, "renewal-")),
    () => server,
    () => {
      closed++;
    },
    () => {}
  );
  await service.sync();
  expect(service.edit("unfinished words")).toBe(true);
  service.pause();
  expect(service.state().text).toBe("");
  expect(service.edit("held while checking")).toBe(true);
  expect(service.state().text).toBe("held while checking");
  expect(service.state().message).toBe(process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.");
  expect(closed).toBe(0);
  who = "different";
  await service.sync();
  expect(closed).toBe(1);
  expect(service.state().text).toBe("");
  who = "previous";
  await service.sync();
  expect(service.state().text).toBe("unfinished words");
  service.answer(service.state().offer!, true);
  expect(service.state().text).toBe("unfinished words\n\nheld while checking");
});

test("a slow reply keeps one note and one arrival", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "slow-"));
  online = true;
  confirm = true;
  loseReply = false;
  who = "one";
  arrivals.length = 0;
  let release = () => {};
  holdPages = new Promise<void>((resolve) => {
    release = resolve;
  });
  const service = captureService(
    profile,
    () => server,
    () => {},
    () => {}
  );
  await service.sync();
  service.submit("slow words");
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const retry = service.sync();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(service.state().text).toBe("slow words");
  release();
  holdPages = null;
  await retry;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(saved.get(arrivals[0])).toBe("slow words");
  expect(service.state().text).toBe("");
  expect(service.state().message).toMatch(/saved to pages/i);
}, 20000);

test("a lost reply retries the same note id and the answer ends it", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "lost-"));
  online = true;
  confirm = true;
  loseReply = true;
  holdPages = null;
  who = "one";
  arrivals.length = 0;
  const service = captureService(
    profile,
    () => server,
    () => {},
    () => {}
  );
  await service.sync();
  service.submit("lost words");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(service.state().text).toBe("lost words");
  const id = arrivals[0];
  loseReply = false;
  await service.sync();
  expect(arrivals).toEqual([id, id]);
  expect([...saved.entries()].filter(([, body]) => body === "lost words")).toHaveLength(1);
  expect(service.state().text).toBe("");
});

test("restart while the reply is held keeps one note id until the answer", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "held-"));
  online = true;
  confirm = true;
  loseReply = false;
  who = "one";
  arrivals.length = 0;
  let release = () => {};
  holdPages = new Promise<void>((resolve) => {
    release = resolve;
  });
  const start = () =>
    captureService(
      profile,
      () => server,
      () => {},
      () => {}
    );
  const first = start();
  await first.sync();
  first.submit("held words");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  const id = arrivals[0];
  first.pause();
  const second = start();
  const again = second.sync();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(new Set(arrivals)).toEqual(new Set([id]));
  release();
  holdPages = null;
  await again;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(saved.get(id)).toBe("held words");
  expect([...saved.values()].filter((body) => body === "held words")).toHaveLength(1);
  expect(second.state().text).toBe("");
});

test("multiline: a slow reply keeps one note and one arrival", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "slow-"));
  online = true;
  confirm = true;
  loseReply = false;
  who = "one";
  arrivals.length = 0;
  let release = () => {};
  holdPages = new Promise<void>((resolve) => {
    release = resolve;
  });
  const service = captureService(
    profile,
    () => server,
    () => {},
    () => {}
  );
  await service.sync();
  service.submit("slow words\nsecond line");
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const retry = service.sync();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(service.state().text).toBe("slow words\nsecond line");
  release();
  holdPages = null;
  await retry;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(saved.get(arrivals[0])).toBe("slow words\nsecond line");
  expect(service.state().text).toBe("");
  expect(service.state().message).toMatch(/saved to pages/i);
}, 20000);

test("multiline: a lost reply retries the same note id and the answer ends it", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "lost-"));
  online = true;
  confirm = true;
  loseReply = true;
  holdPages = null;
  who = "one";
  arrivals.length = 0;
  const service = captureService(
    profile,
    () => server,
    () => {},
    () => {}
  );
  await service.sync();
  service.submit("lost words\nsecond line");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  expect(service.state().text).toBe("lost words\nsecond line");
  const id = arrivals[0];
  loseReply = false;
  await service.sync();
  expect(arrivals).toEqual([id, id]);
  expect([...saved.entries()].filter(([, body]) => body === "lost words\nsecond line")).toHaveLength(1);
  expect(service.state().text).toBe("");
});

test("multiline: restart while the reply is held keeps one note id until the answer", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "held-"));
  online = true;
  confirm = true;
  loseReply = false;
  who = "one";
  arrivals.length = 0;
  let release = () => {};
  holdPages = new Promise<void>((resolve) => {
    release = resolve;
  });
  const start = () =>
    captureService(
      profile,
      () => server,
      () => {},
      () => {}
    );
  const first = start();
  await first.sync();
  first.submit("held words\nsecond line");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(arrivals).toHaveLength(1);
  const id = arrivals[0];
  first.pause();
  const second = start();
  const again = second.sync();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(new Set(arrivals)).toEqual(new Set([id]));
  release();
  holdPages = null;
  await again;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(saved.get(id)).toBe("held words\nsecond line");
  expect([...saved.values()].filter((body) => body === "held words\nsecond line")).toHaveLength(1);
  expect(second.state().text).toBe("");
});

test("a sign-in redirect or an ended session asks the shell to open sign-in", async () => {
  const { captureService } = await import("../core/capture");
  const send = ses.fetch;
  let opened = 0;
  const service = captureService(
    mkdtempSync(join(root, "signed-out-")),
    () => server,
    () => {},
    () => {},
    () => {
      opened += 1;
    }
  );
  try {
    ses.fetch = async (url, init) => {
      if (url.endsWith("/refresh"))
        return new Response(null, {
          status: 307,
          headers: { location: "/sign-in?next=%2Ftoday" },
        });
      return send(url, init);
    };
    await service.sync();
    expect(opened).toBe(1);
    expect(service.state().message).toMatch(/sign in/i);
    ses.fetch = async (url, init) => {
      if (url.endsWith("/refresh")) return Response.json({ user: null }, { status: 401 });
      return send(url, init);
    };
    await service.sync();
    expect(opened).toBe(2);
    expect(service.state().message).toMatch(/sign in/i);
    ses.fetch = async (url, init) => {
      if (url.endsWith("/refresh")) throw new Error("Redirect was cancelled");
      return send(url, init);
    };
    await service.sync();
    expect(opened).toBe(3);
    expect(service.state().message).toMatch(/sign in/i);
  } finally {
    ses.fetch = send;
  }
});

test("two people keep separate signed-out and expired captures across restarts", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "people-"));
  const start = () => captureService(profile, () => server, () => {}, () => {});
  const a = start();
  online = confirm = true;
  who = "";
  await a.sync();
  a.edit("first person's draft");
  const old = a.state().version;
  who = "second";
  await a.sync();
  expect(a.state().text).toBe("");
  expect(a.edit("late edit", old)).toBe(false);
  expect(a.state().offer).toBeTruthy();
  a.answer(a.state().offer!, false);
  await a.sync();
  expect(a.state().offer).toBeUndefined();
  online = false;
  a.pause();
  await a.sync();
  expect(a.state().text).toBe("");
  a.submit("second person's note");
  const b = start();
  expect(b.state().text).toBe("");
  online = true;
  who = "first";
  const count = arrivals.length;
  await b.sync();
  expect(arrivals).toHaveLength(count);
  expect(b.state().text).toBe("");
  b.answer(b.state().offer!, true);
  expect(b.state().text).toBe("first person's draft");
  expect(b.state().offer).toBeUndefined();
  await b.sync();
  expect(arrivals).toHaveLength(count);
  who = "second";
  await b.sync();
  expect(b.state().text).toBe("");
  b.answer(b.state().offer!, true);
  await b.sync();
  expect(arrivals).toHaveLength(count + 1);
  expect(saved.get(arrivals.at(-1)!)).toBe("second person's note");
  who = "first";
  await b.sync();
  expect(b.state().text).toBe("first person's draft");
});

test("an input in flight at renewal is recoverable only by the old editor's account", async () => {
  const { captureService } = await import("../core/capture");
  const service = captureService(mkdtempSync(join(root, "race-")), () => server, () => {}, () => {});
  online = true;
  who = "first";
  await service.sync();
  const version = service.state().version;
  who = "second";
  await service.sync();
  expect(service.persist("last word", version)).toBe(true);
  expect(service.state().text).toBe("");
  expect(service.state().offer).toBeUndefined();
  service.edit("new account");
  who = "first";
  await service.sync();
  service.answer(service.state().offer!, true);
  expect(service.state().text).toBe("last word");
  who = "second";
  await service.sync();
  expect(service.state().text).toBe("new account");
});

test("practice refresh after two minutes restores the same draft, revocation shows sign-in with no words", async () => {
  const { practiceSessions, people } = require("../practice.cjs");
  expect(new Set(people).size).toBeGreaterThanOrEqual(8);
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "practice-"));
  let now = Date.now(), ended = false;
  const accounts = practiceSessions(120, () => now);
  const user = { id: "practice-one" };
  let session = accounts.start(user);
  const original = session;
  const old = ses.fetch;
  const restart = () => captureService(profile, () => server, () => {}, () => {}, () => { ended = true; });
  try {
    ses.fetch = async () => {
      if (!accounts.get(session.accessToken)) {
        const renewed = accounts.refresh({ refresh_token: session.refreshToken });
        if (!renewed) return new Response(null, {status: 401});
        session = renewed;
      }
      return Response.json({user: session.user});
    };
    const first = restart();
    await first.sync();
    expect(first.edit("practice draft")).toBe(true);
    now += 121000;
    expect(accounts.get(original.accessToken)).toBeUndefined();
    const second = restart();
    await second.sync();
    expect(second.confirmedUser()).toBe(user.id);
    expect(second.state().text).toBe("practice draft");
    const concurrent = accounts.refresh({ refreshToken: original.refreshToken });
    expect(accounts.get(concurrent.accessToken)).toBe(user.id);
    accounts.revoke(user.id);
    expect(accounts.refresh({ refresh_token: original.refreshToken })).toBeNull();
    expect(accounts.get(concurrent.accessToken)).toBeUndefined();
    const third = restart();
    await third.sync();
    expect(ended).toBe(true);
    expect(third.confirmedUser()).toBeUndefined();
    expect(third.state().text).toBe("");
    expect(third.state().message).toContain("Sign in");
  } finally { ses.fetch = old; }
});

test("the shared walk installs renewal before checking access and pairs the whole login", () => {
  const { fixtureSource } = require("../walk.cjs");
  const source = fixtureSource(true);
  expect(source).toContain("const sessions = practiceSessions(120)");
  expect(fixtureSource(false)).toContain("const sessions = practiceSessions(43200)");
  expect(source).toContain("return json(sessions.start(user))");
  expect(source).toContain("sessions.paired(token)");
  expect(source).toContain("server.sessions.revoke(account.id)");
  expect(source).toContain('url.pathname === "/api/auth/refresh"');
  expect(source.indexOf("sessions.refresh(body)")).toBeLessThan(source.indexOf('if (!user) return json({ message: "signed out" }'));
  expect(new Transpiler({ loader: "ts" }).transformSync(source)).toContain("sessions.refresh(body)");
});
