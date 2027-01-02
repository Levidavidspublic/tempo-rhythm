// Contract P12: Agent Hub tables. These tests check the wrapper in apps/web/lib/server/ops/rooms-db.ts
// and that it matches insforge/migrations/20261221080000_tempo-rooms.sql. The fake `room` below follows
// that SQL (owner scoping, handle rule, brief version check); the real SQL is proved separately on local
// PGlite (see docs/status/tempo-prototype-20261221.md, P12).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import {
  addRoomAgent,
  checkRoomInput,
  isRoomHandle,
  putBrief,
  RESERVED_HANDLES,
  ROOM_HANDLE,
  ROOM_OPS,
  type RoomOp,
  roomCall,
} from "../../apps/web/lib/server/ops/rooms-db";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const ROOT = join(import.meta.dir, "../..");
const SQL = readFileSync(join(ROOT, "insforge/migrations/20261221080000_tempo-rooms.sql"), "utf8");
const UNDO_PATH = join(ROOT, "insforge/undo/tempo_rooms.sql");
const TABLES = [
  "rooms",
  "room_agents",
  "room_messages",
  "room_rules",
  "room_briefs",
  "room_approvals",
];

type Row = Record<string, unknown>;
function fakeDb() {
  const calls: Input[] = [];
  const rooms: Row[] = [];
  const briefs = new Map<string, Row>();
  const approvals: Row[] = [];
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const call = async (name: string, args: Input): Promise<Input> => {
    calls.push(args);
    expect(name).toBe("room");
    const u = args.u as string;
    const op = args.op as RoomOp;
    const a = args.a as Row;
    const mine = (r: string) => rooms.find((x) => x.id === r && x.user_id === u);
    if (op === "create") {
      const room = { id: id(), user_id: u, title: a.title };
      rooms.push(room);
      briefs.set(room.id, { room_id: room.id, user_id: u, version: 1, decisions: [] });
      return { room: { id: room.id, title: a.title } };
    }
    if (op === "list") return { rooms: rooms.filter((x) => x.user_id === u) };
    if (op === "approvals") return { approvals: approvals.filter((x) => x.user_id === u) };
    const room = mine((a.room ?? a.id) as string);
    if (!room)
      return { ok: false, room: null, brief: null, approval: null, agent: null, message: null };
    if (op === "get") return { room, messages: [] };
    if (op === "brief_get") return { brief: briefs.get(room.id as string) };
    if (op === "approval_add") {
      const ap = { id: id(), user_id: u, room_id: room.id, reason: a.reason, status: "pending" };
      approvals.push(ap);
      return { approval: ap };
    }
    if (op === "brief_put") {
      const b = briefs.get(room.id as string) as Row;
      if (b.version !== a.version) return { ok: false, conflict: true, brief: { ...b } };
      const next = {
        ...b,
        decisions: a.decisions ?? b.decisions,
        version: (b.version as number) + 1,
      };
      briefs.set(room.id as string, next);
      return { ok: true, brief: next };
    }
    if (op === "add_agent") {
      if (room.handles && (room.handles as string[]).includes(a.handle as string))
        return { agent: null, error: "handle_taken" };
      room.handles = [...((room.handles as string[]) ?? []), a.handle as string];
      return { agent: { handle: a.handle, status: "idle" } };
    }
    return { ok: true };
  };
  return { call, calls };
}

