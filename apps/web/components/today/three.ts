/**
 * The three things of the day. What is on the screen keeps its place: a finished thing stays where it
 * was, and something new does not push in. Only what the person is working on right now always has a row.
 */
export function threeThings<T extends { _id: string }>({
  open,
  done,
  top,
  kept,
  current,
}: {
  open: T[];
  done: T[];
  /** The three that the person chose on their plan. */
  top: string[];
  /** What this screen already shows. */
  kept: string[];
  current?: string;
}): T[] {
  const known = new Map([...open, ...done].map((task) => [task._id, task]));
  const wanted = [...kept, ...top, current, ...open.map((task) => task._id), ...done.map((task) => task._id)];
  const list = [...new Set(wanted)].flatMap((id) => known.get(id ?? "") ?? []).slice(0, 3);
  const working = known.get(current ?? "");
  return working && !list.includes(working) ? [working, ...list.slice(0, 2)] : list;
}
