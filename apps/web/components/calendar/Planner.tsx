import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button, Empty, Field, Sheet, To, useFlow, value } from "../flow/ui";
import { callToday } from "../flow/Plan";
import { calendar, minutes, shift, validDay } from "@/lib/insforge/flow/dates";
import { fail, uuid, type Row } from "@/lib/insforge/flow/contract";
import { words } from "@/lib/time/words";
import {
  datesFor,
  duration,
  gaps,
  itemsOn,
  minute,
  moveInput,
  placement,
  views,
  type Item,
  type Mode,
  type Range,
} from "@/lib/calendar/schedule";
import { Timeline } from "./Timeline";
import { useDrag } from "./useDrag";
import { useSchedule } from "./useSchedule";

const Month = lazy(() => import("./Month").then((m) => ({ default: m.Month })));

type Task = Row<"tasks">;
type EventRow = Row<"calendar_events">;
type Draft = { at: number; item?: Item; task?: Task; length: number };
const phoneQuery = "(max-width: 760px)";
const isPhone = () => typeof window !== "undefined" && !!window.matchMedia?.(phoneQuery).matches;

export function Planner({
  EventEditor,
}: {
  EventEditor: ComponentType<{ day: string; event: EventRow | null; close: () => void }>;
}) {
  const { uid, day: today, id, cal, prefs, client, mock, rows, go } = useFlow();
  const [phone, resize] = useState(isPhone);
  const storage = "tempo-calendar-view:" + uid;
  const [view, setView] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(storage);
      return views.find((v) => v === saved) ?? "Day";
    } catch {
      return "Day";
    }
  });
  const mode = phone && view === "Week" ? "Day" : view;
  const [day, choose] = useState(id && validDay(id) ? id : today);
  const [draft, edit] = useState<Draft>();
  const [event, openEvent] = useState<EventRow | null>();
  const [sheet, open] = useState(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const media = window.matchMedia?.(phoneQuery);
    const update = () => resize(isPhone());
    media?.addEventListener("change", update);
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => {
      media?.removeEventListener("change", update);
      clearInterval(timer);
    };
  }, []);
  const first = prefs.weekStartsOn ?? 1;
  const dates = datesFor(day, mode, first);
  const { data, busy, save, message, tell, retry } = useSchedule(dates[0], dates[dates.length - 1]);
  const entries = new Map(dates.map((date) => [date, itemsOn(cal, date, data?.items ?? [])]));
  const clock = words(cal.timeZone);
  const zone = (date: string) =>
    data?.plans.find((p) => p.localDate === date)?.timezone ?? cal.timeZone;
  const close = () => edit(undefined);
  function navigate(step: number) {
    const month = day.slice(0, 7) + "-01";
    choose(
      mode === "Month"
        ? shift(month, step > 0 ? 32 : -1).slice(0, 7) + "-01"
        : shift(day, step * dates.length)
    );
  }
  function move(item: Item, at: number, length: number) {
    void save(
      async () => {
        const input = moveInput(item, at, length);
        if (!mock) return callToday("move", input);
        if (!item.localDate)
          return client.update(uid, "calendar_events", item.id, {
            startsAtMs: at,
            endsAtMs: input.endsAtMs,
          });
        const row = rows.time_blocks.find((b) => b._id === item.id);
        if (!row) return fail("missing");
        return client.writeTimeBlock(uid, {
          action: "edit",
          id: item.id,
          version: item.version,
          title: item.title,
          kind: row.kind,
          startMinute: minutes(cal.time(at)),
          durationMinutes: length,
          startsAtMs: at,
          endsAtMs: input.endsAtMs,
        });
      },
      () => {
        choose(cal.date(at));
        close();
      }
    );
  }
  function plan(task: Task, date: string, point?: number) {
    open(false);
    const length = Math.min(720, Math.max(5, task.timeEstimate || 25));
    const after = point ?? Math.max(Date.now(), cal.at(date, "09:00"));
    const at = placement(
      cal,
      date,
      gaps(cal, date, data?.items ?? []),
      length,
      Math.ceil(after / (15 * minute)) * 15 * minute
    );
    if (at === undefined) {
      tell("No room left on this day. Choose another day.");
      return;
    }
    tell("");
    edit({ at, task, length });
  }
  const { handlers, preview } = useDrag(cal, move, plan);
  function add(date: string, at = cal.at(date, "09:00")) {
    tell("");
    edit({ at, length: 30 });
  }
  function submit(form: FormData, d: Draft) {
    const date = value(form, "date"),
      time = value(form, "time"),
      length = Number(value(form, "length"));
    let at = d.at;
    try {
      if (cal.date(at) !== date || cal.time(at) !== time) at = cal.at(date, time);
    } catch {
      tell("That time does not exist on this day. Choose another time.");
      return;
    }
    if (d.item) {
      move(d.item, at, length);
      return;
    }
    void save(
      async () => {
        const local = calendar(zone(date));
        const startMinute = minutes(local.time(at));
        if (d.task && !mock) {
          const current = await callToday<Range>("range", { from: date, to: date });
          const free = gaps(cal, date, [...current.events, ...current.blocks]);
          const blocks = await client.list(uid, "time_blocks");
          if (
            placement(cal, date, free, length, at) !== at ||
            blocks.some((b) => b.taskId === d.task?._id && b.status !== "skipped")
          )
            return fail("stale");
          return callToday("block_from_task", {
            date: local.date(at),
            taskId: d.task._id,
            startMinute,
            durationMinutes: length,
          });
        }
        return client.writeTimeBlock(uid, {
          action: "create",
          id: uuid(),
          localDate: local.date(at),
          title: d.task?.title ?? value(form, "title"),
          kind: d.task ? "task" : "focus",
          taskId: d.task?._id,
          startMinute,
          durationMinutes: length,
          startsAtMs: at,
          endsAtMs: at + length * minute,
        });
      },
      () => {
        choose(date);
        close();
      }
    );
  }
  function render(item: Item, compact = false) {
    const at = item.startsAtMs;
    const eventRow = rows.calendar_events.find((r) => r._id === item.id);
    const label = at == null ? "All day" : clock.range(at, at + duration(item) * minute);
    if (at == null)
      return (
        <Button className="text" onClick={() => eventRow && openEvent(eventRow)}>
          All day · {item.title}
        </Button>
      );
    const show = () => {
      tell("");
      edit({ at, item, length: duration(item) });
    };
    return (
      <div data-move-id={item.id} className="cal-item" data-compact={compact}>
        <Button
          className="text cal-move"
          title={item.title + " · " + label}
          aria-label={item.localDate ? "Open " + item.title + " in Plan" : "Edit " + item.title}
          {...handlers({ item }, () =>
            item.localDate ? go("plan", item.localDate) : eventRow ? openEvent(eventRow) : show()
          )}
        >
          <bdi>{item.title}</bdi>
          <span className={compact ? "sr-only" : ""}>
            {label}
            {item.status ? " · " + item.status : ""}
          </span>
        </Button>
        <Button
          className="quiet-button cal-pull"
          title="Move or change length"
          aria-label={"Move or change length of " + item.title}
          {...handlers({ item, resize: true }, show)}
        >
          ↕
        </Button>
      </div>
    );
  }
  const panel = (
    <>
      {data?.tasks.length ? (
        <p>
          {phone ? "Choose a task to see a free time." : "Drag a task onto a day or choose one."}
        </p>
      ) : null}
      {data?.tasks.map((task) => (
        <Button className="cal-task" key={task._id} {...handlers({ task }, () => plan(task, day))}>
          <bdi>{task.title}</bdi>
          <span>
            {task.timeEstimate
              ? task.timeEstimate + " min"
              : task.dueAt
                ? clock.due(task.dueAt)
                : "25 min"}
          </span>
        </Button>
      ))}
      {data?.tasks.length ? (
        <Button className="link" onClick={() => plan(data.tasks[0], day)}>
          Find a place for one
        </Button>
      ) : (
        <>
          <p>All your open tasks have a place.</p>
          <To screen="tasks">View tasks</To>
        </>
      )}
    </>
  );
  const heading = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    ...(mode === "Month" ? { year: "numeric" } : { day: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(day));
  const editingEvent = rows.calendar_events.find((e) => e._id === draft?.item?.id);
  return (
    <fieldset className="cal" disabled={busy} data-view={mode}>
      <div className="cal-main">
        <div className="cal-tools">
          <h2>{heading}</h2>
          <Button className="quiet-button" aria-label="Previous" onClick={() => navigate(-1)}>
            <ChevronLeft />
          </Button>
          <Button className="quiet-button" aria-label="Next" onClick={() => navigate(1)}>
            <ChevronRight />
          </Button>
          <Button onClick={() => choose(today)}>Today</Button>
          <ButtonGroup className="cal-views" aria-label="Calendar view">
            {views
              .filter((v) => !phone || v !== "Week")
              .map((v) => (
                <Button
                  key={v}
                  className="quiet-button"
                  aria-pressed={mode === v}
                  onClick={() => {
                    setView(v);
                    try {
                      localStorage.setItem(storage, v);
                    } catch {
                      /* Device storage may be off. */
                    }
                  }}
                >
                  {v}
                </Button>
              ))}
          </ButtonGroup>
          <Button className="primary" onClick={() => add(day)}>
            <Plus />
            New
          </Button>
        </div>
        <div className="cal-actions">
          <Field
            type="date"
            label="Date"
            value={day}
            onChange={(e) => {
              if (validDay(e.target.value)) choose(e.target.value);
            }}
          />
          <Button className="link" onClick={() => openEvent(null)}>
            Add event
          </Button>
          <To className="link" screen="plan" id={day} />
          {phone && <Button onClick={() => open(true)}>Not planned yet</Button>}
        </div>
        {message && !draft && (
          <output>
            {message}
            {message.includes("load") && <Button onClick={retry}>Try again</Button>}
          </output>
        )}
        {preview && <output className="cal-preview">{preview}</output>}
        {!data && !message && <output>Loading…</output>}
        {data && mode === "Month" && (
          <Suspense fallback={<output>Loading month…</output>}>
            <Month day={day} today={today} first={first} entries={entries} choose={choose} />
          </Suspense>
        )}
        {data && mode !== "List" && mode !== "Month" && (
          <Timeline key={mode + day} {...{ entries, cal, day, today, now, choose, add, render }} />
        )}
        {data &&
          (mode === "List" || mode === "Month") &&
          (mode === "List" ? dates : [day]).map((date) => (
            <div className="cal-list" key={date} data-drop={date}>
              <div className="line">
                <h3>{clock.day(date)}</h3>
                <Button className="link" onClick={() => add(date)}>
                  Add block
                </Button>
              </div>
              {entries.get(date)?.length ? (
                entries.get(date)?.map((i) => <div key={i.id}>{render(i)}</div>)
              ) : (
                <Empty>No plans yet.</Empty>
              )}
            </div>
          ))}
      </div>
      {!phone && data && (
        <aside className="cal-side">
          <h2>Not planned yet</h2>
          {panel}
        </aside>
      )}
      {sheet && (
        <Sheet label="Not planned yet" close={() => open(false)}>
          {panel}
        </Sheet>
      )}
      {event !== undefined && (
        <EventEditor day={day} event={event} close={() => openEvent(undefined)} />
      )}
      {draft && (
        <Sheet
          label={
            draft.item
              ? "Move or change length"
              : draft.task
                ? "A place for this task"
                : "Add block"
          }
          close={close}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(new FormData(e.currentTarget), draft);
            }}
          >
            {draft.item || draft.task ? (
              <>
                <strong>{draft.item?.title ?? draft.task?.title}</strong>
                <p>{clock.range(draft.at, draft.at + draft.length * minute)}</p>
              </>
            ) : (
              <Field name="title" label="Title" required />
            )}
            <Field name="date" type="date" label="Day" required defaultValue={cal.date(draft.at)} />
            <Field
              name="time"
              type="time"
              label={"Start (" + cal.timeZone + ")"}
              required
              defaultValue={cal.time(draft.at)}
            />
            <Field
              name="length"
              type="number"
              label="Minutes"
              required
              min={editingEvent ? 1 : 5}
              max={editingEvent ? undefined : 720}
              defaultValue={draft.length}
            />
            {message && <p role="alert">{message}</p>}
            <Button disabled={busy} type="submit" className="primary">
              {draft.task ? "Yes, schedule it" : "Save"}
            </Button>
            {draft.item?.localDate && (
              <Button onClick={() => go("plan", draft.item?.localDate)}>Open in Plan</Button>
            )}
            {editingEvent && (
              <Button
                onClick={() => {
                  close();
                  openEvent(editingEvent);
                }}
              >
                Edit event
              </Button>
            )}
          </form>
        </Sheet>
      )}
    </fieldset>
  );
}
