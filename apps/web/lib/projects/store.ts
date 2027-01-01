import { isPractice, keptDay } from "@/lib/insforge/flow/practice";
import { fail, type Backend, type Row } from "@/lib/insforge/flow/contract";
import getInsforgeClient from "@/lib/insforge/client";
import type { Extra } from "./board";

type Task = Row<"tasks">;
type Note = Row<"notes">;

export type TaskSave = {
  status?: Task["status"];
  title?: string;
  doOn?: string | null;
  dueAt?: number | null;
  dueOn?: string | null;
  waitingFor?: string | null;
  completedAt?: number | null;
};

function checkTaskResponse(status: number) {
  if (status === 429) fail("rate-limit");
  if (status === 401 || status === 403) fail("session");
}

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
  completedAt?: number | null;
  title: string;
  status: Task["status"];
  dueAt: number | null;
  dueOn?: string | null;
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
        dueOn: keptDay(row, patch),
        updatedAt: version + 1,
        completedAt: patch.status === "done" ? (patch.completedAt ?? Date.now()) : patch.status ? null : row.completedAt,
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
  if (mock) return memoryLive(uid);
  const database = () => sdk() ?? fail("unavailable");
  const taskRow = (row: Record<string, unknown>) => ({
    id: String(row.id),
    title: String(row.title ?? ""),
    projectId: (row.project_id as string | null) ?? null,
    status: row.status as Task["status"],
    dueAt: (row.due_at as number | null) ?? null,
    dueOn: (row.due_on as string | null) ?? null,
    doOn: (row.do_on as string | null) ?? null,
    waitingFor: (row.waiting_for as string | null) ?? null,
    updatedAt: Number(row.updated_at),
    userId: uid,
  });
  const columns = "id,title,status,due_at,due_on,do_on,waiting_for,updated_at,project_id";
  return {
    async tasks() {
      const rows: ReturnType<typeof taskRow>[] = [];
      // Bound the extra read across pages so a stalled request reaches Reload.
      const signal = AbortSignal.timeout(15_000);
      let cursor: string | undefined;
      for (;;) {
        let query = database().from("tasks").select(columns).eq("user_id", uid).is("deleted_at", null);
        if (cursor) query = query.gt("id", cursor);
        const { data, error, status } = await query.order("id", { ascending: true }).limit(100).abortSignal(signal);
        if (status === 401 || status === 403) fail("session");
        if (error || !Array.isArray(data)) fail("unavailable");
        const page = (data as Record<string, unknown>[]).map(taskRow);
        for (const row of page) {
          if (cursor && row.id <= cursor) fail("unavailable");
          cursor = row.id;
          rows.push(row);
        }
        if (page.length < 100) return rows;
      }
    },
    async task(id: string) {
      // A receipt lookup includes soft-deleted tasks. The list still filters them out.
      const { data, error, status } = await database().from("tasks").select(columns).eq("id", id).eq("user_id", uid);
      checkTaskResponse(status);
      if (status !== 200 || error || !Array.isArray(data)) fail("unavailable");
      if (!data.length) return null;
      if (data[0]?.id !== id) fail("unconfirmed");
      return taskRow(data[0]);
    },
    async notes() {
      const { data, error } = await database()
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
      const { data, error, status } = await database()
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
        .select(columns);
      if (status >= 200 && status < 300 && !error && Array.isArray(data) && data[0]?.id === input.id)
        return taskRow(data[0]);
      // Another delivery may have committed. Only a receipt can settle this ID.
      checkTaskResponse(status);
      return (await this.task(input.id)) ?? fail("unconfirmed");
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
      if (patch.dueOn !== undefined) body.due_on = patch.dueOn;
      if (patch.waitingFor !== undefined) body.waiting_for = patch.waitingFor;
      const { data, error } = await database()
        .from("tasks")
        .update(body)
        .eq("id", id)
        .eq("user_id", uid)
        .eq("updated_at", version)
        .is("deleted_at", null)
        .select("id,title,status,due_at,due_on,do_on,waiting_for,updated_at,completed_at,project_id");
      if (error) fail("unavailable");
      const rows = (data ?? []) as Record<string, unknown>[];
      if (!rows.length) {
        const again = await database().from("tasks").select("id").eq("id", id).eq("user_id", uid).is("deleted_at", null);
        checkTaskResponse(again.status);
        if (again.status !== 200 || again.error || !Array.isArray(again.data)) fail("unavailable");
        fail(again.data.length ? "stale" : "missing");
      }
      const row = rows[0];
      return {
        title: String(row.title ?? ""),
        projectId: (row.project_id as string | null) ?? null,
        status: row.status as Task["status"],
        dueAt: (row.due_at as number | null) ?? null,
        dueOn: (row.due_on as string | null) ?? null,
        doOn: (row.do_on as string | null) ?? null,
        waitingFor: (row.waiting_for as string | null) ?? null,
        updatedAt: Number(row.updated_at),
        completedAt: row.completed_at == null ? null : Number(row.completed_at),
        userId: uid,
      };
    },
    async saveNote(id: string, version: number, patch: NoteSave) {
      const stamp = Math.max(Date.now(), version + 1);
      const { data, error } = await database()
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
        const again = await database().from("notes").select("id").eq("id", id).eq("user_id", uid).is("deleted_at", null);
        checkTaskResponse(again.status);
        if (again.status !== 200 || again.error || !Array.isArray(again.data)) fail("unavailable");
        fail(again.data.length ? "stale" : "missing");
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
  return !!(await live.task(id));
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
  if (!sdk()) fail("unavailable");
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


/** Join the owner-scoped Project rows
 * before rendering so a task planned for later never flashes on Today. */
export async function plannedTasks(
  client: Backend, uid: string, mock: boolean,
  store?: Pick<Live, "tasks">,
) {
  const practice = mock || isPractice(client);
  // With no tasks there are no annotations to join. Never infer an empty list from a failed read.
  if (!store && !practice && !sdk()) {
    const tasks = await client.list(uid, "tasks");
    if (tasks.length) fail("unavailable");
    return tasks;
  }
  store ??= liveStore(uid, practice);
  for (let attempt = 0; attempt < 2; attempt++) {
    const [rows, extras] = await Promise.all([client.list(uid, "tasks"), store.tasks()]);
    const days = new Map(extras.map((row) => [row.id, row]));
    // Practice keeps optional day annotations separately. Live reads must agree
    // on every version, including tasks added while either list was paging.
    if (!practice && (days.size !== rows.length ||
      rows.some((row) => days.get(row._id)?.updatedAt !== row.updatedAt))) continue;
    return rows.map((row) => {
      const extra = days.get(row._id);
      if (!extra) return row;
      if (practice) return { ...row, doOn: extra.doOn };
      return { ...row, doOn: extra.doOn, dueAt: extra.dueAt, dueOn: extra.dueOn, updatedAt: extra.updatedAt };
    });
  }
  return fail("stale");
}

export async function saveTodayTask(
  client: Backend, uid: string, mock: boolean, task: Task,
  patch: { doOn: string | null } | { status: "cancelled" },
) {
  if (mock || isPractice(client)) {
    const current = (await client.list(uid, "tasks")).find((row) => row._id === task._id);
    if (!current || current.updatedAt !== task.updatedAt) fail("stale");
    await client.update(uid, "tasks", task._id, patch);
    if ("doOn" in patch) memoryStore.task(task._id, { userId: uid, doOn: patch.doOn });
    return;
  }
  if (!sdk()) fail("unavailable");
  await saveTask(liveStore(uid, false), task._id, task.updatedAt, patch);
}
