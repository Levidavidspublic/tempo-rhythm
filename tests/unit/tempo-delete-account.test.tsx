// Deleting an account. Who may do it runs on a real Postgres: insforge/tests/access-delete.sql.
import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { POST as connectPost } from "../../apps/web/app/api/connect/[action]/route";
import { POST } from "../../apps/web/app/sign-in/access/route";
import * as dialog from "../../apps/web/components/flow/DeleteAccount";
import { routes } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { GONE_HEADER } from "../../apps/web/lib/access/client";
import { goneTicket, removeUser } from "../../apps/web/lib/access/delete";
import { clearIfGone, forgetPerson, isGone, keepTicket, ownAccount, someoneElse } from "../../apps/web/lib/access/gone";
import { verifyDraft } from "../../apps/web/components/calendar/useSchedule";
import { loadBrainDumpSession, saveBrainDumpSession } from "../../apps/web/lib/brain-dump-session";
import { adoptTab } from "../../apps/web/lib/tab-state";
import { loadTaskDraft, saveTaskDraft } from "../../apps/web/lib/task-draft-session";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { jobsTick } from "../../apps/web/lib/server/ops/flow/jobs";
import { betaProxy } from "../../apps/web/proxy";

const id = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const origin = "https://beta.example.invalid";
const settings = {
  NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid",
  NEXT_PUBLIC_INSFORGE_ANON_KEY: crypto.randomUUID(),
  INSFORGE_API_KEY: crypto.randomUUID(),
  TEMPO_SURFACE: "invite-beta",
  BETA_ALLOWLIST_EMAILS: "listed@example.invalid",
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
};
const saved = Object.keys(settings).map((name) => [name, process.env[name]] as const);
const realFetch = globalThis.fetch;
beforeAll(() => void Object.assign(process.env, settings));
beforeEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

type Seen = { road: string; body: Input; key: string | null };
/** Every call that would leave this process, answered here. */
function network(answer: (seen: Seen) => Response) {
  const seen: Seen[] = [];
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input), origin);
      const one = {
        road: `${init.method ?? "GET"} ${url.pathname}`,
        body: JSON.parse(String(init.body ?? "{}")),
        key: new Headers(init.headers).get("authorization"),
      };
      seen.push(one);
      return answer(one);
    },
    { preconnect: realFetch.preconnect }
  ) as typeof fetch;
  return seen;
}
const DELETE = "DELETE /api/auth/users";
/** InsForge with one signed-in person. `sql` answers flow_access by operation. */
function site(change: { user?: Response; gate?: Input; sql?: Record<string, () => Input>; remove?: () => Response } = {}) {
  return network(({ road, body }) => {
    if (road.endsWith("/api/auth/sessions/current"))
      return change.user ?? Response.json({ user: { id, email: "a@example.invalid", emailVerified: true } });
    if (road.includes("/account_gate"))
      return Response.json({ user_id: id, approval_status: "approved", is_active: true, deleted_at: null, legacy_convex_id: null, ...change.gate });
    if (road === DELETE) return (change.remove ?? (() => Response.json({ deletedCount: 1 })))();
    if (road.endsWith("/rpc/flow_access")) {
      const answers = { delete_me: () => ({ id, gone: false }), person_here: () => ({ here: false }), ...change.sql };
      return Response.json(answers[body.op as keyof typeof answers]?.() ?? {});
    }
    return Response.json({}, { status: 404 });
  });
}
const own = { "content-type": "application/json", "x-tempo-session": "1", cookie: "insforge_access_token=x" };
async function ask(body: Input, headers: Record<string, string> = own) {
  const response = await POST(new NextRequest(`${origin}/sign-in/access`, { method: "POST", headers, body: JSON.stringify(body) }));
  return [response.status, await response.json()];
}
/** A yes from delete_me's own question, for the account of this session. */
const mine = () => goneTicket(id, "own");
const deletes = (seen: Seen[]) => seen.filter(({ road }) => road.startsWith("DELETE"));

