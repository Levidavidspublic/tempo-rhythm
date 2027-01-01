import { serve } from "bun";
import { describe, expect, test } from "bun:test";
import {
  createTempoBackend,
  parseAccountGate,
  reconciliationIds,
  type TempoClient,
  type Failure,
  type Resource,
} from "./tempo-backend";
import { readable } from "./tempo-schemas";

type Fields = Record<string, unknown>;
type Reply = { data: unknown; error: unknown; status?: number };
const ok = (data: unknown): Reply => ({ data, error: null });
const denied = (code: string, status = 400): Reply => ({
  data: null,
  error: { code, message: "private data" },
  status,
});
function uuid(n: number) {
  return `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}
const uid = uuid(1),
  other = uuid(2),
  key = uuid(3);
const user = { id: uid, email: "user@example.org", emailVerified: true as const };
const gate = {
  user_id: uid,
  email: user.email,
  approval_status: "approved",
  is_active: true,
  deleted_at: null,
  role: "user",
  user_type: "paid",
};
const profile = { user_id: uid, name: "A", full_name: null, onboarded_at: 1 };
const task = { title: "Hello שלום", priority: "medium", status: "todo" } as const;
const row = { id: key, user_id: uid, created_at: 1, updated_at: 2, deleted_at: null, ...task };
type Query = {
  table: string;
  method: "select" | "insert" | "update";
  columns: string;
  filters: Fields;
  values: Fields;
  limit?: number;
  cursor?: string;
  order?: unknown;
};
function fixture() {
  const calls: Query[] = [];
  const rpcs: { name: string; args: Fields }[] = [];
  const state = {
    identity: ok({ user }),
    currentCalls: 0,
    gates: [gate] as Fields[],
    profiles: [profile] as Fields[],
    read: (_query: Query): Reply => ok([]),
    write: (_query: Query): Reply => ok([{ user_id: uid, id: key }]),
    rpc: (_name: string, _args: Fields): Reply => ok(null),
    email: "",
    signoutError: null as unknown,
    cleared: false,
  };
  function from(table: string) {
    const query: Query = { table, method: "select", columns: "", filters: {}, values: {} };
    const result = Promise.resolve().then(() => {
      calls.push(query);
      if (query.method !== "select") return state.write(query);
      if (table === "account_gate") return ok(state.gates);
      if (table === "profiles") return ok(state.profiles);
      return state.read(query);
    });
    const builder = Object.assign(result, {
      select(cols: string) {
        query.columns = cols;
        return builder;
      },
      insert(values: Fields) {
        query.method = "insert";
        query.values = values;
        return builder;
      },
      update(values: Fields) {
        query.method = "update";
        query.values = values;
        return builder;
      },
      eq(k: string, v: unknown) {
        query.filters[k] = v;
        return builder;
      },
      is(k: string, v: null) {
        query.filters[k] = v;
        return builder;
      },
      gt(_k: string, v: string) {
        query.cursor = v;
        return builder;
      },
      order(k: string, options: unknown) {
        query.order = [k, options];
        return builder;
      },
      limit(n: number) {
        query.limit = n;
        return builder;
      },
    });
    return builder;
  }
  const client: TempoClient = {
    auth: {
      async getCurrentUser() {
        state.currentCalls++;
        return state.identity;
      },
      async signInWithOtp({ email }) {
        state.email = email;
        return ok({ success: true, message: "accepted" });
      },
      async verifyOtp() {
        return ok({ user });
      },
      async signOut() {
        return { error: state.signoutError };
      },
      async signInWithOAuth() {
        return ok({ url: "https://example.org/auth", codeVerifier: "attempt" });
      },
      async exchangeOAuthCode() {
        return ok({ user });
      },
      async signInWithIdToken() {
        return ok({ user });
      },
    },
    clearSession() {
      state.cleared = true;
    },
    database: {
      from,
      async rpc(name, args) {
        rpcs.push({ name, args });
        return state.rpc(name, args);
      },
    },
  };
  return { client, api: createTempoBackend(client), state, calls, rpcs };
}
async function failure(promise: Promise<unknown>, code: Failure["code"]) {
  try {
    await promise;
  } catch (error) {
    expect(error).toMatchObject({
      code,
      retryable: code === "rate-limit" || code === "unavailable",
    });
    expect(JSON.stringify(error)).not.toContain("private data");
    return error as Failure;
  }
  throw new Error(`Expected ${code}`);
}

describe("identity and approval", () => {
  test("email normalization and six digits, without SDK response data", async () => {
    const { api, state, client } = fixture();
    await failure(api.requestCode("bad"), "invalid-email");
    await failure(api.verifyCode(user.email, "12345 "), "invalid-code");
    expect(await api.requestCode("  USER@example.org ")).toBeUndefined();
    expect(state.email).toBe(user.email);
    expect(await api.verifyCode(user.email, "012345")).toEqual(user);
    client.auth.signInWithOtp = async () => denied("throttled", 429);
    await failure(api.requestCode(user.email), "rate-limit");
    client.auth.verifyOtp = async () => denied("wrong");
    await failure(api.verifyCode(user.email, "000000"), "invalid-code");
  });
  test("expired, unverified, offline and restored sessions stay distinct", async () => {
    const { api, state } = fixture();
    state.identity = denied("expired", 401);
    expect(await api.restore()).toEqual({ status: "signedOut" });
    state.identity = ok({ user: { ...user, emailVerified: false } });
    await failure(api.current(), "session");
    state.identity = denied("network", 503);
    await failure(api.restore(), "unavailable");
    state.identity = ok({ user });
    const session = await api.restore();
    expect(session.status).toBe("approved");
    if (session.status === "approved") expect(await session.client.list(uid, "tasks")).toEqual([]);
  });
  test("missing, inactive, deleted, ambiguous, pending and revoked gates hide profile and payment", async () => {
    for (const gates of [
      [],
      [gate, gate],
      [{ ...gate, is_active: false }],
      [{ ...gate, deleted_at: 1 }],
      [{ ...gate, user_id: other }],
      [{ ...gate, approval_status: "pending" }],
      [{ ...gate, approval_status: "revoked" }],
    ]) {
      const { api, state, calls, rpcs } = fixture();
      state.gates = gates;
      expect(await api.restore()).toMatchObject({
        status: "restricted",
        account: { profile: null, premium: false },
      });
      await failure(api.list(uid, "tasks"), "approval");
      expect(calls.every((c) => c.table === "account_gate")).toBe(true);
      expect(rpcs).toHaveLength(0);
    }
  });
  test("onboarding permits only preferences and own profile", async () => {
    const { api, state } = fixture();
    state.profiles = [{ ...profile, onboarded_at: null }];
    await failure(api.list(uid, "tasks"), "forbidden");
    expect(await api.list(uid, "user_preferences")).toEqual([]);
    state.write = (query) => ok([{ ...profile, ...{ name: query.values.name } }]);
    expect(await api.updateProfile(uid, { name: "Amit" })).toEqual({
      name: "Amit",
      fullName: null,
      onboardedAt: 1,
    });
    await failure(api.updateProfile(uid, {}), "validation");
    state.profiles = [];
    await failure(api.account(), "missing");
  });
  test("only approved unpaid accounts consult the server benefit", async () => {
    const { api, state, rpcs } = fixture();
    expect((await api.account()).premium).toBe(true);
    expect(rpcs).toHaveLength(0);
    state.gates = [{ ...gate, user_type: "free" }];
    state.rpc = () => ok(true);
    expect((await api.account()).premium).toBe(true);
    expect(rpcs).toEqual([{ name: "has_complimentary_premium", args: {} }]);
    state.rpc = () => ok("true");
    await failure(api.account(), "validation");
  });
  test("Google callback allowlist, native verifier, single use and local sign-out", async () => {
    const { api, state } = fixture();
    await failure(api.startGoogle("https://other.example.org"), "forbidden");
    const { codeVerifier } = await api.startGoogle("tempo-rhythm://auth/callback");
    expect(await api.finishGoogle("code", codeVerifier)).toEqual(user);
    await failure(api.finishGoogle("code", codeVerifier), "forbidden");
    expect(await api.googleIdToken("native")).toEqual(user);
    state.signoutError = "private data";
    await failure(api.signOut(), "unconfirmed");
    expect(state.cleared).toBe(true);
    await failure(api.current(), "session");
  });
});

describe("owner data", () => {
  test("every projection uses an owner, live filter and ordered pages of 100", async () => {
    const { api, calls, state } = fixture();
    for (const table of Object.keys(readable) as Resource[]) {
      expect(await api.list(uid, table)).toEqual([]);
      const query = calls.find((c) => c.table === table);
      expect(query).toMatchObject({
        filters: { user_id: uid, deleted_at: null },
        limit: 100,
        order: ["id", { ascending: true }],
      });
      expect(query?.columns).not.toContain("*");
    }
    state.read = (q) =>
      ok(
        q.cursor
          ? [{ ...row, id: uuid(101) }]
          : Array.from({ length: 100 }, (_, i) => ({ ...row, id: uuid(i + 1) }))
      );
    const rows = await api.list(uid, "tasks");
    expect(rows).toHaveLength(101);
    expect(rows[100]).toEqual({ ...task, _id: uuid(101), createdAt: 1, updatedAt: 2 });
    expect(calls.filter((c) => c.table === "tasks").at(-1)?.cursor).toBe(uuid(100));
  });
  test("foreign, deleted, duplicate, malformed, failed and stale responses never become empty lists", async () => {
    const { api, state } = fixture();
    await failure(api.list(other, "tasks"), "forbidden");
    for (const value of [
      [{ ...row, user_id: other }],
      [{ ...row, deleted_at: 2 }],
      [row, row],
      [{ ...row, status: "bogus" }],
      null,
    ]) {
      state.read = () => ok(value);
      await failure(api.list(uid, "tasks"), "validation");
    }
    state.read = () => denied("42501", 403);
    await failure(api.list(uid, "tasks"), "forbidden");
    state.read = () => {
      state.identity = ok({ user: { ...user, id: other } });
      return ok([row]);
    };
    await failure(api.list(uid, "tasks"), "session");
  });
  test("disallowed resources and fields fail locally, including nested data and calendar boundaries", async () => {
    const { api, state } = fixture();
    for (const [resource, fields] of [
      ["tasks", { ...task, user_id: other }],
      ["tasks", { ...task, repeatCfgId: key }],
      ["tasks", { ...task, checklist: [{ id: "x", text: "y", completed: true, extra: 1 }] }],
      ["tasks", { ...task, dueAt: Infinity }],
      ["tasks", { ...task, title: " " }],
      ["notes", { title: "a", body: "b", date: "2026-02-29" }],
      ["notes", { title: "a", body: "b", pageType: "weekly", date: "2026-12-15" }],
      ["day_plans", { localDate: "2026-12-15", topTaskIds: [key, key], status: "draft" }],
      ["calendar_events", { title: "x", startsAtMs: 1, endsAtMs: 1 }],
      [
        "calendar_events",
        { title: "x", startDate: "2026-12-14", endDate: "2026-12-15", startsAtMs: 1 },
      ],
      [
        "nags",
        {
          label: "hi",
          enabled: true,
          phrases: [
            {
              id: "phr_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
              text: "Hi 👋",
              source: "user",
              status: "accepted",
            },
          ],
        },
      ],
      ["flow_items", { title: "x", body: "", kind: "module", enabled: false }],
      ["focus_blocks", { durationMs: 0, startedAtMs: 1, taskId: null, label: null }],
      ["messages", {}],
      ["time_blocks", {}],
      ["goals", { title: "x" }],
      ["__proto__", {}],
    ] as const) {
      await failure(
        api.create(uid, resource as never, { id: key, ...fields } as never),
        "validation"
      );
    }
    await failure(api.update(uid, "flow_items", key, { kind: "card" } as never), "validation");
    await failure(api.update(uid, "focus_blocks" as never, key, {} as never), "validation");
    await failure(api.update(uid, "tasks", key, { title: undefined }), "validation");
    await failure(api.create(uid, "user_preferences", { timeZone: "Not/A_Zone" }), "validation");
    await failure(api.archive(uid, "notifications" as never, key, false), "validation");
    expect(state.currentCalls).toBe(0);
  });
  test("timestamps, nullable patches, checklist casing, task completion and generated IDs", async () => {
    const { api, calls } = fixture();
    const checklist = [{ id: "step", text: "א", completed: false }];
    expect(await api.create(uid, "tasks", { id: key, ...task, checklist })).toBe(key);
    await api.update(uid, "tasks", key, { status: "done", energy: null });
    await api.update(uid, "tasks", key, { status: "todo" });
    await api.create(uid, "user_preferences", { weekStartsOn: 6, timeZone: "Asia/Jerusalem" });
    await api.create(uid, "goals", { title: "Learn" });
    const writes = calls.filter((c) => c.method !== "select");
    expect(writes[0]?.values).toMatchObject({
      id: key,
      user_id: uid,
      created_at: expect.any(Number),
      checklist,
    });
    expect(writes[1]).toMatchObject({
      values: { energy: null, completed_at: expect.any(Number) },
      filters: { id: key, user_id: uid, deleted_at: null },
    });
    expect(writes[2]?.values.completed_at).toBeNull();
    expect(writes[3]?.values).toEqual({
      user_id: uid,
      week_starts_on: 6,
      time_zone: "Asia/Jerusalem",
    });
    expect(writes[4]?.values).not.toHaveProperty("id");
  });
  test("retry compares live ID, owner, and accepted content without upsert", async () => {
    const { api, state } = fixture();
    state.write = () => denied("23505", 409);
    state.read = () => ok([row]);
    expect(await api.create(uid, "tasks", { id: key, ...task })).toBe(key);
    await failure(api.create(uid, "tasks", { id: key, ...task, title: "changed" }), "conflict");
    state.read = () => ok([]);
    await failure(api.create(uid, "tasks", { id: key, ...task }), "conflict");
    state.write = () => ok([]);
    await failure(api.update(uid, "tasks", key, { status: "done" }), "missing");
  });
  test("concurrent first weekly open reads the live winning page", async () => {
    const { api, state } = fixture();
    state.write = () => denied("23505", 409);
    state.read = (q) =>
      ok(
        q.filters.id
          ? []
          : [
              {
                user_id: uid,
                id: other,
                created_at: 1,
                updated_at: 1,
                deleted_at: null,
                title: "Week",
                body: "Edited",
                page_type: "weekly",
                date: "2026-12-14",
              },
            ]
      );
    expect(
      await api.create(uid, "notes", {
        id: key,
        title: "Week",
        body: "Draft",
        pageType: "weekly",
        date: "2026-12-14",
      })
    ).toBe(other);
  });
  test("uncertain write IDs survive privately for reconciliation, with no replay", async () => {
    const { api, state, calls } = fixture();
    state.write = () => {
      throw new Error("private data");
    };
    const lost = await failure(api.create(uid, "tasks", { id: key, ...task }), "unconfirmed");
    expect(reconciliationIds(lost, uid)).toEqual([key]);
    expect(reconciliationIds(lost, other)).toEqual([]);
    state.write = () => {
      state.identity = ok({ user: { ...user, id: other } });
      return ok([{ id: key, user_id: uid }]);
    };
    const switched = await failure(
      api.create(uid, "goals", { title: "private data" }),
      "unconfirmed"
    );
    expect(reconciliationIds(switched, uid)).toEqual([key]);
    expect(JSON.stringify(switched)).not.toContain(uid);
    expect(calls.filter((c) => c.method === "insert")).toHaveLength(2);
  });
});

describe("RPCs", () => {
  test("plan order, wire names and uncertain batch acknowledgement", async () => {
    const { api, state, rpcs } = fixture();
    const rows = [
      { id: key, title: "א", dueAt: 1 },
      { id: other, title: "Two", dueAt: 2 },
    ];
    state.rpc = () => ok([key, other]);
    expect(await api.addPlan(uid, rows)).toEqual([key, other]);
    expect(rpcs[0]).toEqual({
      name: "flow_add_plan",
      args: { p_rows: rows.map((r) => ({ id: r.id, title: r.title, due_at: r.dueAt })) },
    });
    await failure(api.addPlan(uid, []), "validation");
    await failure(api.addPlan(uid, [rows[0]!, rows[0]!]), "conflict");
    state.rpc = () => ok([other, key]);
    const error = await failure(api.addPlan(uid, rows), "unconfirmed");
    expect(reconciliationIds(error, uid)).toEqual([key, other]);
  });
  test("time block version, stale and missing links, undo deadline, notification counts", async () => {
    const { api, state, rpcs } = fixture();
    state.rpc = () => ok(key);
    const action = { action: "status", id: key, status: "done", version: 4 } as const;
    expect(await api.writeTimeBlock(uid, action)).toBe(key);
    expect(rpcs[0]).toEqual({
      name: "write_time_block",
      args: { p_action: "status", p_id: key, p_status: "done", p_expected_updated_at: 4 },
    });
    state.rpc = () => denied("40001");
    await failure(api.writeTimeBlock(uid, action), "stale");
    state.rpc = () => denied("P0002");
    await failure(api.writeTimeBlock(uid, action), "missing");
    state.rpc = () => denied("PT410");
    await failure(api.archive(uid, "notes", key, true, 10), "expired");
    expect(rpcs.at(-1)?.args).toMatchObject({ p_restore: true, p_archived_at: 10 });
    state.rpc = () => ok(12);
    expect(await api.archive(uid, "notes", key, false)).toBe(12);
    expect(rpcs.at(-1)).toEqual({
      name: "flow_archive",
      args: { p_resource: "notes", p_id: key, p_restore: false },
    });
    expect(await api.markAllNotificationsRead(uid)).toBe(12);
    await failure(api.markNotificationRead(uid, key), "unconfirmed");
    expect(rpcs.at(-1)).toEqual({ name: "mark_notification_read", args: { notification_id: key } });
  });
  test("connection projection, self decisions, role check on request and publication", async () => {
    const { api, state, rpcs } = fixture();
    state.rpc = () => ok({ status: "connected", details: "private data" });
    await failure(api.connectionStatus(uid), "validation");
    await failure(api.approvals(uid), "forbidden");
    state.gates = [{ ...gate, role: "admin" }];
    await failure(api.decideApproval(uid, uid, "approved"), "forbidden");
    state.rpc = () => ok(other);
    expect(await api.decideApproval(uid, other, "approved")).toBe(other);
    expect(rpcs.at(-1)).toEqual({
      name: "flow_decide_approval",
      args: { p_id: other, p_status: "approved" },
    });
    state.rpc = () => {
      state.gates = [gate];
      return ok([{ id: other, email: null, status: "pending" }]);
    };
    await failure(api.approvals(uid), "forbidden");
  });
  test("missing model and voice setup makes no requests", async () => {
    const { api, state, rpcs, calls } = fixture();
    await failure(
      api.coachReply(uid, { requestId: key, text: "private data", locale: "he", dial: 4 }),
      "unavailable"
    );
    expect(await api.voiceAvailability(uid, "en", "web")).toEqual({
      available: false,
      reason: "setup",
    });
    await failure(api.startVoice(uid, "en", true), "unavailable");
    await failure(api.stopVoice(uid, key), "unavailable");
    expect([state.currentCalls, calls.length, rpcs.length]).toEqual([0, 0, 0]);
  });
});

test("a saved IANA zone rejects a DST gap and accepts the matching local minute", async () => {
  const { api, state, rpcs } = fixture();
  state.read = (q) =>
    q.table === "user_preferences"
      ? ok([{ user_id: uid, deleted_at: null, time_zone: "America/New_York" }])
      : ok([]);
  state.rpc = () => ok(key);
  const start = Date.parse("2026-03-08T07:30:00Z");
  const action = {
    action: "create",
    id: key,
    title: "Spring",
    localDate: "2026-03-08",
    startMinute: 150,
    durationMinutes: 5,
    startsAtMs: start,
    endsAtMs: start + 300000,
    kind: "focus",
  } as const;
  await failure(api.writeTimeBlock(uid, action), "validation");
  expect(rpcs).toHaveLength(0);
  expect(await api.writeTimeBlock(uid, { ...action, startMinute: 210 })).toBe(key);
  expect(rpcs[0]?.args).toMatchObject({ p_local_date: "2026-03-08", p_start_minute: 210 });
});

test("SDK browser current-user cache must agree with the bearer verified by the server", async () => {
  const { api, client } = fixture();
  let owner = other;
  let writes = 0;
  const server = serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (request.method === "GET") return Response.json({ user: { ...user, id: owner } });
      writes++;
      return Response.json(1);
    },
  });
  try {
    client.getHttpClient = () => ({
      baseUrl: server.url.origin,
      getHeaders: () => ({ Authorization: "local fixture" }),
    });
    await failure(api.markAllNotificationsRead(uid), "session");
    expect(writes).toBe(0);
    owner = uid;
    expect(await api.markAllNotificationsRead(uid)).toBe(1);
    expect(writes).toBe(1);
  } finally {
    server.stop(true);
  }
});

test("the restored data client stays bound to its original user and login", async () => {
  const { api } = fixture();
  const session = await api.restore();
  if (session.status !== "approved") throw new Error("unexpected gate");
  await failure(session.client.list(other, "tasks"), "forbidden");
  await api.signOut();
  await api.verifyCode(user.email, "012345");
  await failure(session.client.list(uid, "tasks"), "session");
});

test("approved verified user without a profile can onboard and save a blank page", async () => {
  const { api, state } = fixture();
  state.profiles = [];
  state.rpc = (name) => {
    expect(name).toBe("flow_ensure_profile");
    state.profiles = [{ user_id: uid, name: null, full_name: null, onboarded_at: null }];
    return ok(uid);
  };
  expect((await api.account()).profile?.onboardedAt).toBeNull();
  await failure(api.list(uid, "notes"), "forbidden");
  state.write = (query) => {
    if (query.table === "profiles") {
      state.profiles = [{ ...state.profiles[0], ...query.values }];
      return ok(state.profiles);
    }
    state.read = () => ok([{ ...query.values, deleted_at: null }]);
    return ok([{ id: key, user_id: uid }]);
  };
  await api.updateProfile(uid, { name: "A", onboardedAt: 1 });
  expect(await api.create(uid, "notes", { id: key, title: "Page", body: "" })).toBe(key);
  expect((await api.list(uid, "notes"))[0]?.body).toBe("");
});

test("linked writes use the authenticated RPC and flow items list all kinds", async () => {
  const { api, state, calls, rpcs } = fixture();
  state.rpc = () => ok(key);
  expect(await api.create(uid, "tasks", { id: key, ...task, parentTaskId: other })).toBe(key);
  expect(rpcs[0]).toEqual({
    name: "flow_save_linked",
    args: {
      p_resource: "tasks",
      p_id: key,
      p_patch: false,
      p_fields: { ...task, parent_task_id: other },
    },
  });
  await api.list(uid, "flow_items");
  expect(calls.find((query) => query.table === "flow_items")?.filters).toEqual({
    user_id: uid,
    deleted_at: null,
  });
});

test("malformed successful writes are unconfirmed but rejected input stays validation", async () => {
  const { api, state } = fixture();
  state.write = () => ok([{ ...profile, user_id: other }]);
  await failure(api.updateProfile(uid, { name: "Ada" }), "unconfirmed");
  state.rpc = () => ok("not a timestamp");
  const error = await failure(api.archive(uid, "tasks", key, false), "unconfirmed");
  expect(reconciliationIds(error, uid)).toEqual([key]);
  expect(reconciliationIds(error, other)).toEqual([]);
  await failure(api.markAllNotificationsRead(uid), "unconfirmed");
  state.rpc = () => denied("22023");
  await failure(api.markNotificationRead(uid, key), "validation");
});

test("an unreadable HTTP 200 retains the write ID", async () => {
  const { api, client } = fixture();
  const server = serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req) => (req.method === "GET" ? Response.json({ user }) : new Response("broken")),
  });
  try {
    client.getHttpClient = () => ({
      baseUrl: server.url.origin,
      getHeaders: () => ({ Authorization: "local fixture" }),
    });
    const err = await failure(api.markNotificationRead(uid, key), "unconfirmed");
    expect(reconciliationIds(err, uid)).toEqual([key]);
  } finally {
    server.stop(true);
  }
});

test("a missing SDK acknowledgement envelope is unconfirmed for writes only", async () => {
  const { api, state } = fixture();
  state.write = () => ({ error: null }) as Reply;
  await failure(api.updateProfile(uid, { name: "Ada" }), "unconfirmed");
  state.rpc = () => ({ error: null }) as Reply;
  await failure(api.markNotificationRead(uid, key), "unconfirmed");
  await failure(api.connectionStatus(uid), "validation");
});

test("a day plan keeps its original time zone when preferences change", async () => {
  const { api, state } = fixture();
  state.read = (q) =>
    ok([
      {
        user_id: uid,
        deleted_at: null,
        ...(q.table === "day_plans" ? { timezone: "UTC" } : { time_zone: "America/New_York" }),
      },
    ]);
  state.rpc = () => ok(key);
  const start = Date.parse("2026-12-17T09:00Z");
  const block = {
    action: "create",
    id: key,
    localDate: "2026-12-17",
    title: "Read",
    kind: "focus",
    startMinute: 540,
    durationMinutes: 5,
    startsAtMs: start,
    endsAtMs: start + 300000,
  } as const;
  expect(await api.writeTimeBlock(uid, block)).toBe(key);
  await failure(
    api.writeTimeBlock(uid, { ...block, startsAtMs: start + 18000000, endsAtMs: start + 18300000 }),
    "validation"
  );
});

test("a checklist update cannot replace a newer task after the read", async () => {
  const { api, state, calls } = fixture();
  const checklist = [{ id: "step", text: "Open", completed: false }];
  state.write = ({ filters }) => ok(filters.updated_at === "2" ? [] : [{ user_id: uid, id: key }]);
  await failure(api.update(uid, "tasks", key, { checklist }, 2), "stale");
  expect(calls.find(c => c.method === "update")?.filters).toEqual({
    user_id: uid, id: key, deleted_at: null, updated_at: "2",
  });
});

test("the agent marker reaches privacy settings as a flag only", () => {
  const session = { uid, email: user.email };
  const ordinary = parseAccountGate([gate], session);
  expect(ordinary?.status).toBe("approved");
  expect(ordinary?.isAgent).toBeUndefined();
  const agent = parseAccountGate([{ ...gate, legacy_convex_id: "agent:" + uid }], session);
  expect(agent).toEqual({ status: "approved", isAdmin: false, email: user.email, paid: true, isAgent: true });
});

test("recently removed pages are owner scoped and carry the exact restore version", async () => {
  const { api, state, calls } = fixture();
  const deleted_at = Date.now() - 40000;
  const note = { id: key, user_id: uid, title: "Garden", deleted_at };
  state.read = () => ok([note]);
  expect(await api.recentlyRemovedPages(uid)).toEqual([{ id: key, title: "Garden", at: deleted_at }]);
  expect(calls.find(c => c.table === "notes")).toMatchObject({
    columns: "id,user_id,title,deleted_at", filters: { user_id: uid },
  });
  state.read = () => ok([{ ...note, user_id: other }]);
  await failure(api.recentlyRemovedPages(uid), "validation");
  await failure(api.recentlyRemovedPages(other), "forbidden");
});
