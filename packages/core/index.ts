import {
  type Answer, type Ask, type Capture, type ChatError, type Decision, fail, failureCodes,
  type Move, type Moved, type Send, type Session, type SignInActions, type StuckInput,
  type StuckStep, type Task, type Today, type Waiting,
} from "./contract";

export * from "./contract";

// Verification establishes identity only. Restore the session before opening the workspace.
export function signIn(actions: SignInActions) {
  return {
    requestCode: (email: string) => actions.requestInsforgeOtp(email),
    verifyCode: (email: string, code: string) => actions.verifyInsforgeOtp(email, code),
  };
}

export function tasksFor(session: Session) {
  if (session.status === "signedOut") return fail("session");
  if (session.status !== "approved" || session.account.access?.status !== "approved")
    return fail("approval");
  const { client, account } = session;
  const uid = account.user.id;
  return {
    list: () => client.list(uid, "tasks"),
    tick: (task: Pick<Task, "_id" | "status">, now: number) =>
      client.update(uid, "tasks", task._id, task.status === "done"
        ? { status: "todo", completedAt: null }
        : { status: "done", completedAt: now }),
  };
}

// open_day returns open candidates only. Web also keeps finished and focused rows in place.
export function todayThree({ tasks, day, date, top = [], kept = [], focus }: {
  tasks: readonly Task[];
  day: string;
  date: (ms: number) => string;
  top?: readonly string[];
  kept?: readonly string[];
  focus?: string | null;
}): Task[] {
  const planned: Task[] = [], loose: Task[] = [], finished: Task[] = [];
  for (const task of tasks) {
    if (task.status === "done") {
      if (task.completedAt != null && date(task.completedAt) === day) finished.push(task);
      continue;
    }
    if (task.status === "cancelled") continue;
    const due = task.dueOn ?? (task.dueAt == null ? null : date(task.dueAt));
    const on = due === day ? due : task.doOn ?? due;
    if (on === day) planned.push(task);
    else if (!on) loose.push(task);
  }
  const weight = { high: 0, medium: 1, low: 2 };
  const order = (a: Task, b: Task) =>
    Number(b.flexibility === "fixed") - Number(a.flexibility === "fixed") ||
    weight[a.priority] - weight[b.priority] || a.createdAt - b.createdAt || a._id.localeCompare(b._id);
  const open = [...planned.sort(order), ...loose.sort(order)];
  finished.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const working = open.find(t => t._id === focus) ?? open.find(t => t.status === "in_progress");
  const known = new Map([...open, ...finished].map(t => [t._id, t]));
  const ids = new Set([...kept, ...top, working?._id, ...known.keys()]);
  const three = Array.from(ids).flatMap(id => known.get(id ?? "") ?? []).slice(0, 3);
  return working && !three.includes(working) ? [working, ...three.slice(0, 2)] : three;
}

type Area = "today" | "coach" | "capture";

/** The shell supplies its authenticated transport and clock zone. Never replay a write. */
export function createFlow(send: Send, timeZone: string) {
  async function post<T>(area: Area | "chat", op: string, input: Record<string, unknown>): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json", "x-tempo-session": "1" };
    if (area === "today") headers["x-tempo-zone"] = timeZone;
    const path = area === "chat" ? "/api/chat" : `/api/flow/${area}`;
    let response: Awaited<ReturnType<Send>>;
    try {
      response = await send(path, { method: "POST", headers, body: JSON.stringify({ ...input, op }) });
    } catch {
      return fail("unavailable");
    }
    // Access checks may return plain text before the JSON route runs.
    const fallback = response.status === 401 || response.status === 403 ? "session" : "unavailable";
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object" || Array.isArray(data)) return fail(fallback);
    if (response.ok && "overlap" in data && data.overlap && (op === "move" || op === "proposals.accept"))
      return fail("conflict");
    if (response.ok) return data as T;
    if (area === "chat" && "error" in data && typeof data.error === "string" && "code" in data)
      return data as T;
    const error = "error" in data ? data.error : null;
    return fail(failureCodes.find(code => code === error) ?? fallback);
  }
  return {
    openDay: (date: string) => post<Today>("today", "open_day", { date }),
    startFresh: (date: string) => post<{ moved: number }>("today", "start_fresh", { date }),
    undoFresh: (date: string, undo: number) =>
      post<{ moved: number; skipped: number }>("today", "start_fresh", { date, undo }),
    move: (input: Move) => post<Moved>("today", "move", input),
    split: (text: string) => post<Capture>("capture", "split", { text, timeZone }),
    waiting: () => post<Waiting>("capture", "waiting", { timeZone }),
    accept: (area: Area, id: string, payload?: Record<string, unknown>) =>
      post<Decision>(area, "proposals.accept", { id, payload }),
    reject: (area: Area, id: string) => post<Decision>(area, "proposals.reject", { id }),
    undo: (area: Area, id: string) => post<Decision>(area, "proposals.undo", { id }),
    stuck: (input: StuckInput) => post<StuckStep>("coach", "stuck", input),
    ask: ({ text, history = [], model = "tempo-default", intensity = "fast", chatId = null, cards }: Ask) =>
      post<Answer | ChatError>("chat", "ask", { text, history: history.slice(-20), model, intensity, chatId, timeZone, cards }),
  };
}