describe("a person deletes their own account", () => {
  test("the id is the session's, the server's key is used, and the answer comes after a look", async () => {
    const seen = site();
    expect(await ask({ op: "delete_me", ticket: mine() })).toEqual([200, { state: "deleted" }]);
    const work = seen.filter(({ road }) => road.includes("/rpc/") || road.startsWith("DELETE"));
    expect(work.map(({ road, body }) => body.op ?? road)).toEqual(["delete_me", "disconnect", DELETE, "person_here"]);
    expect(work[0].body).toEqual({ u: id, op: "delete_me", a: {} });
    expect(work[1].body).toEqual({ u: id, op: "disconnect", a: {} });
    expect(work[2]).toEqual({ road: DELETE, body: { userIds: [id] }, key: `Bearer ${settings.INSFORGE_API_KEY}` });
    expect(work[3].body.a).toEqual({ id });
  });

  test("the account selected for removal ends its own connection first", async () => {
    const seen = site({ sql: { delete_person: () => ({ id: other, gone: false }) } });
    expect(await ask({ op: "delete_person", id: other, ticket: goneTicket(other, "other") }))
      .toEqual([200, { state: "deleted" }]);
    const work = seen.filter(({ road }) => road.includes("/rpc/connect_executor") || road === DELETE);
    expect(work.map(({ body }) => body)).toEqual([{ u: other, op: "disconnect", a: {} }, { userIds: [other] }]);
  });

  test("a body that names anyone is refused whole", async () => {
    for (const extra of [{ id: other }, { id }, { userIds: [other] }, { u: other }, { email: "b@example.invalid" }]) {
      const seen = site();
      expect(await ask({ op: "delete_me", ticket: mine(), ...extra })).toEqual([400, { error: "validation" }]);
      expect(deletes(seen)).toEqual([]);
    }
  });

  test("no session, an ended one, a closed account and another site delete nothing", async () => {
    const { cookie: _, ...signedOut } = own;
    const cases: [Parameters<typeof site>[0], Record<string, string>][] = [
      [{}, signedOut],
      [{ user: Response.json({}, { status: 401 }) }, own],
      [{ gate: { approval_status: "revoked" } }, own],
      [{ gate: { approval_status: "pending" } }, own],
      [{ gate: { is_active: false } }, own],
      [{ gate: { user_id: other } }, own],
      [{}, { ...own, "x-tempo-session": "" }],
      [{}, { ...own, "sec-fetch-site": "cross-site" }],
      [{}, { ...own, "content-type": "text/plain" }],
    ];
    for (const [change, headers] of cases) {
      const seen = site(change);
      expect((await ask({ op: "delete_me", ticket: mine() }, headers))[0]).toBe(403);
      expect(deletes(seen)).toEqual([]);
    }
  });

  test("the database can say no: a shared account, the last admin", async () => {
    for (const [error, status] of [["forbidden", 403], ["conflict", 409], ["approval", 403]] as const)
      for (const op of ["delete_ask", "delete_me"]) {
        const seen = site({ sql: { delete_me: () => ({ error }) as never } });
        expect(await ask(op === "delete_ask" ? { op, id } : { op, ticket: mine() })).toEqual([status, { error }]);
        expect(deletes(seen)).toEqual([]);
      }
  });
});

describe("a yes belongs to one account", () => {
  const refusedWith = async (body: Input, answer: unknown[], change: Parameters<typeof site>[0] = {}) => {
    const seen = site(change);
    expect(await ask(body)).toEqual(answer);
    expect(deletes(seen)).toEqual([]);
  };
  const stale = [409, { error: "stale" }];
  const invalid = [400, { error: "validation" }];

  test("delete_me needs the ticket of delete_ask, for the account that is signed in now", async () => {
    const good = mine();
    await refusedWith({ op: "delete_me", ticket: goneTicket(other, "own") }, stale);
    for (const ticket of [
      undefined, null, "", "x", id, 7, [good], `${good}0`, `${good[0] === "A" ? "B" : "A"}${good.slice(1)}`,
      // The other kinds are for looking, and for an admin.
      goneTicket(id, "look"), goneTicket(id, "other"),
      // Good for a look the whole day, and for a deletion ten minutes.
      goneTicket(id, "own", Date.now() - 601_000),
    ])
      await refusedWith({ op: "delete_me", ticket }, invalid);
    site();
    expect((await ask({ op: "delete_me", ticket: goneTicket(id, "own", Date.now() - 500_000) }))[0]).toBe(200);
  });

  test("an admin's yes names the same person as the request", async () => {
    const sql = { delete_person: () => ({ id: other, gone: false }) } as never;
    await refusedWith({ op: "delete_person", id: other, ticket: goneTicket(id, "other") }, stale, { sql });
    for (const ticket of [undefined, "x", goneTicket(other, "look"), goneTicket(other, "own"), goneTicket(other, "other", Date.now() - 601_000)])
      await refusedWith({ op: "delete_person", id: other, ticket }, invalid, { sql });
  });

  test("the question names the account on the screen, and another session gets no ticket", async () => {
    await refusedWith({ op: "delete_ask", id: other }, stale);
    await refusedWith({ op: "delete_ask" }, invalid);
    site();
    const [status, { ticket }] = await ask({ op: "delete_ask", id });
    expect(status).toBe(200);
    expect(await ask({ op: "delete_me", ticket })).toEqual([200, { state: "deleted" }]);
    const [, look] = await ask({ op: "gone_ticket" });
    await refusedWith({ op: "delete_me", ticket: look.ticket }, invalid);
  });

  test("the session is read again directly before the DELETE", async () => {
    const user = (who: string) => Response.json({ user: { id: who, email: "a@example.invalid", emailVerified: true } });
    const gate = (who: string) => Response.json({ user_id: who, approval_status: "approved", is_active: true, deleted_at: null, legacy_convex_id: null });
    // While the database says yes, another account signs in, or this one is signed out.
    for (const [body, op] of [
      [{ op: "delete_me", ticket: mine() }, "delete_me"],
      [{ op: "delete_person", id: other, ticket: goneTicket(other, "other") }, "delete_person"],
    ] as const)
      for (const after of [other, null]) {
        let who: string | null = id;
        const seen = network(({ road, body: sent }) => {
          if (road.endsWith("/sessions/current")) return who ? user(who) : Response.json({}, { status: 401 });
          if (road.includes("/account_gate")) return gate(who ?? "");
          if (sent.op === op) who = after;
          return Response.json(sent.op === "person_here" ? { here: true } : { id, gone: false });
        });
        expect(await ask(body)).toEqual(stale);
        expect(deletes(seen)).toEqual([]);
        expect(seen.filter(({ road }) => road.endsWith("/sessions/current"))).toHaveLength(2);
      }
  });
});

