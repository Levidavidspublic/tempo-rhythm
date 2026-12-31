import {
  type Archivable,
  type Backend,
  type Creatable,
  type FailureCode,
  type Fields,
  type FlowArea,
  fail,
  failureCodes,
  type Input,
  type Row,
  reason,
  uuid,
  type Writable,
} from "./contract";
import { undoWindow } from "./practice";

// Callers without a persistent draft ID can retry with the same definition object.
const dashboardCreates = new WeakMap<object, string>();

/** One call to POST /api/flow/<area>. Throws a FailureCode, so `run` in ui.tsx can show it. */
export async function callFlow<T = Record<string, unknown>>(
  area: FlowArea,
  op: string,
  input: Record<string, unknown> = {},
  send: typeof fetch = fetch,
  tempoOnce = false
): Promise<T> {
  const draft = input.definition;
  if (area === "dashboards" && op === "save" && !input.id && draft && typeof draft === "object") {
    const requestId = typeof input.requestId === "string" ? input.requestId : dashboardCreates.get(draft) ?? uuid();
    dashboardCreates.set(draft, requestId);
    input = { ...input, requestId };
  }
  const response = await send(`/api/flow/${area}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", ...(tempoOnce && { "x-tempo-once": "1" }) },
    body: JSON.stringify({ ...input, op }),
  }).catch(() => fail("unavailable"));
  const data: unknown = await response.json().catch(() => null);
  const label = response.headers?.get("x-tempo-answer");
  if (response.ok && label && typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("tempo-answer", { detail: decodeURIComponent(label) }));
  if (response.ok && data && typeof data === "object") return data as T;
  const code = data && typeof data === "object" && "error" in data ? data.error : null;
  if (!tempoOnce && code === "own_key" && typeof window !== "undefined") {
    const message = (data as { message: string }).message;
    const retry = await new Promise<boolean>(done => {
      const event = new CustomEvent("tempo-key-failure", { cancelable: true, detail: { message, done } });
      if (window.dispatchEvent(event)) done(false);
    });
    if (retry) return callFlow<T>(area, op, input, send, true);
  }
  return fail(failureCodes.find((known) => known === (code as FailureCode)) ?? "unavailable");
}

export type Undo = { id: string; removed?: Archivable; message: string; expiresAt: number; restore: () => Promise<unknown> };
export function operations(client: Backend, uid: string, remember: (item: Undo) => void) {
  async function remove(key: Archivable, id: string) {
    const at = await client.archive(uid, key, id, false);
    remember({
      id,
      removed: key,
      message: key === "tasks" ? "Task removed" : key === "notes" ? "Page removed" : "Removed from " + key.replaceAll("_", " "),
      expiresAt: at + undoWindow,
      restore: () => client.archive(uid, key, id, true, at),
    });
  }
  async function create<K extends Creatable>(key: K, fields: Fields[K], id: string = uuid()) {
    const generated = key === "goals" || key === "user_preferences";
    try {
      return await client.create(uid, key, (generated ? fields : { ...fields, id }) as Input<K>);
    } catch (error) {
      if (reason(error) !== "unconfirmed") throw error;
      // Check only this session's rows, never retry a generated ID or accept a partial match.
      if (!generated) {
        const match = await client.list(uid, key).then(
          (rows) => rows.find((row) => row._id === id),
          () => null
        );
        if (
          match &&
          Object.entries(fields).every(
            ([k, v]) => JSON.stringify(Reflect.get(match, k)) === JSON.stringify(v)
          )
        )
          return id;
      }
      throw error;
    }
  }
  async function update<K extends Writable>(key: K, id: string, patch: Partial<Fields[K]>) {
    return client.update(uid, key, id, patch);
  }
  async function tick(row: Row<"tasks">) {
    const status = row.status === "done" ? "todo" : "done";
    const completedAt = status === "done" ? Date.now() : null;
    await update("tasks", row._id, { status, completedAt });
    // The write committed. A failed confirmation only makes Undo unsafe.
    let current: Row<"tasks"> | undefined;
    try {
      current = (await client.list(uid, "tasks")).find((r) => r._id === row._id);
    } catch {
      return;
    }
    if (!current || current.status !== status || current.completedAt !== completedAt) return;
    remember({
      id: row._id,
      message: status === "done" ? "Task completed" : "Task reopened",
      expiresAt: Date.now() + undoWindow,
      restore: async () => {
        const latest = (await client.list(uid, "tasks")).find((r) => r._id === row._id);
        if (!latest || latest.updatedAt !== current.updatedAt) fail("stale");
        return update("tasks", row._id, {
          status: row.status,
          completedAt: row.completedAt ?? null,
        });
      },
    });
  }
  return { create, update, remove, tick };
}
