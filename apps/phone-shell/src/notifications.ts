export const LOCK_TITLE = "Tempo";
export const LOCK_BODY = "Time to check in.";
export const ID_PREFIX = "tempo.shell.";

export type ReachItem = {
  id: string;
  kind: string;
  dueAt: number;
  targetId: string | null;
  state: string;
};

export type ReachSettings = {
  pausedUntil: number | null;
  quietFrom: string;
  quietTo: string;
  timezone: string | null;
  maxPerDay: number;
};

export type Planned = { id: string; taskId: string; at: number };

export function noticeId(taskId: string): string {
  return `${ID_PREFIX}task.${taskId}`;
}

export function taskFromNotice(id: string): string | null {
  const prefix = `${ID_PREFIX}task.`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : null;
}

export function taskPath(taskId: string): string {
  return `/tasks#task-${taskId}`;
}

export function noticeTarget(
  identifier: string,
  dataTaskId: unknown,
): string | null {
  return taskFromNotice(identifier) ?? (typeof dataTaskId === "string" && dataTaskId ? dataTaskId : null);
}

function quiet(time: string, from: string, to: string): boolean {
  const start = from.slice(0, 5);
  const end = to.slice(0, 5);
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

export function planReminders(
  items: ReachItem[],
  settings: ReachSettings | null,
  now: number,
): Planned[] {
  if (!settings) return [];
  const clock = new Intl.DateTimeFormat("sv-SE", {
    timeZone: settings.timezone ?? undefined,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const planned: Planned[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const waiting = items
    .filter((item) => item.kind === "task" && item.targetId && Number.isFinite(item.dueAt))
    .filter((item) => item.state !== "skipped" && item.state !== "opened")
    .sort((a, b) => a.dueAt - b.dueAt);
  for (const item of waiting) {
    const taskId = item.targetId as string;
    if (seen.has(taskId)) continue;
    if (item.dueAt < (settings.pausedUntil ?? 0)) continue;
    const overdue = item.dueAt <= now;
    const [day, time] = clock.format(overdue ? now : item.dueAt).split(" ");
    if (!overdue && quiet(time, settings.quietFrom, settings.quietTo)) continue;
    const count = counts.get(day) ?? 0;
    if (count >= settings.maxPerDay) continue;
    counts.set(day, count + 1);
    seen.add(taskId);
    planned.push({ id: noticeId(taskId), taskId, at: overdue ? now : item.dueAt });
  }
  return planned;
}

export function syncPlan(
  current: Array<{ id: string; at: number }>,
  next: Planned[],
): { cancel: string[]; schedule: Planned[] } {
  const wanted = new Map(next.map((row) => [row.id, row]));
  const cancel: string[] = [];
  for (const row of current) {
    if (!row.id.startsWith(ID_PREFIX)) continue;
    const match = wanted.get(row.id);
    if (match && match.at === row.at) wanted.delete(row.id);
    else cancel.push(row.id);
  }
  return { cancel, schedule: [...wanted.values()] };
}

export function lockScreenContent(): { title: string; body: string } {
  return { title: LOCK_TITLE, body: LOCK_BODY };
}