describe("the answer is what was read back", () => {
  const down = () => {
    throw Error("late");
  };
  const db = (...looks: (boolean | Error)[]) => {
    const asked: unknown[] = [];
    const rpc: Rpc = async (name, { a }) => {
      if (name === "connect_executor") throw Error("offline");
      asked.push(a);
      const here = looks.length > 1 ? looks.shift() : looks[0];
      if (here instanceof Error) throw here;
      return { here };
    };
    return { rpc, asked };
  };
  const waited: number[] = [];
  const remove = (rpc: Rpc) => removeUser(id, rpc, async (ms) => void waited.push(ms));

  test("an unclear answer is looked up by id", async () => {
    site({ remove: down });
    const first = db(false);
    expect(await remove(first.rpc)).toBe("deleted");
    expect(first.asked).toEqual([{ id }]);
    // Still busy at the first look, done at the second.
    expect(await remove(db(true, false).rpc)).toBe("deleted");
    // Not a yes, and not a no either.
    expect(await remove(db(true).rpc)).toBe("unsure");
    expect(await remove(db(Error("down")).rpc)).toBe("unsure");
    expect(waited).toEqual([500, 500, 1500, 500, 1500]);
  });
  test("InsForge's word alone is not enough, in either direction", async () => {
    site();
    expect(await remove(db(true).rpc)).toBe("unsure");
    expect(await remove(db(Error("down")).rpc)).toBe("unsure");
    site({ remove: () => Response.json({}, { status: 500 }) });
    expect(await remove(db(true).rpc)).toBe("unsure");
    // It was gone already.
    site({ remove: () => Response.json({}, { status: 404 }) });
    expect(await remove(db(false).rpc)).toBe("deleted");
  });
  test("once it was asked for, a row that is still there proves nothing: the deletion can be on its way", async () => {
    const answers = [
      ...[408, 429, 500, 502, 503, 504, 400, 401, 403].map((status) => () => Response.json({}, { status })),
      () => new Response("<html>gateway", { status: 200 }),
      () => Response.json({ deletedCount: 0 }),
    ];
    for (const answer of answers) {
      site({ remove: answer });
      const still = db(true);
      expect(await remove(still.rpc)).toBe("unsure");
      expect(still.asked.length).toBeGreaterThan(2);
      // It went through between two looks.
      expect(await remove(db(true, true, false).rpc)).toBe("deleted");
    }
  });
  test("without the server's settings nothing is called and nothing is claimed", async () => {
    const seen = site();
    delete process.env.INSFORGE_API_KEY;
    expect(await remove(db(true).rpc)).toBe("unsure");
    process.env.INSFORGE_API_KEY = settings.INSFORGE_API_KEY;
    expect(seen).toEqual([]);
  });
});

