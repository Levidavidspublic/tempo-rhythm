import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { POST as start } from "../../apps/web/app/api/flow/start/route";
import { POST as play } from "../../apps/web/app/api/flow/play/route";
import * as session from "../../apps/web/lib/access/session";
import * as connect from "../../apps/web/lib/server/ops/connect";
import { exchange } from "../../apps/web/lib/parts/start/ports";
import { pending, type Sheet } from "../../apps/web/lib/parts/start/model";
import { request } from "../../apps/web/lib/parts/play/client";
import { empty, type Snapshot } from "../../apps/web/lib/parts/play/book";

const day = "2027-01-04";
const uid = "practice";
const identity = {
  user: { id: uid, email: "practice@example.invalid", emailVerified: true },
  gate: { user_id: uid, approval_status: "approved", is_active: true, deleted_at: null },
};
const sheet: Sheet = {
  length: "5 minutes",
  answers: { look: "Normal", tone: "Gentle", task: "  water 🌱\n" },
  draft: { key: "mode", text: " Simple " },
};
const stamp = { kind: "step" as const, id: "step:example", day, word: "  🌱 " };
const enabled = { ...empty, settings: { ...empty.settings, on: true } };
const switches = ["NEXT_PUBLIC_TEMPO_PART_START", "NEXT_PUBLIC_TEMPO_PART_PLAY"];
const headers = { "content-type": "application/json", "x-tempo-session": "1" };
function post(handler: typeof start, body: unknown, extra = {}) {
  return handler(
    new Request("https://example.invalid", {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    }) as Parameters<typeof start>[0]
  );
}

let restore: () => void;
afterEach(() => restore());

beforeEach(() => {
  const prior = switches.map((key) => process.env[key]);
  for (const key of switches) process.env[key] = "1";
  const who = spyOn(session, "readBetaIdentity").mockResolvedValue(identity);
  // Practice RPC models the two SQL compare-and-set results, including a stale refusal.
  let progress = { revision: 0, sheet: null as Sheet | null };
  let book: Snapshot = { version: 0, data: empty };
  const db = spyOn(connect, "rpc").mockImplementation(async (name, { u, op, a }) => {
    expect(u).toBe(uid);
    if (name === "flow_start") {
      if (op === "read") return progress;
      const save = a as { revision: number; sheet: Sheet };
      if (progress.revision !== save.revision) return { error: "stale" };
      progress = { revision: progress.revision + 1, sheet: save.sheet };
      return progress;
    }
    expect(name).toBe("flow_play");
    if (op === "read") return book;
    const save = a as Snapshot;
    if (book.version !== save.version) return { error: "stale" };
    book = { version: book.version + 1, data: op === "reset" ? empty : save.data };
    return book;
  });
  const transport = spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const handler = url === "/api/flow/start" ? start : url === "/api/flow/play" ? play : null;
    if (!handler) throw Error("unexpected path");
    return handler(
      new Request("https://example.invalid" + url, init) as Parameters<typeof start>[0]
    );
  });
  restore = () => {
    transport.mockRestore();
    db.mockRestore();
    who.mockRestore();
    switches.forEach((key, i) => {
      if (prior[i] === undefined) delete process.env[key];
      else process.env[key] = prior[i];
    });
  };
});

test("each absent switch closes only its own route before session work", async () => {
  for (const [i, handler] of [start, play].entries()) {
    delete process.env[switches[i]];
    const response = await post(handler, {});
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
    process.env[switches[i]] = "1";
  }
  expect(session.readBetaIdentity).not.toHaveBeenCalled();
  expect(connect.rpc).not.toHaveBeenCalled();
});

test("only approved people with the matching client account can read or write", async () => {
  for (const handler of [start, play]) {
    const read =
      handler === start ? { op: "read", account: uid } : { op: "read", expectedUser: uid };
    const save =
      handler === start
        ? { op: "save", account: uid, sheet, day, revision: 0 }
        : { op: "save", expectedUser: uid, version: 0, data: enabled };
    for (const body of [read, save]) {
      for (const change of [
        null,
        { approval_status: "pending" },
        { approval_status: "revoked" },
        { legacy_convex_id: "agent:practice" },
      ]) {
        spyOn(session, "readBetaIdentity").mockResolvedValueOnce(
          change && {
            ...identity,
            gate: { ...identity.gate, ...change },
          }
        );
        expect((await post(handler, body)).status).toBe(403);
      }
      expect((await post(handler, body, { authorization: "Bearer practice" })).status).toBe(403);
      expect((await post(handler, body, { "x-tempo-session": "" })).status).toBe(403);
      expect(
        (await post(handler, { ...body, account: "other", expectedUser: "other" })).status
      ).toBe(403);
    }
  }
  expect(connect.rpc).not.toHaveBeenCalled();
});

