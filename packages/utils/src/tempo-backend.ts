import { z } from "zod";
import {
  approval,
  archivable,
  blockAction,
  checkFields,
  connection,
  email,
  gate,
  id,
  identity,
  ms,
  planRow,
  profile,
  readable,
  required,
  writable,
  type Access,
  type Account,
  type Archivable,
  type Create,
  type Editable,
  type ErrorCode,
  type Failure,
  type Patch,
  type PlanRow,
  type Profile,
  type Proposal,
  type Resource,
  type Row,
  type TimeBlockAction,
  type User,
  type Writable,
} from "./tempo-schemas";
export type * from "./tempo-schemas";
export type TempoRow<K extends Resource> = Row<K>;

type Fields = Record<string, unknown>;
type Result = PromiseLike<{ data: unknown; error: unknown; status?: number }>;
type Returning = { select(columns: string): Result };
interface Filter extends Result {
  eq(column: string, value: string): Filter;
  is(column: string, value: null): Filter;
  gt(column: string, value: string): Filter;
  order(column: string, options: { ascending: true }): Filter;
  limit(count: number): Filter;
}
interface Mutation extends Returning {
  eq(column: string, value: string): Mutation;
  is(column: string, value: null): Mutation;
}
interface Table {
  select(columns: string): Filter;
  insert(row: Fields): Returning;
  update(row: Fields): Mutation;
}

/**
 * Public InsForge SDK subset from #2267. Adapters without getHttpClient must
 * provide a server-verified current user and a session-bound RPC transport.
 * Shells own refresh credentials, native PKCE storage and local cleanup.
 */
export interface TempoClient {
  getHttpClient?(): { readonly baseUrl: string; getHeaders(): Record<string, string> };
  restoreSession?(): Result;
  clearSession?(): void | Promise<void>;
  googleCallbacks?: readonly string[];
  auth: {
    getCurrentUser(): Result;
    signInWithOtp(input: { email: string }): Result;
    verifyOtp(input: { email: string; otp: string }): Result;
    signInWithIdToken?(input: { provider: "google"; token: string }): Result;
    signInWithOAuth?(
      provider: "google",
      options: { redirectTo: string; skipBrowserRedirect: true }
    ): Result;
    exchangeOAuthCode?(code: string, verifier?: string): Result;
    signOut(): PromiseLike<{ error: unknown }>;
  };
  database: {
    from(table: string): unknown;
    rpc(name: string, args: Fields): Result;
  };
}
export type Session =
  | { status: "signedOut" }
  | { status: "restricted"; account: Account }
  | { status: "approved"; account: Account; client: DataClient };

const column = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const encode = (fields: Fields) =>
  Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [column(key), value])
  );