describe("a second try after a lost reply", () => {
  const look = async (ticket: string, headers: Record<string, string> = {}) => {
    const request = new NextRequest(`${origin}/api/connect/tokens`, {
      method: "POST",
      headers: { "x-tempo-session": "1", [GONE_HEADER]: ticket, ...headers },
    });
    // The proxy opens this address without a session.
    expect((await betaProxy(request, async () => null)).headers.get("x-middleware-next")).toBe("1");
    const response = await connectPost(request, { params: Promise.resolve({ action: "tokens" }) });
    return [response.status, await response.json()];
  };
  test("ends as deleted, without a session and without deleting again", async () => {
    site();
    const [, { ticket }] = await ask({ op: "delete_ask", id });
    const seen = site();
    expect(await look(ticket)).toEqual([200, { state: "deleted" }]);
    expect(seen.map(({ body }) => [body.op, body.a])).toEqual([["person_here", { id }]]);
    site({ sql: { person_here: () => ({ here: true }) as never } });
    expect(await look(ticket)).toEqual([200, { state: "here" }]);
    site({ sql: { person_here: () => ({}) as never } });
    expect((await look(ticket))[0]).toBe(503);
  });
  test("a ticket is for one account and one day, names nobody, and only this server writes it", async () => {
    const seen = site();
    const ticket = goneTicket(id, "look");
    expect(ticket + Buffer.from(ticket, "base64url").toString("latin1")).not.toContain(id);
    for (const wrong of [
      "", "x", id, other, `${ticket}0`, `${ticket}.x`, ticket.slice(0, -1), `${ticket[0] === "A" ? "B" : "A"}${ticket.slice(1)}`,
      ticket.slice(0, 30) + goneTicket(other, "look").slice(30),
      goneTicket(id, "look", Date.now() - 86_400_001),
    ])
      expect(await look(wrong)).toEqual([403, { error: "forbidden" }]);
    expect((await look(ticket, { "x-tempo-session": "" }))[0]).toBe(403);
    expect((await look(ticket, { "sec-fetch-site": "cross-site" }))[0]).toBe(403);
    expect(seen).toEqual([]);
  });

  test("the question has one address, and on the others the header means nothing", async () => {
    const seen = site();
    for (const action of ["skills", "memory", "executor", "agents"]) {
      const request = new NextRequest(`${origin}/api/connect/${action}`, {
        method: "POST",
        headers: { "x-tempo-session": "1", [GONE_HEADER]: goneTicket(id, "look") },
      });
      const response = await connectPost(request, { params: Promise.resolve({ action }) });
      expect([response.status, await response.json()]).toEqual([403, {}]);
    }
    expect(seen).toEqual([]);
  });

  /** The browser's side. Each road has its answers in order, and the last one stays. */
  function browser(answers: Record<string, (Response | "lost")[]>) {
    return network(({ road, body }) => {
      const list = answers[String(body.op ?? "look")];
      if (!list) throw Error(road);
      const next = list.length > 1 ? list.shift() : list[0];
      if (next === "lost" || !next) throw Error("lost");
      return next.clone();
    });
  }
  /** Someone new, so nothing of another test is still open. */
  const me = () => crypto.randomUUID();
  const asked = (seen: Seen[]) => seen.map(({ body }) => body.op ?? "look");
  const ticketed = [Response.json({ ticket: "t" })];
  const forbidden = new Response("Forbidden", { status: 403 });

  test("the browser looks by itself, and Try again looks before it asks again", async () => {
    let seen = browser({ delete_ask: ticketed, delete_me: ["lost"], look: [Response.json({ state: "deleted" })] });
    expect(await ownAccount(me())()).toBe("deleted");
    expect(asked(seen)).toEqual(["delete_ask", "delete_me", "look"]);

    seen = browser({ delete_ask: ticketed, delete_me: ["lost"], look: ["lost", Response.json({ state: "deleted" })] });
    const again = ownAccount(me());
    expect(await again()).toBe("unsure");
    expect(await again()).toBe("deleted");
    expect(asked(seen)).toEqual(["delete_ask", "delete_me", "look", "look"]);

    // The proxy refuses a session that ended for another reason. That is no proof of anything.
    browser({ delete_ask: ticketed, delete_me: [forbidden], look: [Response.json({ state: "here" })] });
    expect(await ownAccount(me())()).toBe("here");
    browser({ delete_ask: ticketed, delete_me: [Response.json({ state: "unsure" })], look: ["lost"] });
    expect(await ownAccount(me())()).toBe("unsure");
  });
  test("nothing is asked for before the server gave a ticket", async () => {
    const seen = browser({ delete_ask: ["lost"] });
    await expect(ownAccount(me())()).rejects.toMatchObject({ code: "unavailable" });
    expect(asked(seen)).toEqual(["delete_ask"]);
  });
  test("an admin's lost reply is unsure, and a refusal before anything was sent is a refusal", async () => {
    const seen = browser({
      delete_ask_person: ticketed,
      delete_person: ["lost"],
      look: ["lost", Response.json({ state: "deleted" })],
    });
    const ask = someoneElse(me());
    expect([await ask(), await ask()]).toEqual(["unsure", "deleted"]);
    expect(asked(seen)).toEqual(["delete_ask_person", "delete_person", "look", "look"]);
    const no = [Response.json({ error: "forbidden" }, { status: 403 })];
    browser({ delete_ask_person: no });
    await expect(someoneElse(me())()).rejects.toMatchObject({ code: "forbidden" });
    // Once the request itself has left, a no is not one any more. Only a look counts.
    browser({ delete_ask_person: ticketed, delete_person: no, look: [Response.json({ state: "here" })] });
    expect(await someoneElse(me())()).toBe("here");
  });

  test("after a lost reply no refusal makes it 'not deleted', also on a screen that is drawn anew", async () => {
    const no = [Response.json({ error: "session" }, { status: 403 })];
    for (const [make, ask, send] of [[ownAccount, "delete_ask", "delete_me"], [someoneElse, "delete_ask_person", "delete_person"]] as const) {
      const who = me();
      browser({ [ask]: ticketed, [send]: ["lost"], look: ["lost"] });
      const first = make(who);
      expect(await first()).toBe("unsure");
      const seen = browser({ [ask]: no, [send]: no, look: [Response.json({ state: "here" })] });
      for (const again of [first, make(who)]) expect(await again()).toBe("here");
      // It only looked. Nothing was sent a second time.
      expect(new Set(asked(seen))).toEqual(new Set(["look"]));
      browser({ look: [Response.json({ state: "deleted" })] });
      expect(await make(who)()).toBe("deleted");
    }
  });

  test("an unclear status after the request left is unclear, whatever error code stands in it", async () => {
    for (const [make, ask, send] of [[ownAccount, "delete_ask", "delete_me"], [someoneElse, "delete_ask_person", "delete_person"]] as const)
      for (const status of [500, 502, 503, 504, 408, 429, 400, 401, 403, 404, 409])
        for (const error of ["session", "forbidden", "conflict"]) {
          const answers = { [ask]: ticketed, [send]: [Response.json({ error }, { status })] };
          let seen = browser({ ...answers, look: [Response.json({ state: "deleted" })] });
          expect(await make(me())()).toBe("deleted");
          expect(asked(seen)).toEqual([ask, send, "look"]);
          seen = browser({ ...answers, look: ["lost"] });
          expect(await make(me())()).toBe("unsure");
        }
  });

  test("a row that is there says only that, however long ago the request was, and it can be deleted again", async () => {
    const who = me();
    const there = Response.json({ state: "here" });
    browser({ delete_ask: ticketed, delete_me: ["lost"], look: [there] });
    const ask = ownAccount(who);
    // The deletion may still wait in the database. No clock and no second look can rule that out.
    expect(await ask()).toBe("here");
    expect(ask.open()).toBe(true);
    setSystemTime(Date.now() + 3_600_000);
    try {
      expect(await ask()).toBe("here");
      expect(ask.open()).toBe(true);
    } finally {
      setSystemTime();
    }
    // Again, with a no on the way: still only what a look says.
    browser({ delete_ask: [Response.json({ error: "session" }, { status: 403 })], look: [there] });
    expect(await ask.again()).toBe("here");
    const seen = browser({ delete_ask: ticketed, delete_me: [Response.json({ state: "deleted" })] });
    expect(await ask.again()).toBe("deleted");
    expect(asked(seen)).toEqual(["delete_ask", "delete_me"]);
    expect(ask.open()).toBe(false);
  });

  test("a refused look does not make anybody forget that the request was sent", async () => {
    const no = [Response.json({ error: "session" }, { status: 403 })];
    for (const [make, ask, send] of [[ownAccount, "delete_ask", "delete_me"], [someoneElse, "delete_ask_person", "delete_person"]] as const) {
      const who = me();
      browser({ [ask]: ticketed, [send]: ["lost"], look: ["lost"] });
      expect(await make(who)()).toBe("unsure");
      browser({ look: [Response.json({ error: "forbidden" }, { status: 403 })] });
      expect(await make(who)()).toBe("expired");
      // Closed, drawn anew, and refused before anything could be sent again.
      browser({ [ask]: no });
      expect(make(who).open()).toBe(true);
      expect(await make(who)()).toBe("expired");
      expect(await make(who).again()).toBe("expired");
      expect(make(who).open()).toBe(true);
    }
  });

  test("a new attempt takes the older sentence away before it asks for anything", async () => {
    const asks = [Response.json({ error: "session" }, { status: 403 }), ...ticketed];
    const ask = someoneElse(me());
    const shown: string[] = [];
    const show = ({ text }: { text: string }) => void shown.push(text);
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    browser({ delete_ask_person: asks, delete_person: ["lost"], look: ["lost"] });
    expect(await dialog.attempt(ask, ask, "expired", show)).toBe(false);
    expect(shown).toEqual(["", "We couldn’t reach Tempo. This request was not sent."]);
    shown.length = 0;
    const second = dialog.attempt(ask, () => held.then(ask), "expired", show);
    // The request is on its way, and nothing old stands beside it.
    expect(shown).toEqual([""]);
    release();
    expect(await second).toBe(false);
    expect(shown.at(-1)).toBe("We could not confirm it yet. The account may be gone already.");
  });

  test("after the request left, no sentence says that nothing was deleted or that nothing is running", async () => {
    const no = Response.json({ error: "forbidden" }, { status: 403 });
    const shown: string[] = [];
    const show = ({ text }: { text: string }) => void shown.push(text);
    const ask = ownAccount(me());
    browser({ delete_ask: ticketed, delete_me: [no], look: ["lost"] });
    await dialog.attempt(ask, ask, "We can no longer check from here.", show);
    for (const look of ["lost" as const, Response.json({ state: "here" }), Response.json({}, { status: 500 }), no, "lost" as const]) {
      browser({ delete_ask: [no], look: [look] });
      await dialog.attempt(ask, ask, "We can no longer check from here.", show);
      await dialog.attempt(ask, ask.again, "We can no longer check from here.", show);
    }
    expect(new Set(shown)).toEqual(new Set([
      "",
      "We could not confirm it yet. The account may be gone already.",
      "The account is still here at this moment. It can take a little longer. You can look again, or delete again.",
      "We can no longer check from here.",
    ]));
  });

  test("another account in this browser gets a plain no, and only from a clear answer", async () => {
    const other = Response.json({ error: "stale" }, { status: 409 });
    const words = "You are signed in with another account now. Nothing was deleted by this.";
    const shown: string[] = [];
    const show = ({ text }: { text: string }) => void shown.push(text);
    for (const answers of [{ delete_ask: [other] }, { delete_ask: ticketed, delete_me: [other] }]) {
      browser(answers);
      const ask = ownAccount(me());
      expect(await dialog.attempt(ask, ask, "expired", show)).toBe(false);
      expect(shown.at(-1)).toBe(words);
      // The same when a request had left before.
      browser({ ...answers, look: ["lost"] });
      expect(await dialog.attempt(ask, ask.again, "expired", show)).toBe(false);
      expect(shown.at(-1)).toBe(words);
    }
    for (const status of [500, 504, 408, 429, 403]) {
      browser({ delete_ask: ticketed, delete_me: [Response.json({ error: "stale" }, { status })], look: ["lost"] });
      expect(await ownAccount(me())()).toBe("unsure");
    }
  });

  test("no sentence of a refusal can be read as: the account is there", async () => {
    const shown: string[] = [];
    for (const error of ["forbidden", "conflict", "session", "unavailable"]) {
      browser({ delete_ask_person: [Response.json({ error }, { status: 403 })] });
      const ask = someoneElse(me());
      await dialog.attempt(ask, ask, "expired", ({ text }) => void shown.push(text));
    }
    expect(shown.filter(Boolean)).toHaveLength(4);
    for (const text of shown.filter(Boolean)) expect(text).toEndWith("This request was not sent.");
    const file = readFileSync(join(import.meta.dir, "../../apps/web/components/flow/DeleteAccount.tsx"), "utf8");
    expect(file.match(/Nothing was deleted(?! by this)/g)).toBeNull();
    expect(file).toContain("We can no longer check from here. If you sign in and your things are still there, so is the account.");
    expect(file).toContain("We can no longer check from here. Reload the list of people. The same address can also be a new account, if the person signed up again.");
  });

  test("a ticket that ran out ends the looking, and says so", async () => {
    browser({ delete_ask: ticketed, delete_me: ["lost"], look: ["lost"] });
    const ask = ownAccount(me());
    expect(await ask()).toBe("unsure");
    browser({ look: [Response.json({ error: "forbidden" }, { status: 403 })] });
    expect(await ask()).toBe("expired");
  });

  test("the browser notes only that this account's request left, and another person never sees it", async () => {
    const notes = new Map<string, string>();
    const store = { getItem: (k: string) => notes.get(k) ?? null, setItem: (k: string, v: string) => void notes.set(k, v), removeItem: (k: string) => void notes.delete(k) };
    Object.assign(globalThis, { sessionStorage: store });
    try {
      const who = me();
      browser({ delete_ask: ticketed, delete_me: ["lost"], look: ["lost"] });
      expect(await ownAccount(who)()).toBe("unsure");
      expect([...notes.keys()].sort()).toEqual([`tempo:deleting:${who}`, `tempo:gone-ticket:${who}`, "tempo:own-ticket"]);
      expect(notes.get(`tempo:deleting:${who}`)).toBe("1");
      expect([ownAccount(who).open(), ownAccount(me()).open(), someoneElse(me()).open()]).toEqual([true, false, false]);
      browser({ look: [Response.json({ state: "deleted" })] });
      expect(await ownAccount(who)()).toBe("deleted");
      expect(notes.size).toBe(0);
    } finally {
      Reflect.deleteProperty(globalThis, "sessionStorage");
    }
  });

  test("a tab that lands on the sign-in page clears up only when its own account is gone", async () => {
    const notes = new Map<string, string>();
    const store = {
      get length() { return notes.size; },
      key: (i: number) => [...notes.keys()][i] ?? null,
      getItem: (k: string) => notes.get(k) ?? null,
      setItem: (k: string, v: string) => void notes.set(k, v),
      removeItem: (k: string) => void notes.delete(k),
    };
    Object.assign(globalThis, { sessionStorage: store });
    try {
      const seen = browser({ gone_ticket: ticketed });
      notes.set("tempo:flow:tab:v1", "Unsent words");
      await clearIfGone(() => [store]);
      expect(seen).toEqual([]);
      await keepTicket(me());
      for (const answer of [Response.json({ state: "here" }), "lost" as const, forbidden]) {
        browser({ look: [answer] });
        await clearIfGone(() => [store]);
        expect(notes.get("tempo:flow:tab:v1")).toBe("Unsent words");
      }
      browser({ look: [Response.json({ state: "deleted" })] });
      await clearIfGone(() => [store]);
      expect(notes.size).toBe(0);
      // Without that ticket the one of an own deletion does. One for somebody else never does.
      for (const [make, ask, send, left] of [[ownAccount, "delete_ask", "delete_me", false], [someoneElse, "delete_ask_person", "delete_person", true]] as const) {
        notes.set("tempo:flow:tab:v1", "Unsent words");
        browser({ [ask]: ticketed, [send]: ["lost"], look: ["lost"] });
        expect(await make(me())()).toBe("unsure");
        browser({ look: [Response.json({ state: "deleted" })] });
        await clearIfGone(() => [store]);
        expect(notes.has("tempo:flow:tab:v1")).toBe(left);
      }
    } finally {
      Reflect.deleteProperty(globalThis, "sessionStorage");
    }
  });

  test("a tab that is signed out finds out whether its account is gone", async () => {
    const who = me();
    let seen = browser({ gone_ticket: ticketed, look: [Response.json({ state: "deleted" })] });
    expect(await isGone(who)).toBe(false);
    expect(seen).toEqual([]);
    await keepTicket(who);
    await keepTicket(who);
    expect(await isGone(who)).toBe(true);
    expect(asked(seen)).toEqual(["gone_ticket", "look"]);
    for (const answer of [Response.json({ state: "here" }), forbidden, "lost" as const]) {
      browser({ look: [answer] });
      expect(await isGone(who)).toBe(false);
    }
    seen = site();
    const [status, { ticket }] = await ask({ op: "gone_ticket" });
    expect([status, typeof ticket]).toEqual([200, "string"]);
    expect((await ask({ op: "gone_ticket", id: other }))[0]).toBe(400);
  });
});

