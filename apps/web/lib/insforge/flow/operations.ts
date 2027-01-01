import { resolveTime, retryTime, type Check } from "../../calendar/overlap";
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
import { readStop } from "../../ai/stops";
import { undoWindow } from "./practice";

// Callers without a persistent draft ID can retry with the same definition object.
const dashboardCreates = new WeakMap<object, string>();
/** The person whose workspace this page shows. It stays after a sign-out, until the next person is let in. */
let shown: string | undefined;
export function showPerson(id: string) {
  shown = id;
}
export const openPerson = () => shown;
/** Names the person an action belongs to. The server refuses it for anybody else. Read it when the action starts. */
export const personHeader = (person?: string): Record<string, string> => (person ? { "x-tempo-person": person } : {});
/** What is left of an action stops when another person was let in since its tap. */
export function stillOpen(person?: string) {
  if (person !== shown) fail("session");
}
let asked: string | undefined;
let checking = false;
/** A tap, or Enter. What it sends may ask again; what a screen repeats by itself may not. */
export const tapped = () => { asked = undefined; };
/** The server has said who is signed in. */
export const checkDone = () => { checking = false; };
/** A refusal can mean that somebody else is signed in now. Auth.tsx hears this and asks: one question at a time, and one for each tap. */
export function checkRefusal(status: number, person?: string, help?: unknown) {
  if (status !== 403 || !person || typeof window === "undefined") return;
  // The form can be gone in a moment, so Auth.tsx shows the fixed help line above every screen.
  if (typeof help === "string") window.dispatchEvent?.(new CustomEvent("tempo:refused-help", { detail: help }));
  if (checking || asked === person) return;
  asked = person;
  checking = true;
  window.dispatchEvent?.(new Event("tempo:insforge-session-changed"));
}

/** One call to POST /api/flow/<area>. Throws a FailureCode, so `run` in ui.tsx can show it. */
export async function callFlow<T = Record<string, unknown>>(
  area: FlowArea,
  op: string,
  input: Record<string, unknown> = {},
  send: typeof fetch = fetch,
  onTimeChoice?: (at: number) => void,
  person = openPerson(),
  tempoOnce = false
): Promise<T> {
  stillOpen(person);
  const draft = input.definition;
  if (area === "dashboards" && op === "save" && !input.id && draft && typeof draft === "object") {
    const requestId = typeof input.requestId === "string" ? input.requestId : dashboardCreates.get(draft) ?? uuid();
    dashboardCreates.set(draft, requestId);
    input = { ...input, requestId };
  }
  const response = await send(`/api/flow/${area}`, {
    method: "POST",
    headers: {
      "content-type": "application/json", "x-tempo-session": "1", ...personHeader(person),
      ...(tempoOnce && { "x-tempo-once": "1" }),
    },
    body: JSON.stringify({ ...input, op }),
  }).catch(() => fail("unavailable"));
  const data: unknown = await response.json().catch(() => null);
  const label = response.headers?.get("x-tempo-answer");
  if (response.ok && label && typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("tempo-answer", { detail: decodeURIComponent(label) }));
  if (response.ok && data && typeof data === "object") {
    // Only the scheduling transactions can ask for a decision. Their SQL
    // exception handler rolls back the entire attempt before this response.
    if ("overlap" in data && data.overlap &&
        (op === "proposals.accept" || (area === "today" &&
          ["move", "block_from_task", "accept_repaired_block", "repeat_events"].includes(op)))) {
      const result = data as Check;
      const next = await resolveTime(result, reviewTime(person));
      if (next !== null) onTimeChoice?.(next);
      const action = next !== null && op === "accept_repaired_block" ? "proposals.accept" : op;
      return callFlow<T>(area, action, retryTime(op, input, result, next), send, onTimeChoice, person, tempoOnce);
    }
    return data as T;
  }
  // The server found words of danger in what it refused (lib/server/help-door.ts). WritingContacts shows the numbers.
  if (data && typeof data === "object" && "help" in data && typeof document !== "undefined")
    document.dispatchEvent(new Event("tempo:help-asked"));
  const code = data && typeof data === "object" && "error" in data ? data.error : null;
  if (!tempoOnce && code === "own_key" && typeof window !== "undefined") {
    const { message, stop } = data as { message: string; stop?: unknown };
    const retry = await new Promise<boolean>(done => {
      const event = new CustomEvent("tempo-key-failure", { cancelable: true, detail: { message, stop: readStop(stop), done } });
      if (window.dispatchEvent(event)) done(false);
    });
    if (retry) return callFlow<T>(area, op, input, send, onTimeChoice, person, true);
  }
  const stop = data && typeof data === "object" && "stop" in data ? readStop(data.stop) : undefined;
  if (stop && code !== "own_key" && typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("tempo-stopped", { detail: { message: String((data as { message?: unknown }).message ?? ""), stop } }));
  if (code === "session") checkRefusal(response.status, person, (data as { help?: unknown }).help);
  return fail(failureCodes.find((known) => known === (code as FailureCode)) ?? "unavailable");
}

const reviewTime = (person = openPerson()) => (input: Record<string, unknown>) =>
  callFlow<Check>("today", "check_time", input, undefined, undefined, person);

// Direct SDK writes need a preview. The database checks again in the write transaction.
export async function checkTime(key: string, start: number, end: number) {
  const review = reviewTime();
  return (await resolveTime(await review({ key, start, end }), review)) ?? start;
}

export async function checkDays(key: string, firstDay: string, lastDay: string) {
  const review = reviewTime();
  return resolveTime(await review({ key, firstDay, lastDay }), review);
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
