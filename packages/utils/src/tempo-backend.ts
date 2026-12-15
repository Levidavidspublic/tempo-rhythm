import { z } from "zod";

// Structural subset of the public SDK. Each shell owns its session storage.
type Result = PromiseLike<{ data: unknown; error: unknown; status?: number }>;
type Returning = { select(columns: string): Result };
type ReadQuery = {
  eq(
    column: "user_id",
    value: string
  ): Result & {
    is(column: "deleted_at", value: null): Result;
    eq(column: "id", value: string): { is(column: "deleted_at", value: null): Result };
  };
};
type UpdateQuery = {
  eq(
    column: "user_id",
    value: string
  ): Returning & {
    eq(column: "id", value: string): { is(column: "deleted_at", value: null): Returning };
  };
};
type Fields = Record<string, unknown>;
export interface TempoClient {
  getHttpClient(): { readonly baseUrl: string; getHeaders(): Record<string, string> };
  auth: {
    getCurrentUser(): Result;
    signInWithOtp(input: { email: string }): Result;
    verifyOtp(input: { email: string; otp: string }): Result;
    signInWithIdToken(input: { provider: "google"; token: string }): Result;
    signInWithOAuth(
      provider: "google",
      options: { redirectTo: string; skipBrowserRedirect: true }
    ): Result;
    exchangeOAuthCode(code: string, verifier?: string): Result;
    signOut(): PromiseLike<{ error: unknown }>;
  };
  database: {
    from(table: string): unknown;
    rpc(name: string, args: Fields): Result;
  };
}

// Keep the SDK's recursive PostgREST generics outside the shared client API.
// Validate the builder here and validate each response against its resource schema.
interface Table {
  select(columns: string): ReadQuery;
  insert(row: Fields): Returning;
  update(row: Fields): UpdateQuery;
}

function isTable(value: unknown): value is Table {
  return (
    typeof value === "object" &&
    value !== null &&
    "select" in value &&
    typeof value.select === "function" &&
    "insert" in value &&
    typeof value.insert === "function" &&
    "update" in value &&
    typeof value.update === "function"
  );
}

async function read(request: Result) {
  const { data, error } = await request;
  if (error != null) throw new Error("InsForge request failed");
  return data;
}

const text = z.string();
const required = text.trim().min(1);
const email = text.trim().toLowerCase().pipe(z.email());
const ms = z.int();
const flag = z.boolean();
const level = z.enum(["low", "medium", "high"]);
const period = z.enum(["daily", "weekly", "monthly", "none"]);
const id = z.uuid();
const date = z.iso.date();
const identity = z.object({
  user: z.object({ id: required, email, emailVerified: z.literal(true) }),
});
const gateRow = z.object({
  user_id: required,
  approval_status: z.enum(["approved", "pending", "revoked"]),
  role: text.nullable(),
  email: text.nullable(),
  is_active: z.literal(true).nullable(),
  deleted_at: z.null(),
});
export const gateColumns = Object.keys(gateRow.shape).join(",");

export function parseAccountGate(rows: unknown, session: { uid: string; email: string }) {
  const result = z.tuple([gateRow]).safeParse(rows);
  if (!result.success) return null;
  const [row] = result.data;
  if (row.user_id !== session.uid) return null;
  return {
    status: row.approval_status,
    isAdmin: row.role === "admin",
    email: row.email ?? session.email,
  };
}

// Only explicitly listed fields cross the SDK boundary. Never expose private
// subscription rows, provider tokens, or the complimentary roster.
const blockDetails = {
  title: required,
  startMinute: ms.min(0).max(1439),
  durationMinutes: ms.min(5).max(720),
  startsAtMs: ms,
  endsAtMs: ms,
  kind: z.enum(["focus", "task", "habit", "break", "other"]),
};
const blockAction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    id,
    ...blockDetails,
    localDate: date,
    taskId: id.optional(),
    habitId: id.optional(),
  }),
  z.strictObject({ action: z.literal("edit"), id, version: ms, ...blockDetails }),
  z.strictObject({
    action: z.literal("status"),
    id,
    version: ms,
    status: z.enum(["planned", "done", "skipped"]),
  }),
  z.strictObject({ action: z.literal("remove"), id, version: ms }),
]);
export type TimeBlockAction = z.input<typeof blockAction>;