describe("P12 handle format", () => {
  test("good handles pass", () => {
    for (const h of ["coach", "ab", "code-bot2", "conductor", `a${"b".repeat(30)}`])
      expect(isRoomHandle(h)).toBe(true);
  });
  test("bad handles are refused", () => {
    for (const h of [
      "Coach",
      "c",
      "1coach",
      "co ach",
      "@coach",
      "co_ach",
      "-coach",
      "",
      "a".repeat(32),
      "all",
      "you",
      7,
      null,
    ])
      expect(isRoomHandle(h)).toBe(false);
  });
  test("a bad handle never reaches the database", async () => {
    const db = fakeDb();
    for (const handle of ["Coach", "@coach", "all", "a".repeat(32)]) {
      await expect(
        addRoomAgent(A, { room: A, handle, display_name: "Coach", kind: "builtin" }, db.call)
      ).rejects.toThrow("bad_handle");
    }
    expect(db.calls.length).toBe(0);
  });
  test("the same handle twice in one room says taken", async () => {
    const db = fakeDb();
    const room = (await roomCall(A, "create", { title: "Launch" }, db.call)).room as Row;
    const first = await addRoomAgent(
      A,
      { room: room.id as string, handle: "coach", display_name: "Coach", kind: "builtin" },
      db.call
    );
    const again = await addRoomAgent(
      A,
      { room: room.id as string, handle: "coach", display_name: "Coach 2", kind: "builtin" },
      db.call
    );
    expect(first.taken).toBe(false);
    expect(again).toEqual({ agent: null, taken: true });
  });
  test("the SQL enforces the same pattern and reserved words", () => {
    expect(SQL).toContain(`handle ~ '${ROOM_HANDLE.source}'`);
    for (const word of RESERVED_HANDLES) expect(SQL).toContain(`'${word}'`);
  });
});

describe("P12 user B cannot read user A's room", () => {
  test("B gets nothing back for A's room, messages, brief and approvals", async () => {
    const db = fakeDb();
    const room = (await roomCall(A, "create", { title: "Launch" }, db.call)).room as Row;
    await roomCall(A, "approval_add", { room: room.id, reason: "instruct" }, db.call);
    expect((await roomCall(B, "list", {}, db.call)).rooms).toEqual([]);
    expect((await roomCall(B, "get", { id: room.id }, db.call)).room).toBeNull();
    expect((await roomCall(B, "brief_get", { room: room.id }, db.call)).brief).toBeNull();
    expect((await roomCall(B, "approvals", {}, db.call)).approvals).toEqual([]);
    expect((await roomCall(A, "approvals", {}, db.call)).approvals as Row[]).toHaveLength(1);
  });
  test("an input that names a user is refused before the database", async () => {
    const db = fakeDb();
    for (const key of ["u", "user_id", "userId", "owner"]) {
      await expect(roomCall(B, "list", { [key]: A }, db.call)).rejects.toThrow("owner_in_input");
    }
    expect(db.calls.length).toBe(0);
  });
  test("the owner always comes from the session argument", async () => {
    const db = fakeDb();
    await roomCall(B, "list", {}, db.call);
    expect(db.calls[0]).toEqual({ u: B, op: "list", a: {} });
    await expect(roomCall("not-a-user", "list", {}, db.call)).rejects.toThrow("bad_user");
  });
  test("all six tables have row security on and no browser grants; room() is service role only", () => {
    for (const t of TABLES) {
      expect(SQL).toContain(`alter table public.${t} enable row level security;`);
      expect(SQL).toContain(`revoke all on table public.${t} from public, anon, authenticated;`);
    }
    expect(SQL).toContain(
      "revoke execute on function public.room(uuid,text,jsonb) from public,anon,authenticated;"
    );
    expect(SQL).toContain("public.connect_allowed(u)");
  });
});

describe("P12 brief version check", () => {
  test("a write with an old version is refused and returns the current brief", async () => {
    const db = fakeDb();
    const room = (await roomCall(A, "create", { title: "Launch" }, db.call)).room as Row;
    const first = await putBrief(
      A,
      room.id as string,
      1,
      { decisions: [{ text: "Beta on Friday" }] },
      db.call
    );
    expect(first.ok).toBe(true);
    const stale = await putBrief(A, room.id as string, 1, { decisions: [] }, db.call);
    expect(stale.ok).toBe(false);
    expect(stale.ok === false && stale.conflict).toBe(true);
    expect(stale.brief?.version).toBe(2);
    expect(stale.brief?.decisions).toHaveLength(1);
  });
  test("a missing or broken version never reaches the database", async () => {
    const db = fakeDb();
    for (const version of [0, 1.5, -1, Number.NaN]) {
      await expect(putBrief(A, A, version, {}, db.call)).rejects.toThrow("bad_version");
    }
    expect(db.calls.length).toBe(0);
  });
  test("B writing A's brief gets no brief back", async () => {
    const db = fakeDb();
    const room = (await roomCall(A, "create", { title: "Launch" }, db.call)).room as Row;
    expect(await putBrief(B, room.id as string, 1, { decisions: [] }, db.call)).toEqual({
      ok: false,
      conflict: false,
      brief: null,
    });
  });
  test("the SQL checks the version in the update", () => {
    expect(SQL).toContain("version=(a->>'version')::int");
    expect(SQL).toContain("'conflict',true");
  });
});

