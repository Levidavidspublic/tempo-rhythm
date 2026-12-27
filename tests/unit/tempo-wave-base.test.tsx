import { LINES } from "../../apps/web/lib/ai/dose-lines";
// Wave 0 base (docs/contracts/tempo-wave.md section 3): the beta doors, the proposal route, the tick and the card.
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { POST as tick } from "../../apps/web/app/api/flow/tick/route";
import { runTick } from "../../apps/web/app/api/flow/tick/run";
import {
  editFields,
  editedPayload,
  ProposalCard,
} from "../../apps/web/components/flow/ProposalCard";
import { betaRoute, betaScreens, routes } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { flowAreas, type Proposal, uuid } from "../../apps/web/lib/insforge/flow/contract";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { callFlow } from "../../apps/web/lib/insforge/flow/operations";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { flowRoute, propose } from "../../apps/web/lib/server/ops/flow/proposals";
import { CRON_HEADER, cronAllowed } from "../../apps/web/lib/surface";
import { betaProxy } from "../../apps/web/proxy";

const ROOT = join(import.meta.dir, "../..");
const origin = "https://beta.example.invalid";
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const user = { id: A, email: "tester@example.invalid", emailVerified: true };
const session = (approval_status: string) => async () => ({
  user,
  gate: { user_id: A, approval_status, is_active: true, deleted_at: null },
});
const request = (path: string, method = "GET", headers: Record<string, string> = {}, body?: string) =>
  new NextRequest(origin + path, { method, headers, body });
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

const OPEN_POSTS = [
  ...["today", "capture", "pages", "coach", "reach", "jobs"].map((a) => `/api/flow/${a}`),
  "/api/chat",
  "/api/sources/upload",
  "/api/sources/link",
];

const before = { ...process.env };
afterEach(() => {
  for (const name of ["TEMPO_CRON_SECRET", "AI_PROVIDER"])
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
});

describe("chat and jobs in the Workspace", () => {
  test.each(["/chat", "/jobs"])("%s opens for an approved session and is 404 for a pending one", async (path) => {
    expect(betaRoute(path)).not.toBeNull();
    expect(passed(await betaProxy(request(path), session("approved")))).toBe(true);
    for (const status of ["pending", "revoked"])
      expect((await betaProxy(request(path), session(status))).status).toBe(404);
    expect((await betaProxy(request(path), async () => null)).status).toBe(307);
  });
  test("their names are English in every slot", () => {
    for (const { en, he } of [routes.chat, routes.jobs]) expect(he).toBe(en);
  });
  test("the older shell's other screens stay closed", async () => {
    // A room and /needs-you opened with wave 3: tempo-wave3-base.test.tsx.
    for (const path of ["/connect", "/voice", "/chat/x", "/jobs/x"])
      expect((await betaProxy(request(path), session("approved"))).status).toBe(404);
  });
  test("/jobs has a page, and both screens can be reached from the menu", () => {
    expect(existsSync(join(ROOT, "apps/web/app/(tempo)/jobs/page.tsx"))).toBe(true);
    expect(betaScreens.has("chat") && betaScreens.has("jobs")).toBe(true);
    const rail = readFileSync(join(ROOT, "apps/web/components/flow/Zen.tsx"), "utf8");
    expect(rail).toContain('"chat", "jobs"');
  });
});