const columns = (schema: z.ZodObject) => Object.keys(schema.shape).map(column).join(",");
export const gateColumns = columns(gate);
const profileColumns = `user_id,${columns(profile)}`;
const rawRows = z.array(z.record(z.string(), z.unknown()));
const rowMeta = z.object({ id, user_id: id, created_at: ms, updated_at: ms, deleted_at: z.null() });
const common = "id,user_id,created_at,updated_at,deleted_at,";
const failureSet = new WeakSet<Failure>();
const uncertain = new WeakMap<Failure, { owner: string; ids: string[] }>();
function fail(code: ErrorCode, resource?: string, key?: string): never {
  const error: Failure = { code, retryable: code === "unavailable" || code === "rate-limit" };
  if (resource) error.resource = resource;
  if (key) error.id = key;
  failureSet.add(error);
  throw error;
}
function unconfirmed(owner: string, resource: string, ids: string[]): never {
  const error: Failure = { code: "unconfirmed", retryable: false, resource };
  if (ids.length === 1) error.id = ids[0];
  failureSet.add(error);
  uncertain.set(error, { owner, ids });
  throw error;
}
// Reconcile only under the initiating account. Never attach SDK errors, payloads
// or account identifiers to anything the shells may display or serialize.
export function reconciliationIds(error: Failure, uid: string): readonly string[] {
  const draft = uncertain.get(error);
  return draft?.owner === uid ? [...draft.ids] : [];
}
function parse<S extends z.ZodType>(
  schema: S,
  value: unknown,
  code: ErrorCode = "validation"
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) fail(code);
  return result.data;
}
function decode<S extends z.ZodObject>(schema: S, row: Fields) {
  return parse(
    schema,
    Object.fromEntries(
      Object.keys(schema.shape)
        .filter((key) => Object.hasOwn(row, column(key)))
        .map((key) => [key, row[column(key)]])
    )
  );
}
function sdkFailure(error: unknown, status?: number, fallback: ErrorCode = "unavailable"): never {
  const info = z
    .object({
      code: z.string().optional(),
      status: z.number().optional(),
      statusCode: z.number().optional(),
    })
    .safeParse(error);
  const details = info.success ? info.data : undefined;
  const http = details?.statusCode ?? details?.status ?? status;
  switch (details?.code) {
    case "40001":
      return fail("stale");
    case "P0002":
    case "23503":
      return fail("missing");
    case "23505":
      return fail("conflict");
    case "42501":
      return fail("forbidden");
    case "PT410":
      return fail("expired");
    case "23514":
    case "23502":
    case "22023":
    case "22P02":
    case "22003":
      return fail("validation");
  }
  if (http === 429) fail("rate-limit");
  if (http === 401) fail(fallback === "invalid-code" ? fallback : "session");
  if (http === 403) fail("forbidden");
  if (http === 409) fail("conflict");
  if (http === 410) fail("expired");
  if (http === 400 || http === 422) fail(fallback === "invalid-code" ? fallback : "validation");
  if (http === 404 && fallback === "unavailable") fail("unavailable");
  if (http && http >= 500) fail("unavailable");
  fail(fallback);
}
async function request(run: () => Result, mode: "read" | "write" | "login" = "read") {
  let result: Awaited<Result>;
  try {
    result = await run();
  } catch {
    fail("unavailable");
  }
  if (result?.error != null || (result?.status ?? 0) >= 400)
    sdkFailure(result?.error, result?.status, mode === "login" ? "invalid-code" : "unavailable");
  if (!result || typeof result !== "object" || !("data" in result))
    fail(mode === "write" ? "unavailable" : "validation");
  return result.data;
}
function isFailure(value: unknown): value is Failure {
  return !!value && typeof value === "object" && failureSet.has(value as Failure);
}
function ownRows(data: unknown, uid: string) {
  const rows = parse(rawRows, data);
  if (rows.some((row) => row.user_id !== uid)) fail("validation");
  return rows;
}
function single(rows: Fields[]) {
  if (!rows.length) fail("missing");
  if (rows.length !== 1 || !rows[0]) fail("validation");
  return rows[0];
}
export function parseAccountGate(
  rows: unknown,
  session: { uid: string; email: string }
): Access | null {
  const result = z.tuple([gate]).safeParse(rows);
  if (!result.success) return null;
  const [row] = result.data;
  if (row.user_id !== session.uid || row.deleted_at !== null || row.is_active === false)
    return null;
  const approved = row.approval_status === "approved";
  return {
    status: row.approval_status,
    isAdmin: approved && row.role === "admin",
    // The same immutable marker as the entry check. Only pass the flag to views.
    ...(row.legacy_convex_id?.startsWith("agent:") ? { isAgent: true } : {}),
    email: row.email ?? session.email,
    paid: approved && row.user_type === "paid",
  };
}
function verified(value: unknown): User {
  return parse(identity, value, "session").user;
}

// Reuse the verified bearer for the RPC even if browser cookies rotate between
// the identity check and the POST. Never forward it through a redirect.
async function pinnedRequest(
  url: string,
  headers: Headers,
  body?: Fields,
  mode: "read" | "write" = "read"
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, {
      headers,
      // A browser runs equal cacheable GETs one after the other, so each identity check would wait for all before it.
      // React Native has no such queue, and there this setting would change the address.
      ...("document" in globalThis ? { cache: "no-store" as const } : {}),
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) sdkFailure(data, response.status);
    if (data === undefined) fail(mode === "write" ? "unavailable" : "validation");
    return data;
  } catch (error) {
    if (isFailure(error)) throw error;
    fail("unavailable");
  } finally {
    clearTimeout(timer);
  }
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && same(v, (b as Fields)[k]))
  );
}

