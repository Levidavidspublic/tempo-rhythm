import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { minutes } from "@/lib/insforge/flow/dates";
import { callFlow, openPerson, stillOpen } from "@/lib/insforge/flow/operations";
import type { ReachSettings } from "@/lib/reach/types";
import { words } from "@/lib/time/words";
import { Drafts, usePlannerText } from "./Pages";
import { callToday } from "./Plan";
import { firstZone } from "./TaskReminder";
import { Button, Field, useFlow } from "./ui";

type Hours = { start: string; end: string };
type Reserved = { id: string; title: string; start: number; end: number; version: number };
type Shift = Hours & { before?: Hours; blocks: Reserved[] };

// Compare half-open wall-clock intervals, including both sides of midnight.
export function inside(work: Hours | undefined, rest: Hours) {
  if (!work) return false;
  const span = ({ start, end }: Hours) => [minutes(start), minutes(end) + (end <= start ? 1440 : 0)];
  const [a, b] = span(work);
  const [c, d] = span(rest);
  return [-1440, 0, 1440].some(offset => a < d + offset && c + offset < b);
}

/** One tab after the other, so that the second one finds the task of the first. */
const oneTab = (work: () => Promise<void>) =>
  navigator.locks ? navigator.locks.request("tempo-arrange-cover", work) : work();

export function WorkHours({ quiet, schedule }: {
  quiet: ReachSettings; schedule: (change: Partial<ReachSettings>) => Promise<void>;
}) {
  const [initial, set] = useState<Hours>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    callToday<Partial<Hours>>("work_hours", {}).then(value => {
      if (live) set({ start: value.start ?? "09:00", end: value.end ?? "17:00" });
    }, () => { if (live) fail(true); });
    return () => { live = false; };
  }, []);
  const { cal, prefs, client, uid, run, create } = useFlow();
  const drafts = useContext(Drafts);
  const draft = usePlannerText("work-hours", "", "", initial ?? {});
  const latest = useRef(draft.fields);
  useLayoutEffect(() => { latest.current = draft.fields; });
  const [review, show] = useState<Reserved[]>();
  const [moving, move] = useState("");
  const [message, tell] = useState("");
  const covered = useRef(new WeakSet<Reserved>());
  if (!initial) return <output>{failed ? "Couldn’t load working hours." : "Loading working hours…"}</output>;
  const { start, end } = draft.fields;
  const dates = words(cal.timeZone);
  function save() {
    run(async () => {
      const shift = await callToday<Shift>("work_hours", { start, end });
      const added = (hours: Hours) => inside(shift, hours) && !inside(shift.before, hours);
      const list = shift.blocks.filter(b => added({ start: cal.time(b.start), end: cal.time(b.end) }));
      if (added({ start: quiet.quietFrom, end: quiet.quietTo }))
        list.push({ id: "quiet", title: "Quiet time", start: 0, end: 0, version: 0 });
      show(list);
      move("");
      tell("");
      // Compare against the submitted hours, even if the new edit went
      // back to the original time while the request was pending.
      const submitted = { start, end };
      set(submitted);
      // Search can remount this section. Its replacement edits the same tab draft.
      const current = drafts ? drafts.pages.get("form:work-hours")?.fields ?? initial : latest.current;
      draft.write("", "", current, submitted);
    });
  }
  function finish(id: string) {
    show(current => current?.filter(item => item.id !== id));
    move("");
  }
  return <div className="stack">
    <Field type="time" label="Work starts" {...draft.field("start")} />
    <Field type="time" label="Work ends" {...draft.field("end")} />
    <Button disabled={!start || !end || start === end} onClick={save}>Save working hours</Button>
    {review && (review.length ? <p>These times are now inside your working hours.</p> :
      <output>No more times to check.</output>)}
    {review?.map(item => {
      const isQuiet = item.id === "quiet";
      const when = isQuiet ? quiet.quietFrom + " – " + quiet.quietTo : dates.range(item.start, item.end);
      return <div key={item.id}>
        <bdi>{item.title}</bdi> · {when}
        <div className="line">
          <Button onClick={() => move(item.id)}>Move</Button>
          <Button onClick={() => finish(item.id)}>Keep</Button>
          <Button onClick={() => { const person = openPerson(); run(() => oneTab(async () => {
            // On this page a second press waits for the first one. Then there is nothing left to do.
            if (covered.current.has(item)) return;
            const dueAt = Math.max(Date.now() + 600000, Math.min(item.start - 3600000, Date.now() + 86400000));
            // The zone comes first, so that a failure adds no task.
            if (!quiet.timezone && !prefs.timeZone) {
              const zone = await firstZone(client, uid, cal.timeZone);
              stillOpen(person);
              await schedule(zone);
            }
            const title = "Arrange cover for " + when;
            // Another tab may have added it a moment ago.
            const same = (await client.list(uid, "tasks")).find(task =>
              task.title === title && task.status === "todo" && (task.dueAt ?? 0) > Date.now());
            const taskId = same?._id ?? await create("tasks", { title, status: "todo", priority: "medium", dueAt });
            covered.current.add(item);
            const result = await callFlow<{ dueAt?: number }>("reach", "remind", { taskId, dueAt }, undefined, undefined, person).catch(() => null);
            tell(result?.dueAt ? "Reminder set for " + dates.when(result.dueAt) + "." :
              "Added to Tasks. The reminder couldn’t be confirmed.");
            finish(item.id);
          })); }}>Remind me to arrange cover</Button>
        </div>
        {moving === item.id && <form onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const time = String(fields.get("time"));
          run(async () => {
            if (isQuiet) await schedule({ quietFrom: time, quietTo: String(fields.get("until")) });
            else {
              const startsAtMs = cal.at(String(fields.get("date")), time);
              await callToday("move", { id: item.id, kind: "block", version: item.version,
                startsAtMs, endsAtMs: startsAtMs + item.end - item.start });
            }
            finish(item.id);
          });
        }}>
          {!isQuiet && <Field type="date" name="date" required label="New day" defaultValue={cal.date(item.start)} />}
          <Field type="time" name="time" required label="New start" defaultValue={isQuiet ? quiet.quietFrom : cal.time(item.start)} />
          {isQuiet && <Field type="time" name="until" required label="New end" defaultValue={quiet.quietTo} />}
          <Button type="submit" className="primary">Save time</Button>
        </form>}
      </div>;
    })}
    {message && <output>{message}</output>}
  </div>;
}
