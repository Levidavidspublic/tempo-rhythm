import { expect, test } from "bun:test";
import { getWebBackend } from "./use-account-gate";
import { createClient } from "@insforge/sdk";
import { createMobileBackend } from "../../../mobile/lib/tempo-backend";
import { createTempoBackend } from "../../../../packages/utils/src/tempo-backend";

const uid = "e3109fa2-21f4-4d10-badf-049a54001234";
const taskId = "71235aad-a8e3-4b90-b003-ed15179d94b6";
const user = { id: uid, email: "person@example.invalid", emailVerified: true } as const;
const gate = {
  user_id: uid,
  email: user.email,
  approval_status: "approved",
  user_type: "free",
  is_active: true,
  role: "user",
  deleted_at: null,
};
const profile = { user_id: uid, name: "Name", full_name: null, onboarded_at: null };
const task = {
  id: taskId,
  user_id: uid,
  title: "Plan",
  status: "todo",
  priority: "medium",
  due_at: 1000,
  energy: null,
  created_at: 1,
  updated_at: 2,
  deleted_at: null,
};

// Exercise the installed InsForge SDK and PostgREST serialization without a network.
function fixture(overrides: Record<string, unknown> = {}) {
  const requests: {
    path: string;
    params: URLSearchParams;
    method: string;
    body: Record<string, unknown>;
  }[] = [];
  const responses: Record<string, unknown> = {
    current: { user },
    account_gate: [gate],
    profiles: [profile],
    has_complimentary_premium: true,
    tasks: [task],
    ...overrides,
  };
  const transport = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const path = url.pathname.split("/").at(-1) ?? "";
    requests.push({
      path,
      params: url.searchParams,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : {},
    });
    if (init?.method === "POST" && responses[path + "_conflict"])
      return Response.json({ code: "23505", message: "duplicate" }, { status: 409 });
    const value = responses[path];
    return value === undefined ? Response.json({}, { status: 403 }) : Response.json(value);
  };
  const client = createClient({
    baseUrl: "https://example.invalid",
    isServerMode: true,
    fetch: Object.assign(transport, { preconnect: fetch.preconnect }),
    retryCount: 0,
  });
  client.setAccessToken("local-test-session");
  const plannerFetch = Object.assign(transport, { preconnect: fetch.preconnect });
  return {
    client,
    requests,
    responses,
    plannerFetch,
    backend: createTempoBackend(client, plannerFetch),
  };
}

test.each(["pending", "revoked"])("%s never reads profile or benefits", async (status) => {
  const { backend, requests } = fixture({
    account_gate: [{ ...gate, approval_status: status, user_type: "paid" }],
  });
  expect(await backend.account()).toMatchObject({
    access: { status },
    premium: false,
    profile: null,
  });
  await expect(backend.list(uid, "tasks")).rejects.toThrow("Approval required");
  expect(requests.every((r) => ["current", "account_gate"].includes(r.path))).toBe(true);
});

test("rejects foreign, deleted, duplicate and inactive owners before mutations", async () => {
  for (const rows of [
    [{ ...gate, user_id: taskId }],
    [{ ...gate, deleted_at: 0 }],
    [gate, gate],
    [{ ...gate, is_active: false }],
    [],
  ]) {
    const { backend, requests } = fixture({ account_gate: rows });
    await expect(backend.updateProfile(uid, { name: "Other" })).rejects.toThrow(
      "Approval required"
    );
    expect(requests.some((r) => r.method === "PATCH")).toBe(false);
  }
});

test("paid or verified complimentary access only", async () => {
  const { backend, responses } = fixture();
  expect(await backend.account()).toMatchObject({
    premium: true,
    profile: { name: "Name", fullName: null },
  });
  for (const invalid of ["true", null, {}]) {
    responses.has_complimentary_premium = invalid;
    await expect(backend.account()).rejects.toThrow();
  }
  responses.has_complimentary_premium = false;
  expect((await backend.account()).premium).toBe(false);
  responses.account_gate = [{ ...gate, user_type: "paid" }];
  responses.has_complimentary_premium = undefined;
  expect((await backend.account()).premium).toBe(true);
  responses.current = { user: { ...user, emailVerified: false } };
  await expect(backend.account()).rejects.toThrow();
});

test("profile writes map only editable fields and require the same owner", async () => {
  const { backend, requests, responses } = fixture();
  await backend.updateProfile(uid, { fullName: "Name" });
  const write = requests.find((r) => r.method === "PATCH");
  expect(write?.params.get("user_id")).toBe("eq." + uid);
  expect(write?.body).toEqual({ full_name: "Name", updated_at: expect.any(Number) });
  responses.profiles = [{ ...profile, user_id: taskId }];
  await expect(backend.account()).rejects.toThrow("Unexpected owner");
});

