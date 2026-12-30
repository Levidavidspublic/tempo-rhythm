import type { Proposal } from "../../packages/core";

const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)
  ? new Date(value + "T12:00").toLocaleDateString("en-US", { weekday:"short", month:"short", day:"numeric" }) : "";
const moment = (ms: number) => new Date(ms).toLocaleString("en-US", {
  weekday:"short", month:"short", day:"numeric", hour:"numeric", minute:"2-digit",
});

export function details({ kind, payload: p }: Proposal) {
  if (kind === "page") return p.noteId ? ["Before", p.before, "After", p.after].join("\n") : String(p.body ?? "");
  if (kind === "memory") return String(p.content ?? "");
  if (kind === "event" || kind === "block") {
    if (typeof p.startsAtMs === "number") {
      const start = moment(p.startsAtMs);
      if (typeof p.endsAtMs !== "number") return start;
      const end = new Date(p.endsAtMs);
      return start + " – " + (end.toDateString() === new Date(p.startsAtMs).toDateString()
        ? end.toLocaleTimeString("en-US", {hour:"numeric",minute:"2-digit"}) : moment(p.endsAtMs));
    }
    if (typeof p.startDate === "string" && typeof p.endDate === "string") {
      const last = new Date(p.endDate + "T12:00Z");
      last.setUTCDate(last.getUTCDate()-1);
      const end = last.toISOString().slice(0,10);
      return day(p.startDate) + (p.startDate === end ? "" : " – " + day(end)) + " · All day";
    }
    return day(p.localDate);
  }
  const due = day(p.dueOn) || (typeof p.dueAt === "number" && moment(p.dueAt));
  const when = day(p.doOn);
  return [
    [when && when !== due && when, due && "Due " + due,
      p.timeEstimate && p.timeEstimate + " min", p.priority && p.priority + " priority",
      p.energy && p.energy + " energy", p.projectName].filter(Boolean).join(" · "),
    p.description,
    ...(Array.isArray(p.checklist) ? p.checklist.map(item => "• " + item.text) : []),
  ].filter(Boolean).join("\n");
}