const writable = {
  tasks: z.strictObject({
    title: required,
    description: text.nullish(),
    status: z.enum(["todo", "in_progress", "done", "cancelled"]),
    priority: level,
    energy: level.nullish(),
    timeEstimate: ms.nullish(),
    flexibility: z.enum(["fixed", "elastic"]).nullish(),
    dueAt: ms.nullish(),
    completedAt: ms.nullish(),
    projectId: text.nullish(),
    projectName: text.nullish(),
    parentTaskId: id.nullish(),
    checklist: z.array(z.json()).nullish(),
  }),
  notes: z.strictObject({
    title: text,
    body: text,
    pinned: flag.optional(),
    periodType: period.optional(),
    date: date.nullish(),
    pageType: text.nullish(),
  }),
  templates: z.strictObject({
    name: required,
    description: text.nullish(),
    periodType: period,
    body: text,
  }),
  habits: z.strictObject({ name: required, cadence: z.enum(["daily", "weekly"]) }),
  habit_check_ins: z.strictObject({
    habitId: id,
    localDate: date,
    checkedAt: ms,
    source: z.enum(["habits", "today", "suggestion", "legacy"]),
    note: text.nullish(),
  }),
  goals: z.strictObject({
    title: required,
    description: text.nullish(),
    targetDate: ms.nullish(),
    progressPercent: z.number().min(0).max(100).optional(),
    status: z.enum(["active", "completed", "archived"]).optional(),
  }),
  calendar_events: z.strictObject({
    title: required,
    startsAtMs: ms.nullish(),
    endsAtMs: ms.nullish(),
    startDate: date.nullish(),
    endDate: date.nullish(),
  }),
  day_plans: z.strictObject({
    localDate: date,
    timezone: text.nullish(),
    intention: text.nullish(),
    topTaskIds: z.array(id).max(3).nullish(),
    energy: level.nullish(),
    status: z.enum(["draft", "committed"]),
    committedAt: ms.nullish(),
    reflection: text.nullish(),
  }),
  user_preferences: z.strictObject({
    theme: z.enum(["light", "dark", "system"]).optional(),
    locale: z.enum(["en", "he"]).optional(),
    weekStartsOn: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
    timeZone: required.optional(),
    emailReminders: flag.optional(),
    inAppNotifications: flag.optional(),
    coachWebSearch: flag.optional(),
  }),
  coach_settings: z.strictObject({ dial: ms.min(0).max(10).optional(), panicUntil: ms.nullish() }),
  conversations: z.strictObject({ title: text.optional(), technique: text.nullish() }),
  nags: z.strictObject({
    label: required.max(60),
    enabled: flag.optional(),
    phrases: z.array(z.json()).optional(),
  }),
};
const readable = {
  ...writable,
  time_blocks: z.strictObject({
    localDate: date,
    dayPlanId: id.nullish(),
    ...blockDetails,
    taskId: id.nullish(),
    habitId: id.nullish(),
    status: z.enum(["planned", "done", "skipped"]),
    source: z.enum(["user", "coach"]),
  }),

  tasks: writable.tasks.extend({ repeatCfgId: id.nullish() }),
  messages: z.object({
    conversationId: id,
    role: z.enum(["user", "assistant", "system"]),
    content: text.nullable(),
  }),
  notifications: z.object({ title: text, body: text, kind: text, readAt: ms.nullable() }),
  focus_blocks: z.object({
    startedAtMs: ms,
    durationMs: ms,
    label: text.nullable(),
    taskId: id.nullable(),
  }),
  memories: z.object({ content: text, sector: text, salience: z.number(), lastAccessed: ms }),
};
// Goals and preferences do not grant INSERT on the id column.
type GeneratedId = "goals" | "user_preferences";
type Resource = keyof typeof readable;
type Writable = keyof typeof writable;
type Input<K extends Writable> = z.input<(typeof writable)[K]>;
export type TempoRow<K extends Resource> = z.output<(typeof readable)[K]> & {
  _id: string;
  createdAt: number;
  updatedAt: number;
};
const profile = z.strictObject({
  name: text.nullable(),
  fullName: text.nullable(),
  onboardedAt: ms.nullable(),
});
const column = (key: string) => key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
function encode(fields: Fields) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [column(k), v])
  );
}
function decode(schema: z.ZodObject, row: Fields) {
  return schema.parse(
    Object.fromEntries(Object.keys(schema.shape).map((k) => [k, row[column(k)]]))
  );
}

/** Reconcile this row in the original account before retrying a dispatched write. */
export class UnconfirmedWriteError extends Error {
  constructor(
    readonly ownerId: string,
    readonly table: Resource,
    readonly rowId: string,
    cause: unknown
  ) {
    super("Write not confirmed", { cause });
    this.name = "UnconfirmedWriteError";
  }
}