export function createTempoBackend(client: TempoClient) {
  const { auth, database } = client;
  let epoch = 0;
  let signedOut = false;
  let googleAttempt: { verifier?: string } | undefined;

  function from(name: Resource | "profiles" | "account_gate"): Table {
    // Keep the SDK's recursive PostgREST generics outside the shared API.
    const builder = database.from(name);
    if (!builder || typeof builder !== "object" || !("select" in builder)) fail("unavailable");
    return builder as Table;
  }
  async function current(): Promise<User> {
    if (signedOut) fail("session");
    const ticket = epoch;
    const cached = verified(await request(() => auth.getCurrentUser()));
    // In browser mode the SDK can answer from its local token manager.
    const http = client.getHttpClient?.();
    const user = http ? (await pin(http)).user : cached;
    if (ticket !== epoch || user.id !== cached.id) fail("session");
    return user;
  }
  async function check(uid: string, ticket: number) {
    const user = await current();
    if (ticket !== epoch || user.id !== uid) fail("session");
    return user;
  }
  async function accessFor(user: User) {
    const rows = await request(() =>
      from("account_gate").select(gateColumns).eq("user_id", user.id)
    );
    if (!Array.isArray(rows)) fail("validation");
    return parseAccountGate(rows, { uid: user.id, email: user.email });
  }
  async function profileFor(uid: string, onboardingTicket?: number): Promise<Profile> {
    const rows = ownRows(
      await request(() => from("profiles").select(profileColumns).eq("user_id", uid)),
      uid
    );
    if (!rows.length && onboardingTicket !== undefined) {
      const invoke = await transport(uid, onboardingTicket);
      await invoke("flow_ensure_profile", {});
      await check(uid, onboardingTicket);
      return profileFor(uid);
    }
    return decode(profile, single(rows));
  }
  async function authorize(uid: string, resource: string, ticket: number, publishing = false) {
    parse(id, uid);
    const user = await current();
    if (ticket !== epoch) fail("session");
    if (user.id !== uid) fail(publishing ? "session" : "forbidden");
    const access = await accessFor(user);
    if (access?.status !== "approved") fail("approval");
    if (resource === "approvals" && !access.isAdmin) fail("forbidden");
    if (
      resource !== "profiles" &&
      resource !== "user_preferences" &&
      (await profileFor(uid)).onboardedAt === null
    )
      fail("forbidden");
    if (epoch !== ticket) fail("session");
    if (publishing) await check(uid, ticket);
  }
  async function pin(http: ReturnType<NonNullable<TempoClient["getHttpClient"]>>) {
    const headers = new Headers(http.getHeaders());
    if (!headers.has("Authorization")) fail("session");
    headers.set("Content-Type", "application/json");
    const user = verified(
      await pinnedRequest(`${http.baseUrl}/api/auth/sessions/current`, headers)
    );
    return { user, headers };
  }
  async function transport(uid: string, ticket: number, mode: "read" | "write" = "read") {
    const http = client.getHttpClient?.();
    if (!http) return (name: string, args: Fields) => request(() => database.rpc(name, args), mode);
    const { user, headers } = await pin(http);
    if (user.id !== uid || epoch !== ticket) fail("session");
    return (name: string, args: Fields) =>
      pinnedRequest(`${http.baseUrl}/api/database/rpc/${name}`, headers, args, mode);
  }
  async function account(): Promise<Account> {
    const ticket = epoch;
    return accountFor(await current(), ticket);
  }
  async function accountFor(user: User, ticket: number): Promise<Account> {
    if (ticket !== epoch) fail("session");
    const access = await accessFor(user);
    if (access?.status !== "approved") {
      await check(user.id, ticket);
      return { user, access, profile: null, premium: false };
    }
    const [own, premium] = await Promise.all([
      profileFor(user.id, ticket),
      access.paid || transport(user.id, ticket)
        .then((invoke) => invoke("has_complimentary_premium", {}))
        .then((value) => parse(z.boolean(), value)),
    ]);
    const finalAccess = await accessFor(await check(user.id, ticket));
    if (!same(access, finalAccess)) fail("approval");
    await check(user.id, ticket);
    return { user, access, premium, profile: own };
  }
  async function restore(expectedId?: string): Promise<Session> {
    const ticket = epoch;
    try {
      let user: User;
      if (client.restoreSession) {
        const restored = verified(await request(() => client.restoreSession!()));
        if (ticket !== epoch) fail("session");
        signedOut = false;
        user = await check(restored.id, ticket);
      } else {
        user = await current();
      }
      if (expectedId !== undefined && expectedId !== user.id) fail("session");
      const value = await accountFor(user, ticket);
      if (value.access?.status !== "approved") return { status: "restricted", account: value };
      return { status: "approved", account: value, client: scoped(value.user.id, ticket) };
    } catch (error) {
      if (isFailure(error) && (error.code === "session" || error.code === "expired"))
        return { status: "signedOut" };
      throw error;
    }
  }
  async function login(run: () => Result, address?: string) {
    const ticket = ++epoch;
    googleAttempt = undefined;
    const response = await request(run, "login");
    const user = z.object({ status: z.literal("verified") }).safeParse(response).success
      ? verified(await request(() => auth.getCurrentUser()))
      : verified(response);
    if (ticket !== epoch || (address && user.email !== address)) fail("session");
    signedOut = false;
    return check(user.id, ticket);
  }
  async function startGoogle(redirectTo: string) {
    googleAttempt = undefined;
    const native = redirectTo === "tempo-rhythm://auth/callback";
    if (
      !native &&
      (!client.googleCallbacks?.includes(redirectTo) ||
        !z.url({ protocol: /^https$/ }).safeParse(redirectTo).success)
    )
      fail("forbidden");
    const callback = new URL(redirectTo);
    if (callback.username || callback.password || callback.hash) fail("forbidden");
    if (!auth.signInWithOAuth) fail("unavailable");
    const ticket = epoch;
    const result = parse(
      z.object({ url: z.url({ protocol: /^https$/ }), codeVerifier: required.optional() }),
      await request(() =>
        auth.signInWithOAuth!("google", { redirectTo, skipBrowserRedirect: true })
      )
    );
    if (ticket !== epoch || (native && !result.codeVerifier)) fail("forbidden");
    googleAttempt = { verifier: result.codeVerifier };
    return result;
  }
  async function finishGoogle(code: string, verifier?: string) {
    if (!auth.exchangeOAuthCode) fail("unavailable");
    const attempt = googleAttempt;
    googleAttempt = undefined;
    if (!attempt || attempt.verifier !== verifier) fail("forbidden");
    parse(required, code, "invalid-code");
    return login(() => auth.exchangeOAuthCode!(code, verifier));
  }
  async function signOut() {
    ++epoch;
    signedOut = true;
    googleAttempt = undefined;
    try {
      if ((await auth.signOut()).error != null) fail("unconfirmed");
    } catch {
      fail("unconfirmed");
    } finally {
      try {
        await client.clearSession?.();
      } catch {
        fail("session");
      }
    }
  }

  // Once the request is dispatched, transport loss or a failed final identity
  // check cannot prove the write did not commit. Never retry here.
  async function write<T>(
    uid: string,
    resource: string,
    ids: string[],
    ticket: number,
    send: () => Promise<T>
  ): Promise<T> {
    let value: T;
    try {
      value = await send();
    } catch (error) {
      if (isFailure(error) && error.code !== "unavailable") throw error;
      unconfirmed(uid, resource, ids);
    }
    try {
      await authorize(uid, resource, ticket, true);
    } catch {
      unconfirmed(uid, resource, ids);
    }
    return value;
  }
  // Only decode successful replies here. Transport and server rejections
  // must retain their own error codes.
  function acknowledgement<T>(uid: string, resource: string, ids: string[], decode: () => T): T {
    try {
      return decode();
    } catch {
      unconfirmed(uid, resource, ids);
    }
  }
  async function rpc<T>(
    uid: string,
    resource: string,
    name: string,
    args: Fields,
    validate: (data: unknown) => T,
    ids?: string[],
    prepare?: () => Promise<void>
  ) {
    const ticket = epoch;
    await authorize(uid, resource, ticket);
    if (prepare) {
      await prepare();
      await check(uid, ticket);
    }
    const invoke = await transport(uid, ticket, ids ? "write" : "read");
    if (ids)
      return write(uid, resource, ids, ticket, async () => {
        const reply = await invoke(name, args);
        return acknowledgement(uid, resource, ids, () => validate(reply));
      });
    const result = validate(await invoke(name, args));
    await authorize(uid, resource, ticket, true);
    return result;
  }
  async function list<K extends Resource>(uid: string, table: K): Promise<Row<K>[]> {
    if (!Object.hasOwn(readable, table)) fail("validation");
    const ticket = epoch;
    await authorize(uid, table, ticket);
    const schema = readable[table];
    const allowed = new Set((common + columns(schema)).split(","));
    const result: Row<K>[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = ownRows(
        await request(() => {
          let query = from(table)
            .select(common + columns(schema))
            .eq("user_id", uid)
            .is("deleted_at", null);
          if (cursor) query = query.gt("id", cursor);
          return query.order("id", { ascending: true }).limit(100);
        }),
        uid
      );
      if (page.length > 100) fail("validation");
      for (const row of page) {
        if (Object.keys(row).some((key) => !allowed.has(key))) fail("validation");
        const meta = parse(rowMeta, row);
        if (cursor && cursor >= meta.id) fail("validation");
        cursor = meta.id;
        const fields = decode(schema, row);
        if (!checkFields(table, fields)) fail("validation");
        result.push({
          ...fields,
          _id: meta.id,
          createdAt: meta.created_at,
          updatedAt: meta.updated_at,
        } as Row<K>);
      }
      if (page.length < 100) break;
      await check(uid, ticket);
    }
    await authorize(uid, table, ticket, true);
    return result;
  }
  async function reconcile(uid: string, table: Writable, fields: Fields, key: string) {
    const schema = readable[table];
    const rows = ownRows(
      await request(() =>
        from(table)
          .select(common + columns(schema))
          .eq("user_id", uid)
          .eq("id", key)
          .is("deleted_at", null)
      ),
      uid
    );
    // Concurrent first opens of a daily or weekly page have different draft
    // IDs. Resolve the unique live winner without overwriting its Markdown.
    if (
      !rows.length &&
      table === "notes" &&
      (fields.page_type === "daily" || fields.page_type === "weekly")
    ) {
      const winners = ownRows(
        await request(() =>
          from(table)
            .select(common + columns(schema))
            .eq("user_id", uid)
            .eq("page_type", String(fields.page_type))
            .eq("date", String(fields.date))
            .is("deleted_at", null)
        ),
        uid
      );
      if (
        winners.length === 1 &&
        winners[0]?.page_type === fields.page_type &&
        winners[0]?.date === fields.date
      ) {
        decode(schema, winners[0]);
        return parse(rowMeta, winners[0]).id;
      }
    }
    if (rows.length !== 1 || rows[0]?.id !== key || rows[0].deleted_at !== null) fail("conflict");
    const row = rows[0];
    parse(rowMeta, row);
    decode(schema, row);
    // Compare only the supplied fields. Optional omissions have database defaults.
    // With a day the database works out due_at itself.
    const given = Object.entries(fields).filter(([name]) => !(name === "due_at" && fields.due_on != null));
    if (!given.every(([name, value]) => same(row[name], value))) fail("conflict");
    return key;
  }
  async function save(uid: string, table: Writable, input: unknown, key?: string, version?: number) {
    if (!Object.hasOwn(writable, table) || (key !== undefined && table === "focus_blocks"))
      fail("validation");
    const schema = writable[table];
    const generated = table === "goals" || table === "user_preferences";
    const patch = key !== undefined;
    const validator = patch
      ? (table === "flow_items" ? writable.flow_items.omit({ kind: true }) : schema).partial()
      : generated
        ? schema
        : schema.extend({ id });
    const parsed: Fields = parse(validator, input);
    const { id: insertId, ...data } = parsed;
    const expected = patch ? parse(id, key) : generated ? undefined : parse(id, insertId);
    const fields = encode(data);
    if (!patch && table === "nags") {
      const { phrases } = parse(writable.nags, data);
      if (phrases?.some((p) => !/^phr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(p.id))) fail("validation");
    }
    if ((patch && !Object.keys(fields).length) || !checkFields(table, data, patch))
      fail("validation");
    if (version !== undefined) {
      if (!patch || table !== "tasks" || !Array.isArray(fields.checklist) || Object.keys(fields).length !== 1)
        fail("validation");
      parse(ms, version);
    }
    const ticket = epoch;
    await authorize(uid, table, ticket);
    const values = { ...fields };
    if (table !== "user_preferences") {
      values.updated_at = version === undefined ? Date.now() : Math.max(Date.now(), version + 1);
      if (!patch) values.created_at = values.updated_at;
    }
    if (table === "tasks" && fields.status !== undefined) {
      values.completed_at =
        fields.status === "done" ? (fields.completed_at ?? values.updated_at) : null;
    }
    const ids = expected ? [expected] : [];
    return write(uid, table, ids, ticket, async () => {
      let result: unknown;
      try {
        if (
          expected &&
          (table === "day_plans" ||
            (table === "tasks" && ("parent_task_id" in fields || "project_id" in fields)))
        ) {
          const invoke = await transport(uid, ticket, "write");
          const saved = await invoke("flow_save_linked", {
            p_resource: table,
            p_id: expected,
            p_patch: patch,
            p_fields: fields,
          });
          if (saved !== expected) unconfirmed(uid, table, ids);
          return expected;
        }
        result = await request(() => {
          const builder = from(table);
          if (key === undefined)
            return builder.insert({ ...values, user_id: uid, ...(expected ? { id: expected } : {}) }).select("id,user_id");
          let query = builder.update(values).eq("user_id", uid).eq("id", key).is("deleted_at", null);
          if (version !== undefined) query = query.eq("updated_at", String(version));
          return query.select("id,user_id");
        }, "write");
      } catch (error) {
        if (!patch && expected && isFailure(error) && error.code === "conflict")
          return reconcile(uid, table, fields, expected);
        throw error;
      }
      if (patch && Array.isArray(result) && result.length === 0) fail(version === undefined ? "missing" : "stale");
      const ack = z.tuple([z.strictObject({ id, user_id: z.literal(uid) })]).safeParse(result);
      if (!ack.success || (expected && ack.data[0].id !== expected)) unconfirmed(uid, table, ids);
      if (!expected) ids.push(ack.data[0].id);
      return ack.data[0].id;
    });
  }
  async function updateProfile(uid: string, patch: Partial<Profile>): Promise<Profile> {
    const fields = encode(parse(profile.partial(), patch));
    if (!Object.keys(fields).length) fail("validation");
    const ticket = epoch;
    await authorize(uid, "profiles", ticket);
    await profileFor(uid, ticket);
    return write(uid, "profiles", [], ticket, async () => {
      const reply = await request(
        () =>
          from("profiles")
            .update({ ...fields, updated_at: Date.now() })
            .eq("user_id", uid)
            .select(profileColumns),
        "write"
      );
      return acknowledgement(uid, "profiles", [], () =>
        decode(profile, single(ownRows(reply, uid)))
      );
    });
  }
  async function addPlan(uid: string, rows: PlanRow[]) {
    const accepted = parse(z.array(planRow).min(1).max(100), rows);
    const ids = accepted.map((row) => row.id);
    if (new Set(ids).size !== ids.length) fail("conflict");
    return rpc(
      uid,
      "tasks",
      "flow_add_plan",
      { p_rows: accepted.map(encode) },
      (value) => {
        if (!same(value, ids)) unconfirmed(uid, "tasks", ids);
        return ids;
      },
      ids
    );
  }
  // A wall-clock time in a daylight-saving gap normalizes to another hour
  // in Date. Compare the instant back to the requested date and minute.
  async function validateSchedule(uid: string, action: TimeBlockAction) {
    if (action.action !== "create" && action.action !== "edit") return;
    async function lookup(
      table: "time_blocks" | "day_plans" | "user_preferences",
      field: string,
      filter?: [string, string]
    ) {
      const rows = ownRows(
        await request(() => {
          let query = from(table)
            .select(`user_id,deleted_at,${field}`)
            .eq("user_id", uid)
            .is("deleted_at", null);
          if (filter) query = query.eq(...filter);
          return query;
        }),
        uid
      );
      if (!rows.length) return null;
      const row = single(rows);
      if (row.deleted_at !== null || !Object.hasOwn(row, field)) fail("validation");
      return row[field];
    }
    const day =
      action.action === "create"
        ? action.localDate
        : await lookup("time_blocks", "local_date", ["id", action.id]);
    if (!day) fail("missing");
    const date = parse(z.iso.date(), day);
    const zone =
      (await lookup("day_plans", "timezone", ["local_date", date])) ??
      (await lookup("user_preferences", "time_zone")) ??
      Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timeZone = parse(writable.user_preferences.shape.timeZone.unwrap(), zone);
    const instant = new Date(action.startsAtMs);
    if (!Number.isFinite(instant.getTime()) || action.startsAtMs % 60000 !== 0) fail("validation");
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(instant)
        .map(({ type, value }) => [type, value])
    );
    if (
      date !== `${parts.year}-${parts.month}-${parts.day}` ||
      action.startMinute !== Number(parts.hour) * 60 + Number(parts.minute)
    )
      fail("validation");
  }
  async function writeTimeBlock(uid: string, input: TimeBlockAction) {
    const action = parse(blockAction, input);
    const args = Object.fromEntries(
      Object.entries(encode(action)).map(([name, value]) => [
        name === "version" ? "p_expected_updated_at" : `p_${name}`,
        value,
      ])
    );
    return rpc(
      uid,
      "time_blocks",
      action.action === "create" || action.action === "edit"
        ? "flow_write_time_block"
        : "write_time_block",
      args,
      (value) => {
        if (value !== action.id) unconfirmed(uid, "time_blocks", [action.id]);
        return action.id;
      },
      [action.id],
      action.action === "create" || action.action === "edit"
        ? () => validateSchedule(uid, action)
        : undefined
    );
  }
  const backend = {
    current,
    account,
    restore,
    updateProfile,
    signOut,
    startGoogle,
    finishGoogle,
    async requestCode(address: string): Promise<void> {
      const normalized = parse(email, address, "invalid-email");
      const data = await request(() => auth.signInWithOtp({ email: normalized }));
      parse(
        z.union([
          z.object({ success: z.literal(true) }),
          z.object({ status: z.literal("requested") }),
        ]),
        data
      );
    },
    async verifyCode(address: string, code: string) {
      const normalized = parse(email, address, "invalid-email");
      const otp = parse(z.string().regex(/^\d{6}$/), code, "invalid-code");
      return login(() => auth.verifyOtp({ email: normalized, otp }), normalized);
    },
    async googleIdToken(idToken: string) {
      if (!auth.signInWithIdToken) fail("unavailable");
      const token = parse(required, idToken);
      return login(() => auth.signInWithIdToken!({ provider: "google", token }));
    },
    list,
    async recentlyRemovedPages(uid: string) {
      const ticket = epoch;
      await authorize(uid, "notes", ticket);
      const cutoff = Date.now() - 300_000;
      const schema = z.strictObject({ id, user_id: id, title: required, deleted_at: ms });
      const result = [];
      let cursor: string | undefined;
      for (;;) {
        const page = ownRows(await request(() => {
          let query = from("notes").select("id,user_id,title,deleted_at")
            .eq("user_id", uid).gt("deleted_at", String(cutoff));
          if (cursor) query = query.gt("id", cursor);
          return query.order("id", { ascending: true }).limit(100);
        }), uid);
        if (page.length > 100) fail("validation");
        for (const raw of page) {
          const note = parse(schema, raw);
          if ((cursor && cursor >= note.id) || note.deleted_at <= cutoff) fail("validation");
          cursor = note.id;
          result.push({ id: note.id, title: note.title, at: note.deleted_at });
        }
        if (page.length < 100) break;
        await check(uid, ticket);
      }
      await authorize(uid, "notes", ticket, true);
      return result.sort((a, b) => b.at - a.at);
    },
    addPlan,
    writeTimeBlock,
    create<K extends Writable>(uid: string, table: K, fields: Create<K>) {
      return save(uid, table, fields);
    },
    async update<K extends Editable>(uid: string, table: K, key: string, patch: Patch<K>, version?: number) {
      return save(uid, table, patch, parse(id, key), version);
    },
    async archive(
      uid: string,
      resource: Archivable,
      key: string,
      restore: boolean,
      archivedAt?: number
    ) {
      const args = {
        p_resource: parse(archivable, resource),
        p_id: parse(id, key),
        p_restore: parse(z.boolean(), restore),
        ...(restore ? { p_archived_at: parse(ms, archivedAt) } : {}),
      };
      return rpc(uid, resource, "flow_archive", args, (value) => parse(ms, value), [key]);
    },
    async markNotificationRead(uid: string, notificationId: string) {
      const notification_id = parse(id, notificationId);
      return rpc(
        uid,
        "notifications",
        "mark_notification_read",
        { notification_id },
        (value) => parse(ms.min(0).max(1), value),
        [notification_id]
      );
    },
    markAllNotificationsRead(uid: string) {
      return rpc(
        uid,
        "notifications",
        "mark_all_notifications_read",
        {},
        (value) => parse(ms.nonnegative(), value),
        []
      );
    },
    connectionStatus(uid: string) {
      return rpc(uid, "connections", "flow_connection_status", {}, (value) =>
        parse(connection.nullable(), value)
      );
    },
    approvals(uid: string) {
      return rpc(uid, "approvals", "flow_approvals", {}, (value) => {
        const rows = parse(z.array(approval), value);
        if (rows.some((r) => r.id === uid) || new Set(rows.map((r) => r.id)).size !== rows.length)
          fail("validation");
        return rows;
      });
    },
    async decideApproval(uid: string, target: string, status: "approved" | "revoked") {
      if (target === uid) fail("forbidden");
      const args = {
        p_id: parse(id, target),
        p_status: parse(z.enum(["approved", "revoked"]), status),
      };
      return rpc(
        uid,
        "approvals",
        "flow_decide_approval",
        args,
        (value) => {
          if (value !== target) unconfirmed(uid, "approvals", [target]);
          return target;
        },
        [target]
      );
    },
    // Setup and consent are absent. Do not even issue an identity request.
    async coachReply(
      _uid: string,
      _input: {
        requestId: string;
        conversationId?: string;
        text: string;
        locale: "en" | "he";
        dial: number;
      }
    ): Promise<{ conversationId: string; message: Row<"messages">; proposal?: Proposal }> {
      fail("unavailable");
    },
    async voiceAvailability(
      _uid: string,
      _locale: "en" | "he",
      _platform: "web" | "ios" | "android"
    ): Promise<{
      available: boolean;
      reason?: "setup" | "unsupported" | "permission" | "privacy";
    }> {
      return { available: false, reason: "setup" };
    },
    async startVoice(
      _uid: string,
      _locale: "en" | "he",
      _permission: boolean
    ): Promise<{ sessionId: string; expiresAt: number }> {
      fail("unavailable");
    },
    async stopVoice(_uid: string, _sessionId: string): Promise<void> {
      fail("unavailable");
    },
  };
  // A restored data client cannot outlive its session, even if the next
  // login happens to be for the same email address.
  function scoped(owner: string, ticket: number): DataClient {
    function bind<A extends unknown[], R>(operation: (uid: string, ...args: A) => Promise<R>) {
      return async (uid: string, ...args: A): Promise<R> => {
        if (epoch !== ticket) fail("session");
        if (owner !== uid) fail("forbidden");
        return operation(uid, ...args);
      };
    }
    return {
      list: bind(backend.list),
      recentlyRemovedPages: bind(backend.recentlyRemovedPages),
      create: bind(backend.create),
      update: bind(backend.update),
      updateProfile: bind(backend.updateProfile),
      archive: bind(backend.archive),
      addPlan: bind(backend.addPlan),
      writeTimeBlock: bind(backend.writeTimeBlock),
      markNotificationRead: bind(backend.markNotificationRead),
      markAllNotificationsRead: bind(backend.markAllNotificationsRead),
      connectionStatus: bind(backend.connectionStatus),
      approvals: bind(backend.approvals),
      decideApproval: bind(backend.decideApproval),
      coachReply: bind(backend.coachReply),
      voiceAvailability: bind(backend.voiceAvailability),
      startVoice: bind(backend.startVoice),
      stopVoice: bind(backend.stopVoice),
    };
  }
  return backend;
}
export type TempoBackend = ReturnType<typeof createTempoBackend>;
export type DataClient = Pick<
  TempoBackend,
  | "list"
  | "recentlyRemovedPages"
  | "create"
  | "update"
  | "archive"
  | "updateProfile"
  | "addPlan"
  | "writeTimeBlock"
  | "markNotificationRead"
  | "markAllNotificationsRead"
  | "connectionStatus"
  | "approvals"
  | "decideApproval"
  | "coachReply"
  | "voiceAvailability"
  | "startVoice"
  | "stopVoice"
>;