describe("the beta proxy", () => {
  test("passes exactly the listed POSTs, and only for an approved session", async () => {
    for (const path of OPEN_POSTS) {
      expect(passed(await betaProxy(request(path, "POST"), session("approved"))), path).toBe(true);
      for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE"])
        expect((await betaProxy(request(path, method), session("approved"))).status, method + path).toBe(404);
      for (const status of ["pending", "revoked"])
        expect((await betaProxy(request(path, "POST"), session(status))).status).toBe(403);
      expect((await betaProxy(request(path, "POST"), async () => null)).status).toBe(403);
      for (const extra of ["/", "/x", "%2fx"])
        expect(passed(await betaProxy(request(path + extra, "POST"), session("approved"))), path + extra).toBe(false);
      expect(
        (await betaProxy(request(path, "POST", { "next-action": "x" }), session("approved"))).status
      ).toBe(404);
    }
  });
  test("opens nothing else new", async () => {
    for (const path of [
      "/api/flow",
      "/api/flow/proposals",
      "/api/flow/tick",
      "/api/flow/Today",
      "/api/rooms/agent-reply",
      "/api/sources",
      "/api/chat2",
    ])
      expect((await betaProxy(request(path, "POST"), session("approved"))).status, path).toBe(404);
  });
  test("passes the tick only with the right secret, without a session", async () => {
    process.env.TEMPO_CRON_SECRET = "invented-for-this-test";
    const none = async () => null;
    const good = { [CRON_HEADER]: "invented-for-this-test" };
    expect(passed(await betaProxy(request("/api/flow/tick", "POST", good), none))).toBe(true);
    for (const r of [
      request("/api/flow/tick", "POST"),
      request("/api/flow/tick", "POST", { [CRON_HEADER]: "invented-for-this-tesT" }),
      request("/api/flow/tick", "GET", good),
      request("/api/flow/tick/x", "POST", good),
    ])
      expect(passed(await betaProxy(r, none))).toBe(false);
  });
});

describe("POST /api/flow/tick", () => {
  test("refuses without the right header, and when no secret is set", async () => {
    process.env.TEMPO_CRON_SECRET = "invented-for-this-test";
    for (const headers of [{}, { [CRON_HEADER]: "" }, { [CRON_HEADER]: "wrong" }] as Record<string, string>[])
      expect((await tick(request("/api/flow/tick", "POST", headers))).status).toBe(403);
    process.env.TEMPO_CRON_SECRET = " ";
    expect((await tick(request("/api/flow/tick", "POST", { [CRON_HEADER]: " " }))).status).toBe(403);
    delete process.env.TEMPO_CRON_SECRET;
    expect((await tick(request("/api/flow/tick", "POST", { [CRON_HEADER]: "undefined" }))).status).toBe(403);
    expect(cronAllowed(null, undefined)).toBe(false);
  });
  test("answers the same when it runs twice", async () => {
    process.env.TEMPO_CRON_SECRET = "invented-for-this-test";
    const headers = { [CRON_HEADER]: "invented-for-this-test" };
    const answers = [];
    for (let i = 0; i < 2; i++) {
      const r = await tick(request("/api/flow/tick", "POST", headers));
      expect(r.status).toBe(200);
      answers.push(await r.json());
    }
    expect(answers[0]).toEqual({ ok: true, reach: "ok", jobs: "ok", updates: "ok" });
    expect(answers[1]).toEqual(answers[0]);
  });
  test("gives the three areas the same moment, and one failure does not stop the others", async () => {
    const seen: [string, number][] = [];
    const out = await runTick(1234, {
      reach: async (now) => {
        seen.push(["reach", now]);
        throw new Error("private detail");
      },
      jobs: async (now) => {
        seen.push(["jobs", now]);
      },
      updates: async (now) => {
        seen.push(["updates", now]);
      },
    });
    expect(seen.sort()).toEqual([["jobs", 1234], ["reach", 1234], ["updates", 1234]]);
    expect(out).toEqual({ ok: false, reach: "failed", jobs: "ok", updates: "ok" });
  });
  test("a tick alone claims retired grants without changing the three area results", async () => {
    const calls: string[] = [];
    const idle = async () => {};
    for (const offline of [false, true]) {
      const result = await runTick(1234, { reach: idle, jobs: idle, updates: idle }, async (name, args) => {
        calls.push(name + ":" + args.op);
        if (offline) throw Error("offline");
        return { rows: [] };
      });
      expect(result).toEqual({ ok: true, reach: "ok", jobs: "ok", updates: "ok" });
    }
    expect(calls).toEqual(["executor_cleanup:claim", "executor_cleanup:claim"]);
  });
  test("one minute tick drains multiple retirement batches without an Executor request", async () => {
    const calls: string[] = [];
    const idle = async () => {};
    const out = await runTick(1234, { reach: idle, jobs: idle, updates: idle }, async (name, args) => {
      calls.push(name + ":" + args.op);
      return { rows: calls.length < 3 ? [{ id: String(calls.length), user: A, sealed: "invented" }] : [] };
    });
    expect(calls).toEqual(Array(3).fill("executor_cleanup:claim"));
    expect(out).toEqual({ ok: true, reach: "ok", jobs: "ok", updates: "ok" });
  });
  test("offline and stalled cleanup never block the other scheduled work", async () => {
    for (const stalled of [false, true]) {
      const seen: string[] = [];
      const step = (name: string) => async () => { seen.push(name); };
      const tick = runTick(1234, { reach: step("reach"), jobs: step("jobs"), updates: step("updates") }, async () => {
        seen.push("cleanup");
        if (stalled) return new Promise<Input>(() => {});
        throw Error("offline");
      });
      await Promise.resolve();
      expect(seen.sort()).toEqual(["cleanup", "jobs", "reach", "updates"]);
      expect(await tick).toEqual({ ok: true, reach: "ok", jobs: "ok", updates: "ok" });
    }
  }, 4000);
  test("takes a clock from the body only with the fake AI", async () => {
    const { tickClock } = await import("../../apps/web/app/api/flow/tick/run");
    expect(tickClock('{"now":5}', { AI_PROVIDER: "fake" }, 9)).toBe(5);
    expect(tickClock('{"now":5}', { AI_PROVIDER: "deepinfra" }, 9)).toBe(9);
    expect(tickClock("", { AI_PROVIDER: "fake" }, 9)).toBe(9);
    expect(tickClock("not json", { AI_PROVIDER: "fake" }, 9)).toBe(9);
  });
});