test("Expo task list maps nullable columns and scopes reads and writes", async () => {
  const { client, requests } = fixture();
  const mobile = createMobileBackend(client);
  const [first] = await mobile.tasks(uid);
  expect(first).toMatchObject({ _id: taskId, dueAt: 1000, energy: undefined });
  expect(
    await mobile.create(uid, "tasks", {
      id: taskId,
      title: "Plan",
      priority: "medium",
      status: "todo",
    })
  ).toBe(taskId);
  await mobile.update(uid, "tasks", taskId.toUpperCase(), { completedAt: 100, status: "done" });
  const [list, insert, patch] = requests.filter((r) => r.path === "tasks");
  expect(list?.params.get("deleted_at")).toBe("is.null");
  expect(list?.params.get("user_id")).toBe("eq." + uid);
  expect(insert?.body).toMatchObject({ id: taskId, user_id: uid, title: "Plan" });
  expect(patch?.params.get("user_id")).toBe("eq." + uid);
  expect(patch?.params.get("id")).toBe("eq." + taskId.toUpperCase());
  expect(patch?.body).toMatchObject({ completed_at: 100, status: "done" });
});

test("rejects identity injection, foreign rows and an account switch", async () => {
  const { backend, client, requests, responses } = fixture();
  const malicious = { title: "Mine", user_id: taskId };
  await expect(backend.update(uid, "tasks", taskId, malicious)).rejects.toThrow();
  expect(requests).toHaveLength(0);
  responses.tasks = [{ ...task, user_id: taskId }];
  await expect(backend.list(uid, "tasks")).rejects.toThrow("Unexpected owner");
  const auth = Object.create(client.auth);
  let calls = 0;
  auth.getCurrentUser = async () => ({
    data: { user: ++calls === 1 ? user : { ...user, id: taskId } },
    error: null,
  });
  await expect(
    createTempoBackend({
      auth,
      database: client.database,
      getHttpClient: () => client.getHttpClient(),
    }).account()
  ).rejects.toThrow("Session changed");
});

test("OTP, native Google and PKCE use the same verified identity", async () => {
  const { client } = fixture();
  const auth = Object.create(client.auth);
  const session = { data: { user }, error: null };
  auth.signInWithOtp = async (args: unknown) => {
    expect(args).toEqual({ email: user.email });
    return { data: { success: true }, error: null };
  };
  auth.verifyOtp = async () => session;
  auth.signInWithIdToken = async () => session;
  auth.signInWithOAuth = async (provider: string, options: unknown) => {
    expect(provider).toBe("google");
    expect(options).toEqual({
      redirectTo: "tempo-rhythm://auth/callback",
      skipBrowserRedirect: true,
    });
    return {
      data: { url: "https://example.invalid/login", codeVerifier: "verifier" },
      error: null,
    };
  };
  auth.exchangeOAuthCode = async (code: string, verifier: string) => {
    expect([code, verifier]).toEqual(["code", "verifier"]);
    return session;
  };
  const mobile = createMobileBackend({
    auth,
    database: client.database,
    getHttpClient: () => client.getHttpClient(),
  });
  await mobile.requestCode(" PERSON@example.invalid ");
  await expect(mobile.verifyCode(user.email, "123")).rejects.toThrow();
  expect(await mobile.verifyCode(user.email, "012345")).toEqual(user);
  expect(await mobile.googleIdToken("native")).toEqual(user);
  const start = await mobile.startGoogle();
  expect(await mobile.finishGoogle("code", start.codeVerifier)).toEqual(user);
  await expect(createTempoBackend(client).startGoogle("http://example.invalid")).rejects.toThrow(
    "Invalid callback"
  );
});

test("preference writes honor column grants and reject missing confirmations", async () => {
  const { backend, requests, responses } = fixture({
    user_preferences: [{ user_id: uid, id: taskId }],
  });
  await backend.create(uid, "user_preferences", { locale: "he", weekStartsOn: 0 });
  expect(requests.find((r) => r.method === "POST")?.body).toEqual({
    locale: "he",
    week_starts_on: 0,
    user_id: uid,
  });
  responses.user_preferences = [];
  await expect(backend.update(uid, "user_preferences", taskId, { theme: "dark" })).rejects.toThrow(
    "Write not confirmed"
  );
});

