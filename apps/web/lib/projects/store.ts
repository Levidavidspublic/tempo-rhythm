import { fail, type Row } from "@/lib/insforge/flow/contract";
import getInsforgeClient from "@/lib/insforge/client";
import type { Extra } from "./board";

type Task = Row<"tasks">;
type Note = Row<"notes">;

export type TaskSave = {
  status?: Task["status"];
  doOn?: string | null;
  dueAt?: number | null;
  waitingFor?: string | null;
  completedAt?: number | null;
};
export type NoteSave = { restingAt?: number | null };

type TaskHold = Extra & {
  status: Task["status"];
  dueAt: number | null;
  updatedAt: number;
  userId: string;
};
type NoteHold = { restingAt: number | null; updatedAt: number; userId: string };

const tasks = new Map<string, TaskHold>();
const notes = new Map<string, NoteHold>();

export const memoryStore = {
  reset() {
    tasks.clear();
    notes.clear();
  },
  task(id: string, patch?: Partial<TaskHold>) {
    if (patch) tasks.set(id, { status: "todo", dueAt: null, updatedAt: 1, userId: "", doOn: null, waitingFor: null, ...tasks.get(id), ...patch });
    return tasks.get(id);
  },
  note(id: string, patch?: Partial<NoteHold>) {
    if (patch) notes.set(id, { restingAt: null, updatedAt: 1, userId: "", ...notes.get(id), ...patch });
    return notes.get(id);
  },
  live(uid: string) {
    return memoryLive(uid);
  },
};

function memoryLive(uid: string) {
  return {
    async tasks() {
      return [...tasks.entries()]
        .filter(([, row]) => !row.userId || row.userId === uid)
        .map(([id, row]) => ({ id, ...row }));
    },
    async notes() {
      return [...notes.entries()]
        .filter(([, row]) => !row.userId || row.userId === uid)
        .map(([id, row]) => ({ id, ...row }));
    },
    async saveTask(id: string, version: number, patch: TaskSave) {
      const row = tasks.get(id);
      if (!row || row.userId !== uid) fail("missing");
      if (row.updatedAt !== version) fail("stale");
      const next = {
        ...row,
        ...patch,
        updatedAt: version + 1,
        completedAt: patch.status === "done" ? (patch.completedAt ?? Date.now()) : patch.status ? null : undefined,
      };
      tasks.set(id, next);
      return next;
    },
    async saveNote(id: string, version: number, patch: NoteSave) {
      const row = notes.get(id);
      if (!row || row.userId !== uid) fail("missing");
      if (row.updatedAt !== version) fail("stale");
      const next = { ...row, ...patch, updatedAt: version + 1 };
      notes.set(id, next);
      return next;
    },
  };
}

type Live = ReturnType<typeof memoryLive>;

function sdk() {
  const client = getInsforgeClient();
  return client?.database ?? null;
}

export function liveStore(uid: string, mock: boolean): Live {
  if (mock || !sdk()) return memoryLive(uid);
  const db = sdk()!;
  return {
    async tasks() {
      const { data, error } = await db
        .from("tasks")
        .select("id,status,due_at,do_on,waiting_for,updated_at")
        .eq("user_id", uid)
        .is("deleted_at", null);
      if (error) fail("unavailable");
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        userId: uid,
      }));
    },
    async notes() {
      const { data, error } = await db
        .from("notes")
        .select("id,resting_at,updated_at")
        .eq("user_id", uid)
        .eq("page_type", "project")
        .is("deleted_at", null);
      if (error) fail("unavailable");
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        restingAt: row.resting_at == null ? null : Number(row.resting_at),
        updatedAt: Number(row.updated_at),
        userId: uid,
      }));
    },
    async saveTask(id: string, version: number, patch: TaskSave) {
      const stamp = Math.max(Date.now(), version + 1);
      const body: Record<string, unknown> = { updated_at: stamp };
      if (patch.status !== undefined) {
        body.status = patch.status;
        body.completed_at = patch.status === "done" ? (patch.completedAt ?? stamp) : null;
      }
      if (patch.doOn !== undefined) body.do_on = patch.doOn;
      if (patch.dueAt !== undefined) body.due_at = patch.dueAt;
      if (patch.waitingFor !== undefined) body.waiting_for = patch.waitingFor;
      const { data, error } = await db
        .from("tasks")
        .update(body)
        .eq("id", id)
        .eq("user_id", uid)
        .eq("updated_at", version)
        .is("deleted_at", null)
        .select("id,status,due_at,do_on,waiting_for,updated_at,completed_at");
      if (error) fail("unavailable");
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        const again = await db.from("tasks").select("id").eq("id", id).eq("user_id", uid).is("deleted_at", null);
        fail(again.data && (again.data as unknown[]).length ? "stale" : "missing");
      }
      const row = rows[0];
      return {
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        completedAt: row.completed_at == null ? null : Number(row.completed_at),
        userId: uid,
      };
    },
    async saveNote(id: string, version: number, patch: NoteSave) {
      const stamp = Math.max(Date.now(), version + 1);
      const { data, error } = await db
        .from("notes")
        .update({ resting_at: patch.restingAt ?? null, updated_at: stamp })
        .eq("id", id)
        .eq("user_id", uid)
        .eq("updated_at", version)
        .is("deleted_at", null)
        .select("id,resting_at,updated_at");
      if (error) fail("unavailable");
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        const again = await db.from("notes").select("id").eq("id", id).eq("user_id", uid).is("deleted_at", null);
        fail(again.data && (again.data as unknown[]).length ? "stale" : "missing");
      }
      return {
        restingAt: rows[0].resting_at == null ? null : Number(rows[0].resting_at),
        updatedAt: Number(rows[0].updated_at),
        userId: uid,
      };
    },
  };
}

export async function saveTask(live: Live, id: string, version: number, patch: TaskSave) {
  return live.saveTask(id, version, patch);
}
export async function saveNote(live: Live, id: string, version: number, patch: NoteSave) {
  return live.saveNote(id, version, patch);
}

/** What the practice screen can read while it draws, without waiting for an effect. */
export function mockSnapshot() {
  const extras: Record<string, Extra> = {};
  const versions: Record<string, number> = {};
  for (const [id, row] of tasks) {
    extras[id] = { doOn: row.doOn ?? null, waitingFor: row.waitingFor ?? null };
    versions[id] = row.updatedAt;
  }
  const resting: Record<string, number | null> = {};
  const noteVersions: Record<string, number> = {};
  for (const [id, row] of notes) {
    resting[id] = row.restingAt;
    noteVersions[id] = row.updatedAt;
  }
  return { extras, versions, resting, noteVersions };
}

export async function loadExtras(uid: string, mock: boolean) {
  const live = liveStore(uid, mock);
  const [taskRows, noteRows] = await Promise.all([live.tasks(), live.notes()]);
  const extras: Record<string, Extra> = {};
  const versions: Record<string, number> = {};
  for (const row of taskRows) {
    extras[row.id] = { doOn: row.doOn ?? null, waitingFor: row.waitingFor ?? null };
    versions[row.id] = row.updatedAt;
  }
  const resting: Record<string, number | null> = {};
  const noteVersions: Record<string, number> = {};
  for (const row of noteRows) {
    resting[row.id] = row.restingAt;
    noteVersions[row.id] = row.updatedAt;
  }
  return { extras, versions, resting, noteVersions, live };
}

export type { Note };