test("an admin deletes the one the database allowed, and someone who is gone already is deleted", async () => {
  let seen = site({ sql: { delete_person: () => ({ id: other, gone: false }) } as never });
  expect(await ask({ op: "delete_person", id: other, ticket: goneTicket(other, "other") })).toEqual([200, { state: "deleted" }]);
  expect(deletes(seen).map(({ body }) => body)).toEqual([{ userIds: [other] }]);
  seen = site({ sql: { delete_person: () => ({ id: other, gone: true }) } as never });
  expect(await ask({ op: "delete_person", id: other, ticket: goneTicket(other, "other") })).toEqual([200, { state: "deleted" }]);
  expect(deletes(seen)).toEqual([]);
  seen = site({ sql: { delete_person: () => ({ error: "forbidden" }) } as never });
  expect((await ask({ op: "delete_person", id: other }))[0]).toBe(403);
  for (const op of ["delete_person", "delete_ask_person"])
    for (const input of [{}, { id: "no" }, { id: [other] }]) expect((await ask({ op, ...input }))[0]).toBe(400);
  // The ticket for a look comes from the same check, and deletes nobody.
  expect((await ask({ op: "delete_ask_person", id: other }))[0]).toBe(403);
  expect(deletes(seen)).toEqual([]);
});

test("nothing of a person stays in the browser's storage, only how the device looks", () => {
  const store = (entries: Record<string, string>) => {
    const map = new Map(Object.entries(entries));
    return {
      map,
      get length() { return map.size; },
      key: (i: number) => [...map.keys()][i] ?? null,
      getItem: (key: string) => map.get(key) ?? null,
      removeItem: (key: string) => void map.delete(key),
    };
  };
  const tab = store({ "tempo:flow:tab:v1": "draft", "tempo:tasks:draft": "x", "tempo:brain-dump:session": "y" });
  const browser = store({ "tempo-theme": "dark", "chat-name:1": "Private", "tempo-text-size": "l", later: "new key", [`tempo:flow:sign-out:${id}`]: "1", [`tempo:flow:sign-out:${other}`]: "2" });
  const broken = { get length(): number { throw Error("off"); }, key: () => null, getItem: () => null, removeItem: () => {} };
  forgetPerson(id, () => [broken, tab, browser]);
  expect([...tab.map.keys(), ...browser.map.keys()]).toEqual(["tempo-theme", "tempo-text-size", `tempo:flow:sign-out:${other}`]);

  // What a second person in the same browser has not saved yet stays theirs.
  const kept = (who: string) => [
    `tempo:page:${who}:page:1`, `tempo:planner:${who}:form:task:1`, `tempo:removed-event:${who}:2027-01-02:1`,
    `tempo:coach:live:${who}:name:1`, `tempo:welcome:1:${who}`, `tempo:age-answer:${who}`, `tempo:manual:${who}:1`,
    `tempo-calendar-view:${who}`, `tempo.tracking.logs:v1:${who}`,
  ];
  const all = (...keys: string[]) => store(Object.fromEntries(keys.map((key) => [key, "Words"])));
  const tabOf = (who: unknown) => store({
    "tempo:flow:tab:v1": JSON.stringify({ owner: who, data: "{}" }),
    "tempo:open-draft": JSON.stringify({ owner: who, path: "/notes/1" }),
  });
  // Nobody's id: one that only begins like this one or goes on after it, and the keys of an early version without any.
  const nobodys = [...kept(id + "2"), ...kept(id.slice(0, -1)), "tempo:page:page:1", "tempo:page:", "tempo-new-key", `new:${other}:1`];
  const device = all(...kept(id), ...nobodys, ...kept(other));
  const own = tabOf(id), theirs = tabOf(other), unclear = [tabOf(null), tabOf(7), store({ "tempo:flow:tab:v1": "{", "tempo:open-draft": "null" })];
  const unread = Object.assign(tabOf(other), { getItem: () => { throw Error("off"); } });
  const stuck = all(...kept(id), ...kept(other));
  const remove = stuck.removeItem;
  stuck.removeItem = (key) => { if (key === kept(id)[0]) throw Error("stuck"); remove(key); };
  forgetPerson(id, () => [broken, stuck, unread, own, theirs, ...unclear, device]);
  expect([...device.map.keys()]).toEqual(kept(other));
  expect([...theirs.map.keys()]).toEqual(["tempo:flow:tab:v1", "tempo:open-draft"]);
  expect([...stuck.map.keys()]).toEqual([kept(id)[0], ...kept(other)]);
  for (const one of [own, unread, ...unclear]) expect([...one.map.keys()]).toEqual([]);
});