test("a denied read never becomes an empty list and a failed benefit lookup grants nothing", async () => {
  const { backend } = fixture({ has_complimentary_premium: undefined });
  await expect(backend.list(uid, "notes")).rejects.toThrow("InsForge request failed");
  await expect(backend.account()).rejects.toThrow("InsForge request failed");
});

test("web refresh precedes SDK access and signed-out sessions never construct a backend", async () => {
  const { client } = fixture();
  const calls: string[] = [];
  const getClient = () => {
    calls.push("client");
    return client;
  };
  const session = {
    async getCurrentUser() {
      calls.push("refresh");
      return { data: { user }, error: null };
    },
    subscribe: () => () => {},
  };
  const backend = await getWebBackend(session, getClient);
  expect(calls).toEqual(["refresh", "client"]);
  expect((await backend?.account())?.premium).toBe(true);
  const signedOut = {
    ...session,
    getCurrentUser: async () => ({ data: { user: null }, error: null }),
  };
  expect(await getWebBackend(signedOut, getClient)).toBeNull();
  expect(calls).toHaveLength(2);
});

test("planner edits use the atomic RPC with the original version", async () => {
  const { backend, requests, responses } = fixture({ write_time_block: taskId });
  const edit = {
    action: "edit",
    id: taskId,
    version: 17,
    title: "Read",
    kind: "focus",
    startMinute: 60,
    durationMinutes: 10,
    startsAtMs: 3600000,
    endsAtMs: 4200000,
  } as const;
  expect(await backend.writeTimeBlock(uid, edit)).toBe(taskId);
  expect(requests.find((r) => r.path === "write_time_block")?.body).toEqual({
    p_action: "edit",
    p_id: taskId,
    p_expected_updated_at: 17,
    p_title: "Read",
    p_kind: "focus",
    p_start_minute: 60,
    p_duration_minutes: 10,
    p_starts_at_ms: 3600000,
    p_ends_at_ms: 4200000,
  });
  responses.write_time_block = undefined;
  await expect(backend.writeTimeBlock(uid, edit)).rejects.toThrow("Write not confirmed");
  const forged = { ...edit, source: "coach" };
  await expect(backend.writeTimeBlock(uid, forged)).rejects.toThrow();
  expect(requests.some((r) => r.path === "time_blocks")).toBe(false);
});

test("task retries preserve the original ID after an uncertain commit", async () => {
  const { backend, requests, responses } = fixture();
  const draft = { id: taskId, title: "Plan", priority: "medium", status: "todo" } as const;
  await expect(backend.create(uid, "tasks", { ...draft, id: "" })).rejects.toThrow();
  await expect(backend.update(uid, "tasks", taskId, draft)).rejects.toThrow();
  expect(requests).toHaveLength(0);
  let reads = 0;
  Object.defineProperty(responses, "current", {
    get: () => (++reads === 2 ? undefined : { user }),
  });
  await expect(backend.create(uid, "tasks", draft)).rejects.toMatchObject({
    name: "UnconfirmedWriteError",
    ownerId: uid,
    table: "tasks",
    rowId: taskId,
  });
  responses.tasks_conflict = true;
  expect(await backend.create(uid, "tasks", draft)).toBe(taskId);
  const writes = requests.filter((r) => r.path === "tasks");
  expect(writes.map((r) => [r.method, r.body.id])).toEqual([
    ["POST", taskId],
    ["POST", taskId],
    ["GET", undefined],
  ]);
  expect(writes[2]?.params.get("user_id")).toBe("eq." + uid);
  expect(writes[2]?.params.get("id")).toBe("eq." + taskId);
  expect(writes[2]?.params.get("deleted_at")).toBe("is.null");
  responses.tasks = [];
  await expect(backend.create(uid, "tasks", draft)).rejects.toThrow("Draft ID conflict");
  responses.tasks = [{ ...task, user_id: taskId }];
  await expect(backend.create(uid, "tasks", draft)).rejects.toThrow("Unexpected owner");
  responses.tasks_conflict = false;
  responses.tasks = [{ ...task, id: uid }];
  await expect(backend.create(uid, "tasks", draft)).rejects.toThrow("Write not confirmed");
});

test("planner rejects a different bearer owner before RPC dispatch", async () => {
  const { client, requests } = fixture();
  const pinned = Object.assign(async () => Response.json({ user: { ...user, id: taskId } }), {
    preconnect: fetch.preconnect,
  });
  const backend = createTempoBackend(client, pinned);
  await expect(
    backend.writeTimeBlock(uid, { action: "remove", id: taskId, version: 1 })
  ).rejects.toThrow("Session changed");
  expect(requests.map((r) => r.path)).toEqual(["current", "account_gate"]);
});

