import { fail, type Row } from "@/lib/insforge/flow/contract";
import getInsforgeClient from "@/lib/insforge/client";
import type { Extra } from "./board";

type Task = Row<"tasks">;
type Note = Row<"notes">;

export type TaskSave = {
  status?: Task["status"];
  title?: string;
  doOn?: string | null;
  dueAt?: number | null;
  waitingFor?: string | null;
  completedAt?: number | null;
};
export type TaskCreate = {
  id: string;
  title: string;
  doOn?: string | null;
  projectId?: string | null;
  projectName?: string | null;
};

/** The version that belongs to the task as it is shown. */
export function shownVersion(shown: number, _cached?: number) {
  return shown;
}
export type NoteSave = { restingAt?: number | null };

type TaskHold = Extra & {
  title: string;
  status: Task["status"];
  dueAt: number | null;
  projectId: string | null;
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
    if (patch) tasks.set(id, { title: "", projectId: null, status: "todo", dueAt: null, updatedAt: 1, userId: "", doOn: null, waitingFor: null, ...tasks.get(id), ...patch });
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
    async task(id: string) {
      const row = tasks.get(id);
      if (!row || (row.userId && row.userId !== uid)) return null;
      return { id, ...row };
    },
    async notes() {
      return [...notes.entries()]
        .filter(([, row]) => !row.userId || row.userId === uid)
        .map(([id, row]) => ({ id, ...row }));
    },
    async createTask(input: TaskCreate) {
      const existing = tasks.get(input.id);
      if (existing) {
        if (existing.userId !== uid) fail("missing");
        return { id: input.id, ...existing };
      }
      const row = {
        title: input.title,
        projectId: input.projectId ?? null,
        status: "todo" as const,
        dueAt: null,
        updatedAt: 1,
        userId: uid,
        doOn: input.doOn ?? null,
        waitingFor: null,
      };
      tasks.set(input.id, row);
      return { id: input.id, ...row };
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
        .select("id,title,status,due_at,do_on,waiting_for,updated_at,project_id")
        .eq("user_id", uid)
        .is("deleted_at", null);
      if (error) fail("unavailable");
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        title: String(row.title ?? ""),
        projectId: (row.project_id as string | null) ?? null,
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        userId: uid,
      }));
    },
    async task(id: string) {
      const { data, error } = await db
        .from("tasks")
        .select("id,title,status,due_at,do_on,waiting_for,updated_at,project_id")
        .eq("id", id)
        .eq("user_id", uid)
        .is("deleted_at", null);
      if (error) fail("unavailable");
      const row = ((data ?? []) as Record<string, unknown>[])[0];
      if (!row) return null;
      return {
        id: String(row.id),
        title: String(row.title ?? ""),
        projectId: (row.project_id as string | null) ?? null,
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        userId: uid,
      };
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
    async createTask(input: TaskCreate) {
      const stamp = Date.now();
      const { data, error } = await db
        .from("tasks")
        .insert({
          id: input.id,
          user_id: uid,
          title: input.title,
          status: "todo",
          priority: "medium",
          do_on: input.doOn ?? null,
          due_at: null,
          project_id: input.projectId ?? null,
          project_name: input.projectName ?? null,
          created_at: stamp,
          updated_at: stamp,
        })
        .select("id,title,status,due_at,do_on,waiting_for,updated_at,project_id");
      if (error || !(data as unknown[] | null)?.length) {
        const again = await db
          .from("tasks")
          .select("id,status,due_at,do_on,waiting_for,updated_at,title,project_id")
          .eq("id", input.id)
          .eq("user_id", uid)
          .is("deleted_at", null);
        const row = ((again.data ?? []) as Record<string, unknown>[])[0];
        if (row)
          return {
            id: input.id,
            title: String(row.title ?? ""),
            projectId: (row.project_id as string | null) ?? null,
            status: row.status as Task["status"],
            dueAt: (row.due_at as number | null) ?? null,
            doOn: (row.do_on as string | null) ?? null,
            waitingFor: (row.waiting_for as string | null) ?? null,
            updatedAt: Number(row.updated_at),
            userId: uid,
          };
        fail("unavailable");
      }
      const row = (data as Record<string, unknown>[])[0];
      return {
        id: input.id,
        title: String(row.title ?? input.title),
        projectId: (row.project_id as string | null) ?? input.projectId ?? null,
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        userId: uid,
      };
    },
    async saveTask(id: string, version: number, patch: TaskSave) {
      const stamp = Math.max(Date.now(), version + 1);
      const body: Record<string, unknown> = { updated_at: stamp };
      if (patch.status !== undefined) {
        body.status = patch.status;
        body.completed_at = patch.status === "done" ? (patch.completedAt ?? stamp) : null;
      }
      if (patch.title !== undefined) body.title = patch.title;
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
        .select("id,title,status,due_at,do_on,waiting_for,updated_at,completed_at,project_id");
      if (error) fail("unavailable");
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        const again = await db.from("tasks").select("id").eq("id", id).eq("user_id", uid).is("deleted_at", null);
        fail(again.data && (again.data as unknown[]).length ? "stale" : "missing");
      }
      const row = rows[0];
      return {
        title: String(row.title ?? ""),
        projectId: (row.project_id as string | null) ?? null,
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
export async function createTask(live: Live, input: TaskCreate) {
  return live.createTask(input);
}
export async function readTask(live: Live, id: string) {
  const row = await live.task(id);
  if (!row) return null;
  return {
    id: row.id,
    title: "title" in row ? String(row.title ?? "") : "",
    doOn: row.doOn ?? null,
    projectId: "projectId" in row ? ((row.projectId as string | null) ?? null) : null,
    updatedAt: row.updatedAt,
  };
}

/** One write for the task and its day. A retry uses the same id. */
export async function addTask(opts: {
  mock: boolean;
  uid: string;
  id: string;
  title: string;
  doOn: string;
  projectId?: string | null;
  projectName?: string | null;
  create: (key: "tasks", fields: { title: string; status: "todo"; priority: "medium"; projectId?: string; projectName?: string }, id?: string) => Promise<string>;
}) {
  if (opts.mock) {
    try {
      await opts.create(
        "tasks",
        {
          title: opts.title,
          status: "todo",
          priority: "medium",
          ...(opts.projectId ? { projectId: opts.projectId, projectName: opts.projectName ?? undefined } : {}),
        },
        opts.id
      );
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && (error.code === "conflict" || error.code === "unconfirmed")))
        throw error;
    }
    memoryStore.task(opts.id, {
      userId: opts.uid,
      updatedAt: 1,
      status: "todo",
      title: opts.title,
      projectId: opts.projectId ?? null,
      doOn: opts.doOn,
      dueAt: null,
    });
    return opts.id;
  }
  await createTask(liveStore(opts.uid, false), {
    id: opts.id,
    title: opts.title,
    doOn: opts.doOn,
    projectId: opts.projectId,
    projectName: opts.projectName,
  });
  return opts.id;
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
