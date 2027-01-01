export const DEPTH =
  "This job cannot be passed on. A chain has room for five agents, and this one is the last. Do this part yourself, then send the result.";
export const GAP =
  "A daily job starts once in 24 hours, and this one already waits for its next turn. Nothing new was started. To change it, change the text and send it again.";
export const CORRECTED =
  "The daily job is changed. It starts at its next turn, and nothing was started now.";
export const HALF =
  "Your own jobs are stopped. The outside jobs, repeats and the morning wake may still run. Press Stop all again.";

type Stopped = { jobs: number; outside: number; repeats: number; wake: boolean; connected?: number; rooms?: number };
const many = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);

/** What was stopped, and how each of it goes on. */
export function stoppedWords({ jobs, outside, repeats, wake, connected = 0, rooms = 0 }: Stopped) {
  const crew = [...many(outside, "outside job"), ...many(repeats, "repeat"), ...(wake ? ["the morning wake"] : [])];
  const asked = [...many(connected, "connected agent task"), ...many(rooms, "room answer")];
  const all = [...many(jobs, "job"), ...asked, ...crew];
  if (!all.length) return "Nothing was running or waiting, so nothing was stopped.";
  return [
    `Stopped ${all.join(", ").replace(/, ([^,]*)$/, " and $1")}.`,
    jobs && "Under Jobs, you can go on with each job.",
    asked.length && "Connected agents and rooms start again when you ask them.",
    crew.length && "Outside jobs, repeats and the morning wake must be set up again.",
  ].filter(Boolean).join(" ");
}
