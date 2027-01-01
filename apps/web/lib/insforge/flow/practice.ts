import {
  type Account,
  type Backend,
  type Fields,
  fail,
  type Resource,
  type Row,
  uuid,
  validId,
} from "./contract";
import { validDay } from "./dates";

export const undoWindow = 300000;
type Due = { dueAt?: number | null; dueOn?: string | null };
/** As in the database: who gives a moment without naming the day has chosen a moment, also the same one. */
export const keptDay = (row: Due, patch: Due) =>
  "dueOn" in patch ? patch.dueOn : "dueAt" in patch ? null : row.dueOn;
// A practice client can also drive the full workspace. Keep its writes in memory.
const practiceClients = new WeakSet<Backend>();
export const isPractice = (client: Backend) => practiceClients.has(client);

// One closure per explicit practice session. Never shared with the live adapter.
export function practice() {
  const uid = uuid();
  const account: Account = {
    user: { id: uid, email: "", emailVerified: true },
    access: { email: "", status: "approved", paid: false, isAdmin: false },
    profile: { name: null, fullName: null, onboardedAt: null },
    premium: false,
  };
  const tables = new Map<Resource, Map<string, Row<Resource>>>();
  const deleted = new Map<string, number>();
  let closed = false,
    stamp = 0;
  const now = () => {
    stamp = Math.max(stamp + 1, Date.now());
    return stamp;
  };
  function guard(owner: string) {
    if (closed) fail("session");
    if (owner !== uid) fail("forbidden");
  }
  function table<K extends Resource>(key: K) {
    if (!tables.has(key)) tables.set(key, new Map());
    return tables.get(key) as Map<string, Row<K>>;
  }
  function live<K extends Resource>(key: K) {
    return [...table(key).values()].filter((r) => !deleted.has(key + r._id));
  }
  function get<K extends Resource>(key: K, id: string) {
    return live(key).find((r) => r._id === id) ?? fail("missing");
  }
  function check(key: Resource, r: Row<Resource>) {
    if (
      !validId(r._id) ||
      Object.values(r).some((v) => typeof v === "number" && !Number.isFinite(v))
    )
      fail("validation");
    if (("title" in r && !r.title?.trim()) || ("name" in r && !r.name.trim())) fail("validation");
    if ("localDate" in r && !validDay(r.localDate)) fail("validation");
    const other = (k: Resource) => live(k).filter((x) => x._id !== r._id);
    if (["user_preferences", "coach_settings"].includes(key) && other(key).length) fail("conflict");
    if (key === "notes") {
      const n = r as Row<"notes">;
      if (n.pageType === "daily" || n.pageType === "weekly") {
        if (!n.date || !validDay(n.date)) fail("validation");
        if (
          live("notes").some(
            (x) => x._id !== n._id && x.pageType === n.pageType && x.date === n.date
          )
        )
          fail("conflict");
      }
    }
    if ("checkedAt" in r) {
      get("habits", r.habitId);
      if (
        live("habit_check_ins").some(
          (x) => x._id !== r._id && x.localDate === r.localDate && x.habitId === r.habitId
        )
      )
        fail("conflict");
    }
    if (key === "day_plans") {
      const plan = r as Row<"day_plans">,
        ids = plan.topTaskIds ?? [];
      if (ids.length > 3 || new Set(ids).size !== ids.length) fail("validation");
      for (const id of ids) get("tasks", id);
      if (live("day_plans").some((x) => x._id !== plan._id && x.localDate === plan.localDate))
        fail("conflict");
    }
    if ("durationMs" in r) {
      if (
        !Number.isInteger(r.durationMs) ||
        r.durationMs < 1 ||
        r.durationMs > 28800000 ||
        (r.label?.length ?? 0) > 120
      )
        fail("validation");
      if (r.taskId) get("tasks", r.taskId);
    }
    if (key === "flow_items" && "body" in r && (!r.body.trim() || r.body.length > 20000))
      fail("validation");
    if (key === "calendar_events") {
      const e = r as Row<"calendar_events">;
      if (
        e.startsAtMs != null
          ? e.startDate != null ||
            e.endDate != null ||
            (e.endsAtMs != null && e.endsAtMs <= e.startsAtMs)
          : e.endsAtMs != null ||
            !e.startDate ||
            !e.endDate ||
            !validDay(e.startDate) ||
            !validDay(e.endDate) ||
            e.startDate >= e.endDate
      )
        fail("validation");
    }
    if (key === "nags") {
      const nag = r as Row<"nags">;
      if (
        !nag.label.trim() ||
        nag.label.length > 60 ||
        (nag.enabled &&
          !nag.phrases?.some(
            (p) =>
              p.status === "accepted" && p.text.trim() && !/\p{Extended_Pictographic}/u.test(p.text)
          ))
      )
        fail("validation");
    }
  }
  function insert<K extends Resource>(key: K, id: string, fields: Fields[K]) {
    if (table(key).has(id)) fail("conflict");
    const row = { ...structuredClone(fields), _id: id, createdAt: now(), updatedAt: stamp };
    check(key, row);
    table(key).set(id, row);
    return id;
  }
  const client: Backend = {
    async account() {
      guard(uid);
      return structuredClone(account);
    },
    async current() {
      guard(uid);
      return { ...account.user };
    },
    async updateProfile(owner, patch) {
      guard(owner);
      if (!account.profile || !Object.keys(patch).length) return fail("validation");
      Object.assign(account.profile, patch);
      return { ...account.profile };
    },
    async list(owner, key) {
      guard(owner);
      return structuredClone(live(key));
    },
    async create(owner, key, input) {
      guard(owner);
      const { id, ...fields } = input;
      return insert(key, id ?? uuid(), fields as unknown as Fields[typeof key]);
    },
    async update(owner, key, id, patch) {
      guard(owner);
      const row = get(key, id);
      if (
        !Object.keys(patch).length ||
        ("kind" in patch && "kind" in row && row.kind !== patch.kind)
      )
        fail("validation");
      const next = {
        ...row,
        ...structuredClone(patch),
        ...(key === "tasks" && { dueOn: keptDay(row as Due, patch as Due) }),
        _id: id,
        createdAt: row.createdAt,
        updatedAt: now(),
      };
      check(key, next);
      table(key).set(id, next);
      return id;
    },
    async recentlyRemovedPages(owner) {
      guard(owner);
      return [...table("notes").values()].flatMap(({ _id: id, title }) => {
        const at = deleted.get("notes" + id);
        return at && at + undoWindow > Date.now() ? [{ id, title, at }] : [];
      }).sort((a, b) => b.at - a.at);
    },
    async archive(owner, key, id, restore, archivedAt) {
      guard(owner);
      const at = now(),
        token = key + id;
      if (restore) {
        const when = deleted.get(token) ?? fail("missing");
        if (when !== archivedAt) fail("stale");
        if (at >= when + undoWindow) fail("expired");
        const row = table(key).get(id) ?? fail("missing");
        check(key, row);
        deleted.delete(token);
        row.updatedAt = now();
      } else {
        const row = get(key, id);
        if (key === "nags") Object.assign(row, { enabled: false });
        deleted.set(token, at);
      }
      return at;
    },
    async addPlan(owner, rows) {
      guard(owner);
      if (!rows.length || rows.length > 100) fail("validation");
      if (new Set(rows.map((r) => r.id)).size !== rows.length) fail("conflict");
      for (const { id, title, dueAt, dueOn, timeEstimate, doOn, projectId } of rows) {
        if (timeEstimate !== undefined && (!Number.isInteger(timeEstimate) || timeEstimate < 1 || timeEstimate > 1440))
          fail("validation");
        if (doOn !== undefined && (dueOn !== undefined || !validDay(doOn))) fail("validation");
        if (projectId && get("notes", projectId).pageType !== "project") fail("missing");
        if (!validId(id) || !title.trim() || title.length > 500 || !Number.isSafeInteger(dueAt))
          fail("validation");
        const existing = table("tasks").get(id);
        if (
          existing &&
          (deleted.has(`tasks${id}`) || existing.title !== title || existing.dueAt !== (doOn ? null : dueAt) ||
            existing.dueOn !== dueOn || existing.doOn !== doOn || existing.timeEstimate !== timeEstimate ||
            existing.projectId !== projectId)
        )
          fail("conflict");
      }
      return rows.map(({ id, title, ...due }) =>
        table("tasks").has(id)
          ? id
          : insert("tasks", id, { title, ...due, dueAt: due.doOn ? null : due.dueAt, status: "todo", priority: "medium" })
      );
    },
    async writeTimeBlock(owner, input) {
      guard(owner);
      const { id, action } = input;
      if (action === "create" || action === "edit") {
        if (
          !input.title.trim() ||
          !Number.isInteger(input.startMinute) ||
          input.startMinute < 0 ||
          input.startMinute > 1439 ||
          !Number.isInteger(input.durationMinutes) ||
          input.durationMinutes < 5 ||
          input.durationMinutes > 720 ||
          input.endsAtMs - input.startsAtMs !== input.durationMinutes * 60000
        )
          fail("validation");
      }
      if (input.action === "create") {
        const { action: _, id, ...details } = input;
        if (details.taskId) get("tasks", details.taskId);
        if (details.habitId) get("habits", details.habitId);
        return insert("time_blocks", id, {
          ...details,
          status: "planned",
          source: "user",
          dayPlanId: live("day_plans").find((p) => p.localDate === details.localDate)?._id,
        });
      }
      const row = get("time_blocks", id);
      if (row.updatedAt !== input.version) fail("stale");
      if (input.action === "remove") table("time_blocks").delete(id);
      else {
        const { action: _, id: __, version: ___, ...patch } = input;
        Object.assign(row, patch, { updatedAt: now() });
      }
      return id;
    },
    async markNotificationRead(owner, id) {
      guard(owner);
      const row = get("notifications", id);
      if (row.readAt) return 0;
      row.readAt = now();
      return 1;
    },
    async markAllNotificationsRead(owner) {
      guard(owner);
      let count = 0;
      for (const row of live("notifications"))
        if (!row.readAt) {
          row.readAt = now();
          count++;
        }
      return count;
    },
    async connectionStatus(owner) {
      guard(owner);
      return null;
    },
    async approvals() {
      return fail("forbidden");
    },
    async decideApproval() {
      return fail("forbidden");
    },
  };
  practiceClients.add(client);
  return {
    account: structuredClone(account),
    client,
    signOut() {
      closed = true;
      tables.clear();
      deleted.clear();
      account.profile = null;
    },
  };
}