test("what the older drafts and the calendar keep for somebody else stays, as their own screens wrote it", async () => {
  const store = () => {
    const map = new Map<string, string>();
    return {
      map,
      get length() { return map.size; },
      key: (i: number) => [...map.keys()][i] ?? null,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    };
  };
  const given = (["window", "localStorage"] as const).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const now = Date.now();
  const words = { title: "Quiet task", projectName: "", priority: "medium", energy: "medium", dueToday: false, dueDate: "", repeat: "none", checklistText: "" } as const;
  const dump = { draft: "Quiet dump", plan: null, accepted: [], rejected: [], savedPageId: null };
  const write = async (who: string) => {
    const sessionStorage = store(), localStorage = store();
    Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage, localStorage } });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: localStorage });
    localStorage.setItem(`tempo:flow:sign-out:${who}`, "17");
    adoptTab(who);
    expect(saveTaskDraft(sessionStorage, "inbox", words, now)).toBe(true);
    expect(saveBrainDumpSession(sessionStorage, dump, now)).toBe(true);
    await verifyDraft(async () => {}, async () => ({ updatedAt: 1 }), {}, undefined, who, "event", () => {}, () => "");
    return { sessionStorage, localStorage };
  };
  try {
    for (const who of [other, `${id}2`, id]) {
      const { sessionStorage, localStorage } = await write(who);
      const before = [...sessionStorage.map, ...localStorage.map];
      expect(before.map(([key]) => key).sort()).toEqual([
        "tempo-calendar-sent:" + who, "tempo:brain-dump:session", "tempo:flow:sign-out:" + who, "tempo:tab-person", "tempo:tasks:draft",
      ]);
      // Without a person inside, or with something else there, it goes.
      const loose = store();
      for (const [key, value] of sessionStorage.map) if (value.startsWith("{")) loose.setItem(key, JSON.stringify({ ...JSON.parse(value), of: undefined }));
      const broken = store();
      for (const key of sessionStorage.map.keys()) broken.setItem(key, "{");
      forgetPerson(id, () => [loose, broken, sessionStorage, localStorage]);
      expect([loose.length, broken.length]).toEqual([0, 0]);
      const left = [...sessionStorage.map, ...localStorage.map];
      if (who !== other) {
        // An id that only begins like this one is nobody's. Its sign-out note stays, as it always did.
        expect(left.map(([key]) => key)).toEqual(who === id ? [] : ["tempo:flow:sign-out:" + who]);
        continue;
      }
      expect(left).toEqual(before);
      expect(loadTaskDraft(sessionStorage, "inbox", now)?.title).toBe("Quiet task");
      expect(loadBrainDumpSession(sessionStorage, now)?.draft).toBe("Quiet dump");
    }
  } finally {
    for (const [name, was] of given) {
      if (was) Object.defineProperty(globalThis, name, was);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

describe("a job whose person goes in the middle", () => {
  const lookup = { action: "lookup", text: "Look for useful details in your chats and sources" };
  const tick = (answers: Record<string, () => Input>) => {
    const ops: unknown[] = [];
    const done = jobsTick(1000, async (name, args) => {
      if (name !== "flow_jobs") throw Error("no such person");
      ops.push(args.op);
      if (args.op === "_claim")
        return { work: [{ owner: id, id: other, lease: "l", goal: "g", plan: [lookup], results: [] }] };
      return answers[String(args.op)]?.() ?? {};
    });
    return { ops, done };
  };
  test("ends without a word", async () => {
    const { ops, done } = tick({ _pause: () => ({ error: "missing" }) });
    expect(await done).toBeUndefined();
    expect(ops).toEqual(["_claim", "_pause"]);
  });
  test("and a job whose person is here still says what is wrong", async () => {
    await expect(tick({}).done).rejects.toMatchObject({ code: "unavailable" });
    await expect(tick({ _pause: () => ({ error: "unavailable" }) }).done).rejects.toMatchObject({ code: "unavailable" });
  });
});

test("the button is where the privacy page says it is, and practice has none", () => {
  const draw = (mock: boolean) =>
    renderToStaticMarkup(createElement(Context.Provider, { value: { mock, uid: id } as View }, createElement(dialog.DeleteAccount)));
  expect(draw(true)).toBe("");
  expect(draw(false)).toMatch(/<button[^>]*>Delete my account<\/button>/);
  const file = readFileSync(join(import.meta.dir, "../../apps/web/components/flow/DeleteAccount.tsx"), "utf8");
  expect(file).toContain("Your email address can stay on the list of people who asked to join. Write to us to remove it.");
  const page = readFileSync(join(import.meta.dir, "../../apps/web/app/privacy/page.tsx"), "utf8");
  const notice = "If you had connected Executor, a locked key to end that connection can stay until that is done. A key older than 24 hours is erased when the next cleanup runs.";
  expect(draw(false)).toContain(notice);
  expect(page).toContain(notice);
  expect(page).toContain(`${routes.settings.en} → ${routes.privacy.en} → Delete my account. Tempo asks you once.`);
});
