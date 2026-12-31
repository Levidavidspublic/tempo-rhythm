export const DEPTH =
  "This job cannot start another job. The chain is already at its limit.";
export const GAP =
  "A repeat waits 24 hours after the last one. Nothing new was started.";

type Project = { brief?: { project?: string }; next_run?: string | null };

/** True when this project already has a repeat waiting inside the 24 hour gap. */
export function repeatTooSoon(projects: unknown, project: string, now = Date.now()) {
  if (!Array.isArray(projects)) return false;
  const row = (projects as Project[]).find((item) => item.brief?.project === project);
  if (!row?.next_run) return false;
  const at = Date.parse(row.next_run);
  return Number.isFinite(at) && at > now;
}