describe("P12 input checks", () => {
  test("unknown ops are refused here and in the SQL", async () => {
    const db = fakeDb();
    await expect(roomCall(A, "delete" as RoomOp, { id: A }, db.call)).rejects.toThrow("bad_op");
    expect(db.calls.length).toBe(0);
    for (const op of ROOM_OPS) expect(SQL).toContain(`'${op}'`);
  });
  test("bad verbs, kinds, statuses and reasons are refused", () => {
    expect(
      checkRoomInput("post", { room: A, sender_kind: "human", verb: "shout", body: "x" })
    ).toBe("bad_verb");
    expect(checkRoomInput("post", { room: A, sender_kind: "agent", body: "x" })).toBe("bad_sender");
    expect(
      checkRoomInput("post", { room: A, sender_kind: "human", body: "x", mentions: ["Coach"] })
    ).toBe("bad_mentions");
    expect(
      checkRoomInput("add_agent", { room: A, handle: "x1", display_name: "X", kind: "robot" })
    ).toBe("bad_kind");
    expect(checkRoomInput("set_status", { room: A, handle: "coach", status: "asleep" })).toBe(
      "bad_status"
    );
    expect(checkRoomInput("approval_add", { room: A, reason: "because" })).toBe("bad_reason");
    expect(
      checkRoomInput("rule_add", { room: A, from_handle: "*", to_handle: "*", verbs: ["nuke"] })
    ).toBe("bad_verbs");
    expect(checkRoomInput("decide", { id: A, decision: "maybe" })).toBe("bad_decision");
    expect(checkRoomInput("create", { title: "  " })).toBe("bad_title");
    expect(checkRoomInput("create", { title: "Launch", max_hops: 50 })).toBe("bad_max_hops");
  });
  test("good inputs pass", () => {
    expect(
      checkRoomInput("post", {
        room: A,
        sender_kind: "agent",
        sender_handle: "coach",
        verb: "report",
        body: "Done.",
        hop: 1,
        mentions: ["conductor"],
      })
    ).toBeNull();
    expect(
      checkRoomInput("rule_add", {
        room: A,
        from_handle: "*",
        to_handle: "coach",
        verbs: ["instruct"],
        needs_approval: true,
      })
    ).toBeNull();
    expect(
      checkRoomInput("brief_put", { room: A, version: 3, decisions: [{ text: "x" }] })
    ).toBeNull();
  });
});

describe("P12 undo", () => {
  test("the undo keeps every row: it renames, never drops a table", () => {
    expect(existsSync(UNDO_PATH)).toBe(true);
    const undo = readFileSync(UNDO_PATH, "utf8");
    expect(undo).not.toMatch(/drop\s+table/i);
    expect(undo).toContain("drop function if exists public.room(uuid,text,jsonb);");
    for (const t of TABLES)
      expect(undo).toContain(`alter table if exists public.${t} rename to _to_delete_${t};`);
  });
  test("the migration is additive: no drop, no rename, no type change", () => {
    expect(SQL).not.toMatch(/\bdrop\s+(table|column)\b/i);
    expect(SQL).not.toMatch(/\brename\b/i);
    expect(SQL).not.toMatch(/alter\s+column/i);
  });
});