test("Start resumes at four with the draft and returns the winning sheet on conflict", async () => {
  const save = { revision: 0, sheet, day };
  const first = await exchange(uid, save);
  expect(first).toEqual({ revision: 1, sheet });
  await expect(exchange(uid, save)).rejects.toMatchObject({ code: "stale" });
  const stale = await post(start, {
    op: "save",
    account: uid,
    ...save,
    sheet: { ...sheet, answers: {} },
  });
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: "stale", ...first });
  const next = await exchange(uid, undefined, day);
  expect(next).toEqual(first);
  if (!next.sheet) throw Error("missing sheet");
  expect(pending(next.sheet)[0][1]).toBe("mode");
});

test("Play counts concurrent taps once, returns the latest book and respects reset", async () => {
  await request({ op: "save", version: 0, data: enabled }, uid);
  const data = { ...enabled, stamps: [stamp] };
  const save = { op: "save", expectedUser: uid, version: 1, data };
  const results = await Promise.all([post(play, save), post(play, save)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const current = { version: 2, data };
  const conflict = results.find((r) => r.status === 409);
  expect(await conflict?.json()).toEqual({ error: "stale", ...current });
  expect(await request({ op: "read" }, uid)).toEqual(current);
  expect(await request({ op: "reset", version: 2 }, uid)).toEqual({ version: 3, data: empty });
  expect((await post(play, save)).status).toBe(409);
  expect(await request({ op: "read" }, uid)).toEqual({ version: 3, data: empty });
});

test("off books never record new activity, including during a toggle", async () => {
  const save = (version: number, on: boolean) =>
    request(
      {
        op: "save",
        version,
        data: { ...(on ? enabled : empty), stamps: [stamp] },
      },
      uid
    );
  expect(await save(0, false)).toEqual({ version: 0, data: empty });
  expect(connect.rpc).toHaveBeenCalledTimes(1);
  expect(await save(0, true)).toEqual({ version: 1, data: enabled });
  expect(await save(1, false)).toEqual({ version: 2, data: empty });
  expect(await save(2, false)).toEqual({ version: 2, data: empty });
  expect(await request({ op: "read" }, uid)).toEqual({ version: 2, data: empty });
});

test("disabled endpoints load no part modules in a fresh process", () => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `
    for (const area of ["start", "play"]) {
      const { POST } = await import("./apps/web/app/api/flow/" + area + "/route");
      await POST(new Request("https://example.invalid", { method: "POST" }));
    }
    console.log(JSON.stringify(Object.keys(require.cache).filter(path =>
      path.includes("/parts/start") || path.includes("/parts/play"))));
  `,
    ],
    { cwd: import.meta.dir + "/../..", env: { [switches[0]]: "0", [switches[1]]: "0" } }
  );
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout.toString())).toEqual([]);
});

test("invalid sheets and duplicate stamp IDs stop before storage", async () => {
  expect(
    (
      await post(start, {
        op: "save",
        account: uid,
        day,
        revision: 0,
        sheet: { ...sheet, answers: { tone: "invalid" } },
      })
    ).status
  ).toBe(400);
  expect(
    (
      await post(play, {
        op: "save",
        expectedUser: uid,
        version: 0,
        data: { ...enabled, stamps: [stamp, stamp] },
      })
    ).status
  ).toBe(400);
  expect(connect.rpc).not.toHaveBeenCalled();
});

test("turning off retains old words without recording the new activity", async () => {
  await request({ op: "save", version: 0, data: enabled }, uid);
  await request({ op: "save", version: 1, data: { ...enabled, stamps: [stamp] } }, uid);
  await request({ op: "save", version: 2, data: { ...empty, lastVisit: day, stamps: [] } }, uid);
  expect(await request({ op: "read" }, uid)).toEqual({
    version: 3,
    data: { ...empty, stamps: [stamp] },
  });
});
