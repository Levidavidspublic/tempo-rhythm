import { lazy, useState } from "react";
import type { EventState, WorkflowEvent, Schedule, ScheduleState, Workflow } from "../../../lib/parts/workflows/contract";
import { highest, money } from "../../../lib/parts/workflows/rules";
import { Button } from "../../flow/ui";

const EventControl = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_IF === "1"
  ? lazy(() => import("./Event")) : null;

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const every = weekdays.map((_, i) => i + 1);
const names = (days: number[]) => days.length === 7 ? "Every day" : days.map((d) => weekdays[d - 1]).join(", ");

export default function ScheduleControl({ workflow, state, zone, allowed, busy, save, event, arm }: {
  workflow: Workflow;
  event?: EventState;
  arm: (event: WorkflowEvent) => Promise<boolean>;
  state: ScheduleState;
  zone: string | null | undefined;
  allowed: boolean;
  busy: boolean;
  save: (schedule: Schedule | null) => Promise<boolean>;
}) {
  const { spec, due, note } = state;
  const [open, setOpen] = useState(false);
  const [repeat, setRepeat] = useState(spec && "date" in spec ? "once" :
    spec && spec.days.length < 7 ? "chosen" : "daily");
  const [chosen, choose] = useState(spec && "days" in spec && spec.days.length < 7 ? spec.days : []);
  const [date, setDate] = useState(spec && "date" in spec ? spec.date : "");
  const [time, setTime] = useState(spec?.time ?? "09:00");
  const days = repeat === "daily" ? every : chosen;
  const once = repeat === "once";
  const local = zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cost = highest(workflow.steps);
  const ready = time && (once ? date : days.length);
  const summary = due && spec ? (("date" in spec ? spec.date : names(spec.days)) + " at " + spec.time + " · " + spec.zone) : "Off";

  return (
    <div>
      {!(EventControl && event?.on) && <div className="wf-row">
        <p>Start by itself · {summary}</p>
        {due ? <Button disabled={busy} onClick={() => void save(null)}>Turn off</Button> :
          allowed && !open && <Button disabled={busy} onClick={() => setOpen(true)}>Choose a time</Button>}
      </div>}
      {EventControl && event && <EventControl state={event} choose={allowed && !open && !due}
        cost={cost} busy={busy} arm={arm} off={() => save(null)} />}
      {note === "missed" && <p>It missed once. Missed runs are skipped.</p>}
      {note === "limit" && <p>It didn’t start. Your daily limit had no room for this run.</p>}
      {open && allowed && !due && (
        <fieldset disabled={busy}>
          <legend>Start by itself</legend>
          <label>How often?
            <select value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              <option value="daily">Every day</option>
              <option value="chosen">On chosen days</option>
              <option value="once">Once</option>
            </select>
          </label>
          {repeat === "chosen" && (
            <div className="wf-row">
              {weekdays.map((day, i) => (
                <label key={day} className="wf-check">
                  <input type="checkbox" checked={chosen.includes(i + 1)} onChange={(e) =>
                    choose(e.target.checked ? [...chosen, i + 1].sort() : chosen.filter((d) => d !== i + 1))} />
                  {day}
                </label>
              ))}
            </div>
          )}
          {once && <label>Which date?<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
          {(once ? !!date : days.length > 0) && (
            <label>What time? · {local}
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          )}
          {!!ready && <p>At most {money(cost)} per run · {money(cost * (once ? 1 : days.length))} per week</p>}
          <div className="wf-row">
            {!!ready && <Button className="primary" onClick={() => void save(once ?
              { time, zone: local, date } : { time, zone: local, days })}>Turn on</Button>}
            <Button onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
