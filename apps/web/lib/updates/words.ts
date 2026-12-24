import type { calendar } from "../insforge/flow/dates";
import { shift } from "../insforge/flow/dates";
import type { AgentNow, AgentState } from "./types";

export const stateWords: Record<AgentState, string> = {
  working: "Working",
  needs_yes: "Needs your yes",
  resting: "Resting",
};
export const everyWords: Record<string, string> = {
  15: "Every 15 minutes",
  30: "Every 30 minutes",
  60: "Every hour",
  0: "Not while they work",
};

/** "today 11:55", "yesterday 18:00", "15 January 09:30". */
export function when(ms: number, cal: ReturnType<typeof calendar>, today = cal.date()) {
  const day = cal.date(ms);
  const name =
    day === today
      ? "today"
      : day === shift(today, -1)
        ? "yesterday"
        : new Intl.DateTimeFormat("en-GB", {
            day: "numeric",
            month: "long",
            ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
            timeZone: cal.timeZone,
          }).format(ms);
  return `${name} ${cal.time(ms)}`;
}

/** Since when, in words. Only what is saved: with no moment there is no line. */
export function since(agent: AgentNow, say: (ms: number) => string) {
  const { state, startedAt, last } = agent;
  if (state === "working") return startedAt ? `Working since ${say(startedAt)}` : "Its first update comes in a minute";
  if (agent.since) return `${state === "needs_yes" ? "Waiting" : "Resting"} since ${say(agent.since)}`;
  return last && `Last update ${say(last.at)}`;
}
