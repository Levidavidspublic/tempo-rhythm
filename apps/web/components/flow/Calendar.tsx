import { useState } from "react";
import { usePlannerText } from "./Pages";
import { BlockEditor, Plan } from "./Plan";
import type { Row } from "@/lib/insforge/flow/contract";
import { calendar, shift, validDay, week } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, Sheet, To, useFlow, value } from "./ui";

type EventRow = Row<"calendar_events">;
type Block = Row<"time_blocks">;
function duringDay(cal: ReturnType<typeof calendar>, day: string) {
  const start = cal.startOfDay(day);
  const end = cal.startOfDay(shift(day, 1));
  return (b: Block) => b.startsAtMs < end && b.endsAtMs > start;
}

export function Agenda({
  day,
  edit,
  block,
}: {
  day: string;
  edit?: (r: EventRow) => void;
  block?: (b: Block) => void;
}) {
  const { cal: current, rows, go } = useFlow();
  // A saved plan keeps its original day and wall times after a preference change.
  const zone = block && rows.day_plans.find((plan) => plan.localDate === day)?.timezone;
  const cal = zone ? calendar(zone) : current;
  const events = rows.calendar_events
    .filter((e) => cal.intersects(e, day))
    .sort((a, b) => (a.startsAtMs ?? 0) - (b.startsAtMs ?? 0));
  const blocks = rows.time_blocks
    .filter(block ? (b) => b.localDate === day : duringDay(cal, day))
    .sort((a, b) => a.startsAtMs - b.startsAtMs);
  if (!events.length && !blocks.length)
    return <Empty>No plans yet.</Empty>;
  return (
    <>
      {events.map((e) => (
        <Button key={e._id} className="text" onClick={() => (edit ? edit(e) : go("calendar"))}>
          <small dir="auto">
            {e.startsAtMs != null ? cal.time(e.startsAtMs) : "All day"}
          </small>
          <bdi>{e.title}</bdi>
        </Button>
      ))}
      {blocks.map((b) => (
        <Button
          className="text"
          key={b._id}
          onClick={() => (block ? block(b) : go("plan", b.localDate))}
        >
          <small dir="ltr">
            {cal.time(b.startsAtMs)} – {cal.time(b.endsAtMs)}
          </small>
          <bdi>{b.title}</bdi> ·{" "}
          {b.status === "done"
            ? "Done"
            : b.status === "skipped"
              ? "Skipped"
              : "Planned"}
        </Button>
      ))}
    </>
  );
}
export function Calendar() {
  const { screen, day: today, id, prefs, cal, rows } = useFlow();
  const [day, set] = useState(id && validDay(id) ? id : today);
  const [mode, view] = useState("day");
  const [event, edit] = useState<EventRow | null>();
  const [block, schedule] = useState<Block | null>();
  const plan = screen === "plan";
  const localDate = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "full",
    timeZone: "UTC",
  });
  const describe = (day: string) => localDate.format(new Date(day));
  const month = `${day.slice(0, 7)}-01`;
  const start = mode === "day" ? day : week(mode === "month" ? month : day, prefs.weekStartsOn);
  const days = Array.from({ length: mode === "month" ? 42 : 7 }, (_, i) => shift(start, i));
  const move = (n: number) =>
    set(
      mode === "month"
        ? `${(n > 0 ? shift(month, 32) : shift(month, -1)).slice(0, 7)}-01`
        : shift(day, n * (mode === "week" ? 7 : 1))
    );
  return (
    <>
      {!plan && (
        <div className="segmented">
          {Object.entries({
            day: "Day",
            week: "Week",
            month: "Month",
          }).map(([k, label]) => (
            <Button aria-pressed={mode === k} key={k} onClick={() => view(k)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      <div className="line date-nav">
        <Button onClick={() => move(-1)}>Previous</Button>
        <Field
          type="date"
          label="Date"
          value={day}
          onChange={(e) => {
            if (e.target.value) set(e.target.value);
          }}
        />
        <Button onClick={() => move(1)}>Next</Button>
      </div>
      {mode !== "day" && (
        <div className="grid7">
          {days.slice(0, 7).map((d) => (
            <small key={d}>
              {new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(
                new Date(d)
              )}
            </small>
          ))}
          {days.map((d) => {
            const count =
              rows.calendar_events.filter((e) => cal.intersects(e, d)).length +
              rows.time_blocks.filter(duringDay(cal, d)).length;
            return (
              <Button
                key={d}
                aria-pressed={day === d}
                aria-label={`${describe(d)} · ${count}`}
                aria-current={d === today ? "date" : undefined}
                onClick={() => set(d)}
              >
                {Number(d.slice(-2))}
                {count > 0 && <small>• {count}</small>}
              </Button>
            );
          })}
        </div>
      )}
      <div className={plan ? "plan-layout" : "stack"}>
        {plan && <Plan key={day} day={day} />}
        <section>
          <h2>
            <time dateTime={day}>{describe(day)}</time>
          </h2>
          <Agenda day={day} edit={plan ? undefined : edit} block={plan ? schedule : undefined} />
          <div className="line">
            {plan ? (
              <Button onClick={() => schedule(null)}>Schedule block</Button>
            ) : (
              <Button className="primary" onClick={() => edit(null)}>
                Add event
              </Button>
            )}
            <To screen={plan ? "calendar" : "plan"} id={day} />
          </div>
        </section>
      </div>
      {event !== undefined && <EventEditor event={event} day={day} close={() => edit(undefined)} />}
      {block !== undefined && (
        <BlockEditor block={block} day={day} close={() => schedule(undefined)} />
      )}
    </>
  );
}
function EventEditor({
  event: e,
  day,
  close,
}: {
  event: EventRow | null;
  day: string;
  close: () => void;
}) {
  const { cal, run, remove, create, update } = useFlow();
  const start = e?.startDate ?? (e?.startsAtMs != null ? cal.date(e.startsAtMs) : day);
  const text = usePlannerText("event:" + (e?._id ?? day), e?.title, "", {
    mode: e?.startDate ? "All day" : "Timed",
    start,
    startTime: e?.startsAtMs != null ? cal.time(e.startsAtMs) : "09:00",
    end: e?.endDate ?? (e?.endsAtMs != null ? cal.date(e.endsAtMs) : start),
    endTime: e?.endsAtMs != null ? cal.time(e.endsAtMs) : "",
  });
  const all = text.fields.mode === "All day";
  const finish = () => { text.clear(); close(); };
  if (text.review) return <Sheet close={close} label="Event">{text.review}</Sheet>;
  return (
    <Sheet close={close} label="Event">
      <Form
        after={finish}
        submit={(d) => {
          const start = value(d, "start"),
            end = value(d, "end"),
            time = value(d, "endTime");
          const fields = {
            title: value(d, "title"),
            startDate: all ? start : null,
            endDate: all ? end : null,
            startsAtMs: all ? null : cal.at(start, value(d, "startTime")),
            endsAtMs: !all && time ? cal.at(end, time) : null,
          };
          return e ? update("calendar_events", e._id, fields) : create("calendar_events", fields);
        }}
      >
        {text.notice}
        <Field label="Title" required name="title" {...text.title} />
        <label>
          <input type="checkbox" checked={all} onChange={() => {
            const { start, end } = text.fields;
            // All-day dates have an exclusive end. Preserve the same days on a toggle.
            const nextEnd = validDay(end) ? shift(end, all ? -1 : 1) : end;
            text.change({ mode: all ? "Timed" : "All day", end: nextEnd < start ? start : nextEnd });
          }} />
          All day
        </label>
        <div className="tiles" key={String(all)}>
          <Field
            name="start"
            type="date"
            required
            label="Starts"
            {...text.field("start")}
          />
          {!all && (
            <Field
              name="startTime"
              type="time"
              required
              label="Start time"
              {...text.field("startTime")}
            />
          )}
          <Field
            name="end"
            type="date"
            required
            label={all ? "Ends before" : "Ends"}
            {...text.field("end")}
          />
          {!all && (
            <Field
              name="endTime"
              type="time"
              label="End time (optional)"
              {...text.field("endTime")}
            />
          )}
        </div>
      </Form>
      {e && (
        <Button
          className="remove"
          onClick={() => run(() => remove("calendar_events", e._id), finish)}
        >
          Remove event
        </Button>
      )}
    </Sheet>
  );
}
