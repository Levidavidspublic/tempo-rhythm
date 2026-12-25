import { FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { editEvent } from "@/lib/calendar/editEvent";
import { Planner, type EventProps } from "../calendar/Planner";
import "./areas/calendar.css";
import { type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { words, zoneLabel } from "@/lib/time/words";
import { Drafts, usePlannerText } from "./Pages";
import { callToday, BlockEditor, Plan, useDay } from "./Plan";
import { reason, uuid, type Row } from "@/lib/insforge/flow/contract";
import { calendar, shift, validDay } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, Sheet, To, useFlow, value } from "./ui";

type EventRow = Row<"calendar_events">;
type Block = Row<"time_blocks">;
function duringDay(cal: ReturnType<typeof calendar>, day: string) {
  const start = cal.startOfDay(day);
  const end = cal.startOfDay(shift(day, 1));
  return (b: Block) => b.startsAtMs < end && b.endsAtMs > start;
}

export function dragMinutes(pixels: number) {
  return Math.round(pixels / 24) * 15;
}

function Movable({
  item,
  cal,
  children,
}: {
  item: Block | EventRow;
  cal: ReturnType<typeof calendar>;
  children: ReactNode;
}) {
  const { run, mock, failure } = useFlow();
  const origin = useRef<number | null>(null);
  const [offset, preview] = useState(0);
  const [editing, edit] = useState(false);
  const [staleMove, markStale] = useState(false);
  const [moved, saved] = useState(false);
  const start = item.startsAtMs;
  if (mock || start == null) return children;
  const duration = (item.endsAtMs ?? start + 1800000) - start;
  const next = start + offset * 60000;
  const move = (startsAtMs: number) =>
    callToday("move", {
      kind: "localDate" in item ? "block" : "event",
      id: item._id,
      version: item.updatedAt,
      startsAtMs,
      endsAtMs: startsAtMs + duration,
    }).catch((error) => {
      markStale(reason(error) === "stale");
      throw error;
    });
  function finish() {
    edit(false);
    saved(true);
  }
  return (
    <div className="day-item" data-move-id={item._id}>
      <div className="line">
        {children}
        <Button
          aria-label={"Move " + item.title}
          aria-expanded={editing}
          className="day-handle"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            origin.current = e.clientY;
            saved(false);
          }}
          onPointerMove={(e) => {
            if (origin.current !== null && e.isPrimary)
              preview(dragMinutes(e.clientY - origin.current));
          }}
          onPointerCancel={() => {
            origin.current = null;
            preview(0);
          }}
          onPointerUp={(e) => {
            if (origin.current === null || !e.isPrimary) return;
            const minutes = dragMinutes(e.clientY - origin.current);
            origin.current = null;
            preview(0);
            if (minutes) run(() => move(start + minutes * 60000), finish);
            else edit(!editing);
          }}
          onClick={(e) => {
            if (!e.detail) edit(!editing);
          }}
        >
          {offset ? words(cal.timeZone).time(next) : "↕ Move"}
        </Button>
      </div>
      {editing && (
        <Form
          label="Move time"
          after={finish}
          submit={async (data) => move(cal.at(cal.date(start), value(data, "start")))}
        >
          <Field
            type="time"
            name="start"
            required
            label="New start"
            defaultValue={cal.time(start)}
          />
        </Form>
      )}
      {staleMove && failure === "stale" && (
        <p role="alert">The time changed in another tab. Reload to see the new time.</p>
      )}
      {moved && !failure && <output>Time moved.</output>}
    </div>
  );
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
  const { cal: current, rows, go, mock } = useFlow();
  // A saved plan keeps its original day and wall times after a preference change.
  const zone = block && rows.day_plans.find((plan) => plan.localDate === day)?.timezone;
  const cal = zone ? calendar(zone) : current;
  const dates = words(cal.timeZone);
  const labelled = (text: string) => zoneLabel(text, cal.timeZone, current.timeZone);
  const events = rows.calendar_events
    .filter((e) => cal.intersects(e, day))
    .sort((a, b) => (a.startsAtMs ?? 0) - (b.startsAtMs ?? 0));
  const blocks = rows.time_blocks
    .filter(block ? (b) => b.localDate === day : duringDay(cal, day))
    .sort((a, b) => a.startsAtMs - b.startsAtMs);
  if (!events.length && !blocks.length) return <Empty>No plans yet.</Empty>;
  return (
    <>
      {!mock && (blocks.length > 0 || events.some((e) => e.startsAtMs != null)) && (
        <small>Drag Move up or down by 15 minutes, or tap to choose a time.</small>
      )}
      {events.map((e) => (
        <Movable key={e._id} item={e} cal={cal}>
          <Button className="text grow" onClick={() => (edit ? edit(e) : go("calendar"))}>
            <small dir="auto">
              {e.startsAtMs != null ? labelled(dates.when(e.startsAtMs)) : "All day"}
            </small>
            <bdi>{e.title}</bdi>
          </Button>
        </Movable>
      ))}
      {blocks.map((b) => (
        <Movable key={b._id} item={b} cal={cal}>
          <Button
            className="text grow"
            onClick={() => (block ? block(b) : go("plan", b.localDate))}
          >
            <small dir="ltr">{labelled(dates.range(b.startsAtMs, b.endsAtMs))}</small>
            <bdi>{b.title}</bdi> ·{" "}
            {b.status === "done" ? "Done" : b.status === "skipped" ? "Skipped" : "Planned"}
          </Button>
        </Movable>
      ))}
    </>
  );
}
function DayPlan({ day, children }: { day: string; children: ReactNode }) {
  const { mood, proposals, small } = useDay(day);
  return (
    <>
      {mood}
      {small || (
        <>
          {proposals}
          {children}
        </>
      )}
    </>
  );
}