const headers = { "content-type": "application/json", "x-tempo-session": "1" };
const post = (body: unknown, extra: Record<string, string> = {}) =>
  request("/api/flow/today", "POST", { ...headers, ...extra }, JSON.stringify(body));

describe("the flow route", () => {
  const calls: { name: string; args: Input }[] = [];
  const db = async (name: string, args: Input): Promise<Input> => {
    calls.push({ name, args });
    return { proposals: [] };
  };
  const area = async () => ({ fine: true });
  test("keeps the same guards as the chat route", async () => {
    const who = async () => A;
    for (const bad of [
      post({ op: "x" }, { "x-tempo-session": "0" }),
      post({ op: "x" }, { "sec-fetch-site": "cross-site" }),
      post({ op: "x" }, { "content-type": "text/plain" }),
    ])
      expect((await flowRoute(bad, area, db, who)).status).toBe(403);
    const out = await flowRoute(post({ op: "x" }), area, db, async () => null);
    expect(out.status).toBe(403);
    expect(await out.json()).toEqual({ error: "session" });
    for (const body of [[], "x", { op: 1 }, {}])
      expect((await flowRoute(post(body), area, db, who)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
  test("takes the owner from the session only", async () => {
    await flowRoute(post({ op: "proposals.list", u: A, user_id: A, userId: A }), area, db, async () => B);
    expect(calls.at(-1)?.name).toBe("flow_proposal");
    expect(calls.at(-1)?.args.u).toBe(B);
    let seen: unknown;
    await flowRoute(post({ op: "open_day", u: A }), async (c) => { seen = c.u; return {}; }, db, async () => B);
    expect(seen).toBe(B);
  });
  test("a browser can decide on proposals but cannot make one", async () => {
    for (const op of ["list", "accept", "reject", "undo"]) {
      await flowRoute(post({ op: `proposals.${op}`, id: A }), area, db, async () => A);
      expect(calls.at(-1)?.args.op).toBe(op);
    }
    const count = calls.length;
    const out = await flowRoute(post({ op: "proposals.propose", items: [] }), area, db, async () => A);
    expect(out.status).toBe(400);
    expect(calls).toHaveLength(count);
  });
  test("a refusal from the database keeps its code, a crash stays plain", async () => {
    const answer = async (result: () => Promise<Input>) => {
      const r = await flowRoute(post({ op: "proposals.accept", id: A }), area, result, async () => A);
      return [r.status, await r.json()];
    };
    expect(await answer(async () => ({ error: "expired" }))).toEqual([409, { error: "expired" }]);
    expect(await answer(async () => ({ error: "missing" }))).toEqual([404, { error: "missing" }]);
    expect(await answer(async () => { throw new Error("private detail"); })).toEqual([503, { error: "unavailable" }]);
  });
  test("propose is one database call, and a refusal throws its code", async () => {
    const items = [{ kind: "task" as const, title: "x", payload: { title: "x" }, confidence: 1, why: null }];
    await propose(db, A, { items, from: { area: "coach", id: null } });
    expect(calls.at(-1)).toEqual({
      name: "flow_proposal",
      args: { u: A, op: "propose", a: { items, from: { area: "coach", id: null } } },
    });
    await expect(
      propose(async () => ({ error: "validation" }), A, { items, from: { area: "coach", id: null } })
    ).rejects.toMatchObject({ code: "validation" });
  });
  test("the browser helper posts to the area and throws the failure code", async () => {
    const sent: [string, RequestInit | undefined][] = [];
    const send = (status: number, body: unknown) =>
      (async (url: string, init?: RequestInit) => {
        sent.push([url, init]);
        return Response.json(body, { status });
      }) as unknown as typeof fetch;
    expect(await callFlow("jobs", "list", { id: "1" }, send(200, { runs: [] }))).toEqual({ runs: [] });
    expect(sent[0][0]).toBe("/api/flow/jobs");
    expect(JSON.parse(String(sent[0][1]?.body))).toEqual({ id: "1", op: "list" });
    await expect(callFlow("jobs", "list", {}, send(409, { error: "stale" }))).rejects.toMatchObject({ code: "stale" });
    await expect(callFlow("jobs", "list", {}, send(500, { error: "secret text" }))).rejects.toMatchObject({ code: "unavailable" });
  });
});

const cal = calendar("Asia/Jerusalem");
const base: Proposal = {
  id: uuid(),
  kind: "task",
  title: "Call the bank",
  payload: { title: "Call the bank", timeEstimate: 10 },
  confidence: 0.9,
  why: "You wrote it down",
  from: { area: "capture", id: null },
  status: "pending",
  createdAt: 1,
  undoUntil: null,
};
function card(proposal: Proposal, zone = cal) {
  const view = { cal: zone, run: () => {}, mock: false } as unknown as View;
  return renderToStaticMarkup(
    createElement(Context.Provider, { value: view }, createElement(ProposalCard, { proposal, area: "coach" }))
  );
}
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);

describe("ProposalCard", () => {
  test("ProposalCard refusal links 101 only in the fixed reason", () => {
    for (const why of LINES.noPlan) {
      const html = card({ ...base, status: "rejected", why });
      expect(html).toContain('href="tel:101"');
      expect(html).toContain("Not saved");
    }
    expect(card({ ...base, why: "Room 101, bus 1201." })).not.toContain("tel:");
  });
  test("a waiting proposal offers Accept, Edit and Reject, and says why", () => {
    const html = card(base);
    expect(buttons(html)).toEqual(["Accept", "Edit", "Reject"]);
    expect(html).toContain("Call the bank");
    expect(html).toContain("You wrote it down");
    expect(html).toContain("Not saved yet");
  });
  test("an accepted one offers Undo until its five minutes are over", () => {
    const accepted = { ...base, status: "accepted" as const };
    expect(buttons(card({ ...accepted, undoUntil: Date.now() + 60000 }))).toEqual(["Undo"]);
    expect(buttons(card({ ...accepted, undoUntil: Date.now() - 1 }))).toEqual([]);
    expect(card({ ...accepted, undoUntil: Date.now() - 1 })).toContain("Saved");
    expect(buttons(card({ ...base, status: "rejected" }))).toEqual([]);
    expect(buttons(card({ ...base, status: "undone" }))).toEqual([]);
  });
  test("a changed page shows the text before and after", () => {
    const html = card({ ...base, kind: "page", payload: { noteId: uuid(), before: "Old words", after: "New words" } });
    expect(html.indexOf("Before")).toBeLessThan(html.indexOf("Old words"));
    expect(html.indexOf("Old words")).toBeLessThan(html.indexOf("New words"));
  });
  test("an edit changes only what the person changed", () => {
    const at = cal.at("2027-01-02", "09:00");
    const block: Proposal = {
      ...base,
      kind: "block",
      payload: { title: "Write", localDate: "2027-01-02", startMinute: 540, durationMinutes: 25, startsAtMs: at, endsAtMs: at + 1500000, kind: "focus" },
    };
    const same = Object.fromEntries(editFields(block, cal).map((f) => [f.name, f.value]));
    expect(editedPayload(block, same, cal)).toEqual(block.payload);
    expect(editedPayload(block, { ...same, time: "10:00", minutes: "50" }, cal)).toEqual({
      ...block.payload, startMinute: 600, durationMinutes: 50, startsAtMs: at + 3600000, endsAtMs: at + 3600000 + 3000000,
    });
    const event: Proposal = { ...base, kind: "event", payload: { title: "Dentist", startsAtMs: at, endsAtMs: at + 3600000 } };
    const values = Object.fromEntries(editFields(event, cal).map((f) => [f.name, f.value]));
    expect(editedPayload(event, values, cal)).toEqual(event.payload);
    expect(editedPayload(event, { ...values, endTime: "" }, cal)).toEqual({ title: "Dentist", startsAtMs: at, endsAtMs: null });
    const day: Proposal = { ...base, kind: "event", payload: { title: "Trip", startDate: "2027-01-02", endDate: "2027-01-04" } };
    expect(editedPayload(day, Object.fromEntries(editFields(day, cal).map((f) => [f.name, f.value])), cal)).toEqual(day.payload);
    const page: Proposal = { ...base, kind: "page", payload: { noteId: A, before: "x", after: "y" } };
    expect(editedPayload(page, { after: "z" }, cal)).toEqual({ noteId: A, before: "x", after: "z" });
    expect(editedPayload(base, { title: "Call", timeEstimate: "", description: "" }, cal)).toEqual({ title: "Call", timeEstimate: null });
  });
  test("shows both offsets across repeated and skipped hours and for a repeated time alone", () => {
    const event = (start: string, end?: string) =>
      card({
        ...base,
        kind: "event",
        payload: { title: "Trip", startsAtMs: Date.parse(start), endsAtMs: end && Date.parse(end) },
      });
    expect(event("2027-10-30T22:45Z", "2027-10-30T23:15Z")).toContain(
      "2027-10-31 1:45 AM +03 – 2027-10-31 1:15 AM +02"
    );
    expect(event("2027-10-30T23:15Z")).toContain("2027-10-31 1:15 AM +02, no end time");
    expect(event("2027-03-25T23:45Z", "2027-03-26T00:15Z")).toContain(
      "2027-03-26 1:45 AM +02 – 2027-03-26 3:15 AM +03"
    );
    expect(event("2027-01-01T12:00Z", "2027-07-01T12:00Z")).toContain(
      "2027-01-01 2:00 PM +02 – 2027-07-01 3:00 PM +03"
    );
  });

  test("shows fractional seconds even within a single second", () => {
    const start = Date.UTC(2027, 0, 1, 10, 0, 5);
    const payload = { title: "Call", startsAtMs: start + 123, endsAtMs: start + 456 };
    expect(card({ ...base, kind: "event", payload }, calendar("UTC"))).toContain(
      "2027-01-01 10:00:05.123 AM – 2027-01-01 10:00:05.456 AM"
    );
  });

  test("moving both dates across the epoch preserves the exact time within each minute", () => {
    const utc = calendar("UTC");
    const payload = { title: "Call", startsAtMs: -55000, endsAtMs: -10000 };
    const event: Proposal = { ...base, kind: "event", payload };
    const fields = Object.fromEntries(editFields(event, utc).map((f) => [f.name, f.value]));
    const day = "1970-01-01";
    expect(editedPayload(event, { ...fields, day, endDay: day }, utc)).toEqual({
      title: "Call",
      startsAtMs: Date.UTC(1970, 0, 1, 23, 59, 5),
      endsAtMs: Date.UTC(1970, 0, 1, 23, 59, 50),
    });
    expect(card(event, utc)).toContain("1969-12-31 11:59:05 PM – 1969-12-31 11:59:50 PM");
  });

  test("shows the title and the times that Accept saves, not the title beside them", () => {
    const starts = cal.at("2027-01-02", "22:00");
    const ends = cal.at("2027-01-04", "09:30");
    const event = (payload: Record<string, unknown>) => card({ ...base, kind: "event", title: "Preview", payload });
    const trip = event({ title: "Trip", startsAtMs: starts, endsAtMs: ends });
    expect(trip).toContain("Trip");
    expect(trip).not.toContain("Preview");
    expect(trip).toContain("2027-01-02 10:00 PM – 2027-01-04 9:30 AM");
    expect(event({ title: "Call", startsAtMs: starts + 5000, endsAtMs: starts + 50000 })).toContain(
      "2027-01-02 10:00:05 PM – 2027-01-02 10:00:50 PM"
    );
    expect(event({ title: "Call", startsAtMs: starts })).toContain("2027-01-02 10:00 PM, no end time");
    // The stored end day is not part of the event. The card names the last day that is.
    expect(event({ title: "Trip", startDate: "2027-01-02", endDate: "2027-01-05" })).toContain("2027-01-02 – 2027-01-04, all day");
    expect(event({ title: "Trip", startDate: "2027-01-02", endDate: "2027-01-03" })).toContain("2027-01-02, all day");
    const memory = card({ ...base, kind: "memory", title: "Likes tea", payload: { content: "Likes coffee", sector: "semantic" } });
    expect(memory).toContain("Likes coffee");
    expect(memory).not.toContain("Likes tea");
  });
  test("shows every other field that Accept saves", () => {
    const html = card({
      ...base,
      payload: {
        title: "Call the bank",
        description: "Ask about the fee",
        priority: "high",
        energy: "low",
        timeEstimate: 10,
        flexibility: "fixed",
        dueAt: cal.at("2027-01-02", "09:00"),
        projectName: "Money",
        parentTaskId: uuid(),
        checklist: [{ id: "1", text: "Find the letter", completed: false }],
      },
    });
    for (const words of ["Ask about the fee", "high priority", "low energy", "10 min", "fixed", "due 2027-01-02 9:00 AM", "Money", "part of another task", "Find the letter"])
      expect(html, words).toContain(words);
    const block = card({ ...base, kind: "block", payload: { title: "Rest", localDate: "2027-01-02", startMinute: 540, durationMinutes: 25, kind: "break", taskId: uuid() } });
    for (const words of ["2027-01-02 9:00 AM", "25 min", "break", "linked to a task"]) expect(block, words).toContain(words);
    expect(card({ ...base, kind: "page", payload: { title: "Day", body: "", pageType: "daily", date: "2027-01-02" } })).toContain("daily page, 2027-01-02");
  });
  test("a title-only edit keeps every instant, to the millisecond", () => {
    const edit = (proposal: Proposal, change: Record<string, string>) =>
      editedPayload(proposal, { ...Object.fromEntries(editFields(proposal, cal).map((f) => [f.name, f.value])), ...change }, cal);
    const at = cal.at("2027-01-02", "10:00");
    const event: Proposal = { ...base, kind: "event", payload: { title: "Meeting", startsAtMs: at + 5123, endsAtMs: at + 50456 } };
    expect(edit(event, { title: "Stand-up" })).toEqual({ title: "Stand-up", startsAtMs: at + 5123, endsAtMs: at + 50456 });
    // Only the changed end moves. The same clock time on another day keeps its seconds.
    expect(edit(event, { endTime: "11:00" })).toEqual({ title: "Meeting", startsAtMs: at + 5123, endsAtMs: at + 3600000 });
    expect(edit(event, { day: "2027-01-01" })).toEqual({ title: "Meeting", startsAtMs: at - 86400000 + 5123, endsAtMs: at + 50456 });
    // 01:30 happens twice when the clocks go back. The first one stays the first one.
    const first = cal.at("2027-10-31", "01:30") - 3600000;
    expect(cal.time(first)).toBe("01:30");
    const night: Proposal = { ...base, kind: "block", payload: { title: "Rest", localDate: "2027-10-31", startMinute: 90, durationMinutes: 30, startsAtMs: first, endsAtMs: first + 1800000 } };
    expect(edit(night, { title: "Sleep" })).toEqual({ ...night.payload, title: "Sleep" });
    expect(edit(night, { minutes: "25" })).toEqual({ ...night.payload, durationMinutes: 25, endsAtMs: first + 1500000 });
    // A form field changes line ends by itself. That is not an edit.
    const page: Proposal = { ...base, kind: "page", payload: { title: "Plan", body: "One\r\nTwo" } };
    expect(edit(page, { title: "Plan B", body: "One\nTwo" })).toEqual({ title: "Plan B", body: "One\r\nTwo" });
  });
  test("uses tokens and the shared parts only", () => {
    const source = readFileSync(join(ROOT, "apps/web/components/flow/ProposalCard.tsx"), "utf8");
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|<button|<input|<textarea/);
  });
});

// The six of waves 0 and 1. The wave 3 areas have the same checks in tempo-wave3-base.test.tsx.
const areas0 = ["today", "capture", "pages", "coach", "reach", "jobs"] as const;
describe("one set of files per area", () => {
  test("the six are still areas", () => {
    for (const area of areas0) expect(flowAreas).toContain(area);
  });
  test.each([...areas0])("%s has a handler, a route, canned replies, a stylesheet, a test, a walk file and a function", (area) => {
    const areas = readFileSync(join(ROOT, "insforge/migrations/20261223100100_lead-areas.sql"), "utf8");
    for (const path of [
      `apps/web/lib/server/ops/flow/${area}.ts`,
      `apps/web/app/api/flow/${area}/route.ts`,
      `apps/web/lib/ai/fakes/${area}.ts`,
      `apps/web/components/flow/areas/${area}.css`,
      `tests/unit/wave-${area}.test.tsx`,
      `scripts/walk/${area}.ts`,
    ])
      expect(existsSync(join(ROOT, path)), path).toBe(true);
    expect(areas).toContain(`create function public.flow_${area}(u uuid, op text, a jsonb) returns jsonb`);
    expect(readFileSync(join(ROOT, "apps/web/components/flow/flow.css"), "utf8")).toContain(`areas/${area}.css`);
  });
  test.each([...areas0])("%s loads its canned replies with its handler", (area) => {
    expect(readFileSync(join(ROOT, `apps/web/lib/server/ops/flow/${area}.ts`), "utf8")).toContain(
      `import "../../../ai/fakes/${area}";`
    );
  });
});

// The walk starts servers as soon as it is imported, so this reads the one function out of the file.
describe("the walk names what failed", () => {
  const source = readFileSync(join(ROOT, "scripts/tempo-walk.ts"), "utf8");
  const text = /^function failure\([\s\S]*?^}/m.exec(source)?.[0] ?? "";
  const failure = new Function(
    `${new Bun.Transpiler({ loader: "ts" }).transformSync(text)}; return failure;`
  )() as (error: unknown) => string;
  const thrown = (message: string, ...lines: string[]) =>
    Object.assign(new Error(message), {
      stack: `${message}\n${lines.map((line) => `    at step (/tree/scripts/${line}:9)`).join("\n")}`,
    });
  test("a timeout keeps the call, the element and the line", () => {
    expect(
      failure(
        thrown(
          "waitFor: Timeout 30000ms exceeded.\nCall log:\n\x1b[2m  - waiting for getByRole('button', { name: 'Undo' }) to be visible\x1b[22m\n",
          "tempo-walk.ts:700",
          "walk/today.ts:12"
        )
      )
    ).toBe(
      "timed out in waitFor on getByRole('button', { name: 'Undo' }) to be visible at tempo-walk.ts:700 < walk/today.ts:12"
    );
    expect(
      failure(thrown("expect(locator).toHaveCount(expected) failed\n\nLocator:  getByText('Tea')\nExpected: 0\nReceived: 1\nTimeout:  5000ms", "tempo-walk.ts:931"))
    ).toBe("timed out in toHaveCount on getByText('Tea') at tempo-walk.ts:931");
  });
  test("an assertion keeps its line and never its values", () => {
    const out = failure(thrown("Expected values to be strictly equal:\n\n'123456' !== 'private words'", "tempo-walk.ts:897"));
    expect(out).toBe("UI assertion failed at tempo-walk.ts:897");
    expect(failure(thrown("HTTP 404", "tempo-walk.ts:1"))).toBe("HTTP 404");
    expect(failure("private words")).toBe("UI assertion failed");
  });
});