export function createTempoBackend(
  client: TempoClient,
  rpcFetch = fetch,
  getRpcClient: () => TempoClient | null = () => client
) {
  async function rpcRequest(url: string, options: RequestInit): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await rpcFetch(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error("InsForge request failed");
      return await response.json();
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error(
          options.method === "POST" ? "Write not confirmed" : "Session verification timed out"
        );
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  const { auth, database } = client;
  function from(name: Resource | "profiles" | "account_gate") {
    const builder = database.from(name);
    if (!isTable(builder)) throw new Error("Invalid InsForge query builder");
    return builder;
  }

  async function current() {
    return identity.parse(await read(auth.getCurrentUser())).user;
  }
  async function check(uid: string) {
    const user = await current();
    if (user.id !== uid) throw new Error("Session changed");
    return user;
  }
  async function gate(user: Awaited<ReturnType<typeof current>>) {
    const uid = user.id;
    const rows = await read(
      from("account_gate")
        .select(gateColumns + ",user_type")
        .eq("user_id", uid)
    );
    const access = parseAccountGate(rows, { uid, email: user.email });
    if (!access) return null;
    const paid =
      access.status === "approved" && Array.isArray(rows) && rows[0]?.user_type === "paid";
    return { ...access, paid };
  }
  async function approved(uid: string) {
    if ((await gate(await check(uid)))?.status !== "approved") throw new Error("Approval required");
  }
  async function ownerRpc(uid: string) {
    await approved(uid);
    // The browser SDK transport rereads cookies on each request. Verify the
    // exact bearer used by the RPC, without cookie substitution or refresh.
    const http = getRpcClient()?.getHttpClient();
    if (!http) throw new Error("Session unavailable");
    const headers = new Headers(http.getHeaders());
    if (!headers.has("Authorization")) throw new Error("Session unavailable");
    headers.set("Content-Type", "application/json");
    const options = { headers, credentials: "omit", redirect: "error" } as const;
    const session = await rpcRequest(http.baseUrl + "/api/auth/sessions/current", options);
    if (identity.parse(session).user.id !== uid) throw new Error("Session changed");
    return (
      name: "write_time_block" | "mark_notification_read" | "mark_all_notifications_read",
      params: Fields
    ) =>
      rpcRequest(http.baseUrl + "/api/database/rpc/" + name, {
        ...options,
        method: "POST",
        body: JSON.stringify(params),
      });
  }
  function ownerRows(uid: string, data: unknown) {
    const rows = z.array(z.record(text, z.unknown())).parse(data);
    if (rows.some((row) => row.user_id !== uid)) throw new Error("Unexpected owner");
    return rows;
  }
  async function owned(uid: string, query: Result) {
    const rows = ownerRows(uid, await read(query));
    await check(uid);
    return rows;
  }
  async function save<K extends Writable>(uid: string, table: K, fields: Fields, key?: string) {
    if (!Object.hasOwn(writable, table)) throw new Error("Invalid collection");
    const schema = writable[table];
    const createSchema =
      table === "goals" || table === "user_preferences"
        ? schema
        : schema.extend({ id: id.toLowerCase() });
    const values = encode((key === undefined ? createSchema : schema.partial()).parse(fields));
    const expectedId = key?.toLowerCase() ?? values.id;
    if (!Object.keys(values).length && table !== "conversations") throw new Error("Empty write");
    await approved(uid);
    const now = Date.now();
    // Preference timestamps are database-managed and outside the column grants.
    if (table !== "user_preferences") {
      values.updated_at = now;
      if (key === undefined) values.created_at = now;
    }
    const resource = from(table);
    const query =
      key === undefined
        ? resource.insert({ ...values, user_id: uid })
        : resource.update(values).eq("user_id", uid).eq("id", id.parse(key)).is("deleted_at", null);
    const result = await query.select("id,user_id");
    const conflict =
      result.status === 409 ||
      z.object({ code: z.literal("23505") }).safeParse(result.error).success;
    if (key === undefined && typeof expectedId === "string" && conflict) {
      // A lost acknowledgement can leave a live row. Never upsert over later edits.
      const rows = await owned(
        uid,
        from(table)
          .select("id,user_id,deleted_at")
          .eq("user_id", uid)
          .eq("id", expectedId)
          .is("deleted_at", null)
      );
      if (rows.length === 1 && rows[0]?.id === expectedId && rows[0].deleted_at === null)
        return expectedId;
      throw new Error("Draft ID conflict");
    }
    if (result.error != null) throw new Error("InsForge request failed");
    const rows = ownerRows(uid, result.data);
    if (rows.length !== 1 || (expectedId !== undefined && expectedId !== rows[0]?.id))
      throw new Error("Write not confirmed");
    const rowId = id.parse(rows[0]?.id);
    try {
      await check(uid);
    } catch (cause) {
      throw new UnconfirmedWriteError(uid, table, rowId, cause);
    }
    return rowId;
  }
  return {
    current,
    async requestCode(address: string) {
      await read(auth.signInWithOtp({ email: email.parse(address) }));
    },
    async verifyCode(address: string, code: string) {
      return identity.parse(
        await read(
          auth.verifyOtp({
            email: email.parse(address),
            otp: text
              .trim()
              .regex(/^\d{6}$/)
              .parse(code),
          })
        )
      ).user;
    },
    async googleIdToken(token: string) {
      return identity.parse(
        await read(auth.signInWithIdToken({ provider: "google", token: required.parse(token) }))
      ).user;
    },
    async startGoogle(redirectTo: string) {
      const url = new URL(redirectTo);
      if (
        url.username ||
        url.password ||
        url.hash ||
        !(
          url.protocol === "https:" ||
          (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) ||
          redirectTo === "tempo-rhythm://auth/callback"
        )
      )
        throw new Error("Invalid callback");
      const result = await read(
        auth.signInWithOAuth("google", { redirectTo, skipBrowserRedirect: true })
      );
      return z
        .object({ url: z.url({ protocol: /^https$/ }), codeVerifier: required.optional() })
        .parse(result);
    },
    async finishGoogle(code: string, verifier?: string) {
      return identity.parse(await read(auth.exchangeOAuthCode(required.parse(code), verifier)))
        .user;
    },
    async signOut() {
      if ((await auth.signOut()).error != null) throw new Error("Sign out failed");
    },
    async account() {
      const user = await current();
      const access = await gate(user);
      if (access?.status !== "approved") {
        await check(user.id);
        return { user, access, premium: false, profile: null };
      }
      const [rows, premium] = await Promise.all([
        owned(
          user.id,
          from("profiles").select("user_id,name,full_name,onboarded_at").eq("user_id", user.id)
        ),
        access.paid ? true : read(database.rpc("has_complimentary_premium", {})),
      ]);
      await check(user.id);
      if (rows.length !== 1 || !rows[0]) throw new Error("Profile unavailable");
      return {
        user,
        access,
        premium: flag.parse(premium),
        profile: profile.parse(decode(profile, rows[0])),
      };
    },
    async updateProfile(uid: string, patch: Partial<z.input<typeof profile>>) {
      const fields = encode(profile.partial().parse(patch));
      if (!Object.keys(fields).length) throw new Error("Empty profile update");
      await approved(uid);
      const rows = await owned(
        uid,
        from("profiles")
          .update({ ...fields, updated_at: Date.now() })
          .eq("user_id", uid)
          .select("user_id,name,full_name,onboarded_at")
      );
      if (rows.length !== 1 || !rows[0]) throw new Error("Profile update not confirmed");
      return profile.parse(decode(profile, rows[0]));
    },
    async markNotificationRead(uid: string, notificationId: string) {
      const notification_id = id.parse(notificationId);
      const rpc = await ownerRpc(uid);
      const count = await rpc("mark_notification_read", { notification_id });
      await check(uid);
      return ms.min(0).max(1).parse(count);
    },
    async markAllNotificationsRead(uid: string) {
      const rpc = await ownerRpc(uid);
      const count = await rpc("mark_all_notifications_read", {});
      await check(uid);
      return ms.min(0).parse(count);
    },
    // The planner RPC owns version advancement, provenance and link liveness.
    async writeTimeBlock(uid: string, input: TimeBlockAction) {
      const action = blockAction.parse(input);
      const params = Object.fromEntries(
        Object.entries(encode(action)).map(([name, value]) => [
          name === "version" ? "p_expected_updated_at" : "p_" + name,
          value,
        ])
      );
      const rpc = await ownerRpc(uid);
      const rowId = action.id.toLowerCase();
      try {
        const result = await rpc("write_time_block", params);
        if (result !== rowId) throw new Error("Unexpected time block ID");
        await check(uid);
        return rowId;
      } catch (cause) {
        throw new UnconfirmedWriteError(uid, "time_blocks", rowId, cause);
      }
    },
    async list<K extends Resource>(uid: string, table: K): Promise<TempoRow<K>[]> {
      if (!Object.hasOwn(readable, table)) throw new Error("Invalid collection");
      await approved(uid);
      const schema = readable[table];
      const columns = [
        "id",
        "user_id",
        "created_at",
        "updated_at",
        "deleted_at",
        ...Object.keys(schema.shape).map(column),
      ];
      const rows = await owned(
        uid,
        from(table).select(columns.join(",")).eq("user_id", uid).is("deleted_at", null)
      );
      return rows.map((row) => {
        if (row.deleted_at !== null) throw new Error("Unexpected deleted row");
        return {
          ...decode(schema, row),
          _id: id.parse(row.id),
          createdAt: ms.parse(row.created_at),
          updatedAt: ms.parse(row.updated_at),
        } as TempoRow<K>;
      });
    },
    /** Allocate a UUID once per draft and reuse it on every retry. */
    create<K extends Writable>(
      uid: string,
      table: K,
      fields: Input<K> & (K extends GeneratedId ? unknown : { id: string })
    ) {
      return save(uid, table, fields);
    },
    update<K extends Writable>(uid: string, table: K, key: string, patch: Partial<Input<K>>) {
      return save(uid, table, patch, id.parse(key));
    },
  };
}
