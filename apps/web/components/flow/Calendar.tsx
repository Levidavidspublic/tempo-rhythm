import { useState } from "react";
import { type Details, type Level, type Row, uuid } from "@/lib/insforge/flow/contract";
import { calendar, clock, minutes, shift, validDay, week } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, levels, Select, Sheet, To, useFlow, value } from "./ui";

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
  const [all, set] = useState(!!e?.startDate);
  return (
    <Sheet close={close} label="Event">
      <Form
        after={close}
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
        <Field label="Title" required name="title" defaultValue={e?.title} />
        <label>
          <input type="checkbox" checked={all} onChange={() => set(!all)} />
          All day
        </label>
        <div className="tiles" key={String(all)}>
          <Field
            name="start"
            type="date"
            required
            label="Starts"
            defaultValue={e?.startDate ?? (e?.startsAtMs != null ? cal.date(e.startsAtMs) : day)}
          />
          {!all && (
            <Field
              name="startTime"
              type="time"
              required
              label="Start time"
              defaultValue={e?.startsAtMs != null ? cal.time(e.startsAtMs) : "09:00"}
            />
          )}
          <Field
            name="end"
            type="date"
            required
            label={all ? "Ends before" : "Ends"}
            defaultValue={
              e?.endDate ?? (e?.endsAtMs != null ? cal.date(e.endsAtMs) : all ? shift(day, 1) : day)
            }
          />
          {!all && (
            <Field
              name="endTime"
              type="time"
              label="End time (optional)"
              defaultValue={e?.endsAtMs != null ? cal.time(e.endsAtMs) : ""}
            />
          )}
        </div>
      </Form>
      {e && (
        <Button
          className="remove"
          onClick={() => run(() => remove("calendar_events", e._id), close)}
        >
          Remove event
        </Button>
      )}
    </Sheet>
  );
}
function Plan({ day }: { day: string }) {
  const { rows, cal, create, update } = useFlow();
  const plan = rows.day_plans.find((p) => p.localDate === day);
  const [selected, set] = useState(plan?.topTaskIds ?? []);
  const ids = selected.filter((id) => rows.tasks.some((task) => task._id === id));
  return (
    <section>
      <Form
        label="Commit plan"
        submit={(d) => {
          const fields = {
            localDate: day,
            timezone: plan?.timezone ?? cal.timeZone,
            intention: value(d, "aim"),
            topTaskIds: ids,
            energy: value(d, "energy") as Level,
            status: "committed" as const,
            committedAt: Date.now(),
          };
          return plan ? update("day_plans", plan._id, fields) : create("day_plans", fields);
        }}
      >
        <Field label="Intention" name="aim" defaultValue={plan?.intention ?? ""} />
        <Select
          name="energy"
          label="Energy"
          items={levels}
          defaultValue={plan?.energy ?? "medium"}
        />
        <h3>Top three</h3>
        {rows.tasks
          .filter((r) => r.status === "todo" || r.status === "in_progress" || ids.includes(r._id))
          .map((r) => (
            <label key={r._id} dir="auto">
              <input
                type="checkbox"
                checked={ids.includes(r._id)}
                disabled={!ids.includes(r._id) && ids.length >= 3}
                onChange={(e) =>
                  set(e.target.checked ? [...ids, r._id] : ids.filter((id) => id !== r._id))
                }
              />
              {r.title}
            </label>
          ))}
        {!rows.tasks.length && <To screen="tasks" />}
      </Form>
    </section>
  );
}
function BlockEditor({
  day,
  block: b,
  close,
}: {
  day: string;
  block: Block | null;
  close: () => void;
}) {
  const { client, uid, rows, cal, run } = useFlow();
  const date = b?.localDate ?? day;
  const zone = rows.day_plans.find((plan) => plan.localDate === date)?.timezone ?? cal.timeZone;
  const [kind, set] = useState<Details["kind"]>(b?.kind ?? "focus");
  const [id] = useState(uuid);
  return (
    <Sheet close={close} label="Time block">
      <Form
        after={close}
        submit={(d) => {
          const time = value(d, "time"),
            durationMinutes = Number(value(d, "minutes")),
            startsAtMs = calendar(zone).at(date, time),
            link = value(d, "link");
          const fields = {
            title: value(d, "title"),
            startMinute: minutes(time),
            durationMinutes,
            startsAtMs,
            endsAtMs: startsAtMs + durationMinutes * 60000,
            kind,
          };
          return client.writeTimeBlock(
            uid,
            b
              ? { action: "edit", id: b._id, version: b.updatedAt, ...fields }
              : {
                  action: "create",
                  localDate: day,
                  id,
                  ...fields,
                  ...(link && (kind === "task" ? { taskId: link } : { habitId: link })),
                }
          );
        }}
      >
        <Field label="Title" name="title" required defaultValue={b?.title} />
        <Field
          name="time"
          type="time"
          label={`Start (${zone})`}
          required
          defaultValue={clock(b?.startMinute ?? 540)}
        />
        <Field
          name="minutes"
          type="number"
          min={5}
          max={720}
          required
          label="Minutes"
          defaultValue={b?.durationMinutes ?? 25}
        />
        <Select
          label="Kind"
          disabled={!!(b?.habitId || b?.taskId)}
          items={{
            focus: "Focus",
            task: "Task",
            habit: "Habit",
            break: "Break",
            other: "Other",
          }}
          value={kind}
          onChange={(e) => set(e.target.value as Details["kind"])}
        />
        {!b && (kind === "task" || kind === "habit") && (
          <Select
            label="Link"
            name="link"
            items={{
              "": "—",
              ...Object.fromEntries(
                kind === "habit"
                  ? rows.habits.map((h) => [h._id, h.name])
                  : rows.tasks.map((r) => [r._id, r.title])
              ),
            }}
          />
        )}
      </Form>
      {b && (
        <div className="line">
          {(["done", "skipped", "planned"] as const).map((status) => (
            <Button
              key={status}
              onClick={() =>
                run(
                  () =>
                    client.writeTimeBlock(uid, {
                      id: b._id,
                      version: b.updatedAt,
                      action: "status",
                      status,
                    }),
                  close
                )
              }
            >
              {status === "done"
                ? "Finish"
                : status === "skipped"
                  ? "Skip"
                  : "Reopen"}
            </Button>
          ))}
          <Button
            className="remove"
            onClick={() => {
              if (confirm("Remove this block permanently?"))
                run(
                  () =>
                    client.writeTimeBlock(uid, {
                      action: "remove",
                      id: b._id,
                      version: b.updatedAt,
                    }),
                  close
                );
            }}
          >
            Remove
          </Button>
        </div>
      )}
    </Sheet>
  );
}