test("planner keeps the verified credential if the SDK session switches during dispatch", async () => {
  const { client, plannerFetch, requests } = fixture({ write_time_block: taskId });
  const credentials: string[] = [];
  const pinned = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      expect(init?.credentials).toBe("omit");
      credentials.push(new Headers(init?.headers).get("Authorization") ?? "");
      client.setAccessToken("another-session");
      return plannerFetch(input, init);
    },
    { preconnect: fetch.preconnect }
  );
  await createTempoBackend(client, pinned).writeTimeBlock(uid, {
    action: "create",
    id: taskId,
    title: "Read",
    localDate: "2026-12-15",
    kind: "focus",
    startMinute: 60,
    durationMinutes: 10,
    startsAtMs: 3600000,
    endsAtMs: 4200000,
  });
  expect(credentials).toEqual(["Bearer local-test-session", "Bearer local-test-session"]);
  expect(requests.filter((r) => r.path === "write_time_block")).toHaveLength(1);
});

test("notes keep a stable draft ID and reject mismatched acknowledgements", async () => {
  const { backend, responses, requests } = fixture({ notes: [{ id: uid, user_id: uid }] });
  const draft = { id: taskId.toUpperCase(), title: "Note", body: "Body" };
  await expect(backend.create(uid, "notes", draft)).rejects.toThrow("Write not confirmed");
  responses.notes = [{ id: taskId, user_id: uid }];
  expect(await backend.create(uid, "notes", draft)).toBe(taskId);
  expect(requests.filter((r) => r.path === "notes").map((r) => r.body.id)).toEqual([
    taskId,
    taskId,
  ]);
});

test("web planner snapshots renewed credentials after approval and bounds both requests", async () => {
  const { client, plannerFetch, requests } = fixture({ write_time_block: taskId });
  const session = {
    getCurrentUser: async () => ({ data: { user }, error: null }),
    subscribe: () => () => {},
  };
  const signals = new Set<AbortSignal>();
  const transport = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer renewed");
      if (init?.signal) signals.add(init.signal);
      return plannerFetch(input, init);
    },
    { preconnect: fetch.preconnect }
  );
  const web = await getWebBackend(
    session,
    () => {
      if (requests.some((r) => r.path === "account_gate")) client.setAccessToken("renewed");
      return client;
    },
    transport
  );
  expect(await web?.writeTimeBlock(uid, { action: "remove", id: taskId, version: 1 })).toBe(taskId);
  expect(signals.size).toBe(2);
});

test("post-write session failures preserve the original goal and planner identities", async () => {
  const { backend, responses, requests } = fixture({
    goals: [{ id: taskId, user_id: uid }],
    write_time_block: taskId,
  });
  Object.defineProperty(responses, "current", {
    get: () =>
      requests.at(-2)?.path === "goals" || requests.at(-2)?.path === "write_time_block"
        ? undefined
        : { user },
  });
  await expect(backend.create(uid, "goals", { title: "Goal" })).rejects.toMatchObject({
    name: "UnconfirmedWriteError",
    ownerId: uid,
    table: "goals",
    rowId: taskId,
  });
  expect(requests.find((r) => r.path === "goals")?.body).not.toHaveProperty("id");
  await expect(
    backend.writeTimeBlock(uid, { action: "remove", id: taskId, version: 1 })
  ).rejects.toMatchObject({
    name: "UnconfirmedWriteError",
    ownerId: uid,
    table: "time_blocks",
    rowId: taskId,
  });
});

test("notification actions use the approved account RPCs and validate changed counts", async () => {
  const { backend, requests, responses } = fixture({
    mark_notification_read: 1,
    mark_all_notifications_read: 3,
  });
  expect(await backend.markNotificationRead(uid, taskId)).toBe(1);
  expect(await backend.markAllNotificationsRead(uid)).toBe(3);
  expect(requests.filter((r) => r.method === "POST").map((r) => [r.path, r.body])).toEqual([
    ["mark_notification_read", { notification_id: taskId }],
    ["mark_all_notifications_read", {}],
  ]);
  responses.mark_notification_read = 2;
  await expect(backend.markNotificationRead(uid, taskId)).rejects.toThrow();
  responses.account_gate = [];
  await expect(backend.markAllNotificationsRead(uid)).rejects.toThrow("Approval required");
  expect(requests.filter((r) => r.path === "mark_all_notifications_read")).toHaveLength(1);
});
