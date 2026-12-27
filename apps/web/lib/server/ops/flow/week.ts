import { fail, validId } from "../../../insforge/flow/contract";
import { calendar, shift, validDay } from "../../../insforge/flow/dates";
import { clashes, days, helpFor, preview, type Draft, type Source } from "../../../week/plan";
import { type AreaHandler, flowSql } from "./proposals";

function readDraft(raw: unknown, source: Source): Draft {
  const d = raw as Draft;
  if (!d || !["light", "normal", "full"].includes(d.pace) ||
      !Array.isArray(d.keep) || !Array.isArray(d.drop) || !Array.isArray(d.extra) ||
      !d.moves || typeof d.moves !== "object" || Array.isArray(d.moves)) fail("validation");
  const available = new Set(source.tasks.map(t => t.id));
  for (const id of [...d.keep, ...d.drop]) if (!available.delete(id)) fail("stale");
  const weekDays = days(source.first);
  for (const [id, day] of Object.entries(d.moves))
    if (!d.keep.includes(id) || !weekDays.includes(day)) fail("validation");
  const cal = calendar(source.zone);
  const fixed = [...source.busy];
  const extra = d.extra.map(item => {
    if (!item || typeof item.title !== "string" || !item.title.trim() || item.title.length > 200 ||
        helpFor(item.title) || !Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) ||
        item.start < cal.startOfDay(source.first) || item.end > cal.startOfDay(shift(source.first, 7)) ||
        item.end <= item.start || fixed.some(b => clashes(b, item))) fail("validation");
    const event = { title: item.title, start: item.start, end: item.end };
    fixed.push(event);
    return event;
  });
  return { ...d, extra };
}

// Called by the approved Today route. Only the session supplies u.
export const week: AreaHandler = async ({ u, op, input, db, request }) => {
  if (op === "week.undo") {
    if (typeof input.id !== "string" || !validId(input.id)) fail("validation");
    return flowSql(db, "flow_week", u, "undo", { id: input.id });
  }
  if (op !== "week.open" && op !== "week.accept") fail("validation");
  const browserZone = request?.headers.get("x-tempo-zone") ?? "UTC";
  const first = input.first;
  if (first !== undefined && (typeof first !== "string" || !validDay(first))) fail("validation");
  const snapshot = await flowSql(db, "flow_week", u, "open", { browserZone, first }) as Source;
  const help = new Set<string>();
  const tasks = snapshot.tasks.filter(task => {
    const reply = helpFor(task.title);
    if (reply) help.add(reply);
    return !reply;
  });
  const source = { ...snapshot, tasks, help: [...help] };
  if (op === "week.open") return source;
  const draft = readDraft(input.draft, source);
  const plan = preview(source, draft, Date.now());
  // SQL checks equality with the displayed card and rechecks the snapshot under lock.
  return flowSql(db, "flow_week", u, "accept", {
    browserZone, first: snapshot.first, snapshot, plan, shown: input.shown, drop: draft.drop,
  });
};