export function Calendar() {
  const { screen, uid } = useFlow();
  return screen === "plan" ? <PlanScreen /> : <Planner key={uid} EventEditor={EventEditor} />;
}
function PlanScreen() {
  const { day: today, id, cal } = useFlow();
  const [day, set] = useState(id && validDay(id) ? id : today);
  const [block, schedule] = useState<Block | null>();
  return (
    <>
      <div className="line date-nav">
        <Button onClick={() => set(shift(day, -1))}>Previous</Button>
        <Field
          type="date"
          label="Date"
          value={day}
          onChange={(e) => {
            if (validDay(e.target.value)) set(e.target.value);
          }}
        />
        <Button onClick={() => set(shift(day, 1))}>Next</Button>
      </div>
      <DayPlan key={day} day={day}>
        <div className="plan-layout">
          <Plan key={day} day={day} />
          <section>
            <h2>
              <time dateTime={day}>{words(cal.timeZone).day(day)}</time>
            </h2>
            <Agenda day={day} block={schedule} />
            <div className="line">
              <Button onClick={() => schedule(null)}>Schedule block</Button>
              <To screen="calendar" id={day} />
            </div>
          </section>
        </div>
      </DayPlan>
      {block !== undefined && (
        <BlockEditor block={block} day={day} close={() => schedule(undefined)} />
      )}
    </>
  );
}
function EventEditor({ event: e, day, close, save, busy, message }: EventProps) {
  const { cal, run, remove, create, update, uid, mock, client } = useFlow();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [id] = useState(uuid);
  const start = e?.startDate ?? (e?.startsAtMs != null ? cal.date(e.startsAtMs) : day);
  const drafts = useContext(Drafts);
  const scope = "event:" + (e?._id ?? day);
  const [removed, setRemoved] = useState(false);
  const text = usePlannerText(scope, e?.title, "", {
    mode: e?.startDate ? "All day" : "Timed",
    start,
    startTime: e?.startsAtMs != null ? cal.time(e.startsAtMs) : "09:00",
    end: e?.endDate ?? (e?.endsAtMs != null ? cal.date(e.endsAtMs) : start),
    endTime: e?.endsAtMs != null ? cal.time(e.endsAtMs) : "",
  });
  // Preserve the exact instant when a title-only edit falls in a repeated hour.
  function instant(day: string, time: string, original?: number | null) {
    return original != null && day === cal.date(original) && time === cal.time(original)
      ? original
      : cal.at(day, time);
  }
  const all = text.fields.mode === "All day";
  const finish = () => {
    if (!mounted.current) return;
    text.clear();
    close();
  };
  function dismiss() {
    if (drafts?.pages.has("form:" + scope)) {
      const discard = window.confirm(
        removed
          ? "Discard your changes? Cancel keeps this editor open."
          : "Discard your changes? Cancel keeps a draft for the next time you open this event."
      );
      if (discard) text.clear();
      else if (removed) return;
    }
    close();
  }
  if (text.review)
    return (
      <Sheet close={dismiss} label="Event">
        {text.review}
      </Sheet>
    );
  return (
    <Sheet close={dismiss} label="Event">
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const d = new FormData(ev.currentTarget);
          save(async () => {
            const start = value(d, "start"),
              end = value(d, "end"),
              time = value(d, "endTime");
            const fields = {
              title: value(d, "title"),
              startDate: all ? start : null,
              endDate: all ? end : null,
              startsAtMs: all ? null : instant(start, value(d, "startTime"), e?.startsAtMs),
              endsAtMs: !all && time ? instant(end, time, e?.endsAtMs) : null,
            };
            if (!e) return create("calendar_events", fields, id);
            if (mock) return update("calendar_events", e._id, fields);
            try {
              await editEvent(uid, e._id, e.updatedAt, fields);
            } catch (error) {
              if (reason(error) !== "stale" && reason(error) !== "missing") throw error;
              // A previous response may have been lost. Only accept an exact saved match.
              const current = (await client.list(uid, "calendar_events")).find(
                (row) => row._id === e._id
              );
              setRemoved(!current);
              if (
                !current ||
                Object.entries(fields).some(
                  ([key, val]) => (current[key as keyof EventRow] ?? null) !== val
                )
              )
                throw error;
            }
          }, finish);
        }}
      >
        {text.notice}
        <Field label="Title" required name="title" {...text.title} />
        <FieldLabel>
          <Checkbox
            checked={all}
            onCheckedChange={() => {
              const { start, end } = text.fields;
              // All-day dates have an exclusive end. Preserve the same days on a toggle.
              const nextEnd = validDay(end) ? shift(end, all ? -1 : 1) : end;
              text.change({
                mode: all ? "Timed" : "All day",
                end: nextEnd < start ? start : nextEnd,
              });
            }}
          />
          All day
        </FieldLabel>
        <div className="tiles" key={String(all)}>
          <Field name="start" type="date" required label="Starts" {...text.field("start")} />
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
        {message && <p role="alert">{message}</p>}
        {e &&
          message === "This changed in another tab" &&
          (removed ? (
            <p>This event was removed. Copy your changes before closing.</p>
          ) : (
            <p>
              Close and reopen the event to compare both versions and choose “Keep my draft”. Choose
              Cancel when asked to discard changes.
            </p>
          ))}
        <Button type="submit" className="primary" disabled={busy}>
          Save
        </Button>
      </form>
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
