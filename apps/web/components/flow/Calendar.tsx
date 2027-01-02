import { Spoken } from "@/components/ear/Ear";
import { overlapHint } from "@/lib/calendar/overlap";
import { useQuiet } from "@/lib/quiet-store";
import { bands, workDay } from "@/lib/quiet";
import { checkDays, checkTime } from "@/lib/insforge/flow/operations";
import { FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { editEvent } from "@/lib/calendar/editEvent";
import {
  confirmDraft,
  verifyDraft,
  invalidTime,
  removedDraft,
  ScheduleNotice,
  skippedTime,
} from "../calendar/useSchedule";
import { Planner, DraftComparison, SeparateSave, type EventProps } from "../calendar/Planner";
import "./areas/calendar.css";
import { type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { words, zoneLabel } from "@/lib/time/words";
import { Drafts, usePlannerText } from "./Pages";
import { callToday, BlockEditor, Plan, useDay } from "./Plan";
import { fail, reason, uuid, type Row } from "@/lib/insforge/flow/contract";
import { calendar, shift, validDay } from "@/lib/insforge/flow/dates";
import { Button, Context, Empty, Field, Form, Loading, Select, Sheet, To, useFlow, value } from "./ui";
import { Choice, DateField, Lit, Quiet, Switch, TextField, TimeField } from "@/components/look";
import { useNewLook } from "@/components/look/mark";
import { HelpBeforeSave } from "../calendar/look/HelpBeforeSave";
import { splitPlace, withPlace } from "@/lib/calendar/sentence";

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
  const flow = useFlow();
  const fresh = useNewLook();
  const { settings, ready, error } = useQuiet(flow);
  if (flow.screen === "plan") return <PlanScreen />;
  // Planner captures its starting date on mount. Wait for the owner's edge
  // once, then leave any manual navigation and drafts in place.
  if (!ready && !error) return fresh ? <Loading rows={5}>Opening your calendar…</Loading> : null;
  const day = workDay(flow.cal, Date.now(), settings.edge);
  return (
    <Context.Provider value={{ ...flow, day }}>
      <Planner key={flow.uid} EventEditor={EventEditor} />
    </Context.Provider>
  );
}
function PlanScreen() {
  const flow = useFlow();
  const { id, cal } = flow;
  const { settings } = useQuiet(flow);
  const [chosen, set] = useState(() => {
    const date = id || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("date"));
    return date && validDay(date) ? date : undefined;
  });
  const day = chosen ?? workDay(cal, Date.now(), settings.edge);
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
/** An event has one line of words. The place is its end, after an @, and has a field of its own here. */
function NamePlace({ name, place, write }: { name: string; place: string; write: (title: string) => void }) {
  const [at, set] = useState({ name, place });
  // While somebody types, the spaces at the ends stay. Words that come from elsewhere are taken over.
  const shown = withPlace(at.name, at.place) === withPlace(name, place) ? at : { name, place };
  const change = (next: typeof at) => { set(next); write(withPlace(next.name, next.place)); };
  return (
    <>
      <Spoken><TextField label="What is it" required value={shown.name} onChange={(event) => change({ ...shown, name: event.target.value })} /></Spoken>
      <TextField label="Place, if there is one" value={shown.place} onChange={(event) => change({ ...shown, place: event.target.value })} />
    </>
  );
}
function EventEditor({
  items,
  event: e,
  scope,
  day,
  close,
  save,
  acknowledge,
  tell,
  busy,
  message,
  start: begin,
  saved: told,
  removeIt,
  ask,
}: EventProps) {
  const { cal, run, remove, create, update, uid, mock, client, prefs } = useFlow();
  const fresh = useNewLook();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const drafts = useContext(Drafts);
  const key = "form:" + scope;
  const entry = drafts?.pages.get(key);
  const [removed, setRemoved] = useState(() => !e && !!entry?.base.title);
  const [id, setId] = useState(() => (removed ? uuid() : e?._id || entry?.inline || uuid()));
  const quiet = useQuiet(useFlow());
  const version = useRef(e?.updatedAt);
  const automaticEnd = useRef(!e && !entry);
  const [canSeparate, offerSeparate] = useState(false);
  const [conflict, compare] = useState<EventRow>();
  function defaults(row?: EventProps["event"]) {
    const start = row?.startDate ?? (row?.startsAtMs != null ? cal.date(row.startsAtMs) : day);
    return {
      mode: row?.startDate ? "All day" : "Timed",
      start,
      startTime: row?.startsAtMs != null ? cal.time(row.startsAtMs) : "09:00",
      end: row?.endDate ?? (row?.endsAtMs != null ? cal.date(row.endsAtMs) : start),
      endTime: row?.endsAtMs != null ? cal.time(row.endsAtMs) : "",
    };
  }
  const text = usePlannerText(scope, e?.title, "", defaults(e));
  // A press on a free hour, or a sentence that should be changed first, fills the form. Words from before stay.
  const filled = useRef(!begin || !!e || !!entry);
  useEffect(() => {
    if (filled.current) return;
    filled.current = true;
    const { at, what, title } = begin!;
    const until = what ? what.endsAtMs : null;
    if (what?.allDay) text.writeTitle(title ?? "", { mode: "All day", start: what.day, end: shift(what.day, what.days) });
    else if (at !== undefined) text.writeTitle(title ?? "", {
      start: cal.date(at), startTime: cal.time(at),
      end: cal.date(until ?? at + 3600000), endTime: cal.time(until ?? at + 3600000),
    });
  });
  // usePlannerText keeps live fields locally. Persist only forms with new
  // words, and retain the same create id through edits, Back and reload.
  useLayoutEffect(() => {
    if (!drafts || !entry) return;
    if (!entry.title.trim() || entry.title === entry.base.title) drafts.pages.delete(key);
    else entry.inline = id;
    drafts.flush();
  }, [drafts, key, id, entry]);
  // Preserve the exact instant when a title-only edit falls in a repeated hour.
  function instant(day: string, time: string, original?: number | null) {
    if (original != null && day === cal.date(original) && time === cal.time(original))
      return original;
    if (!validDay(day) || !time) return fail("validation");
    try {
      return cal.at(day, time);
    } catch {
      throw new ScheduleNotice(skippedTime);
    }
  }
  const all = text.fields.mode === "All day";
  function hint() {
    const { start, startTime, end, endTime } = text.fields;
    if (all || !startTime) return "";
    try {
      const from = instant(start, startTime, e?.startsAtMs);
      const to = endTime ? instant(end, endTime, e?.endsAtMs) : from + 30 * 60000;
      return overlapHint(cal, items, id, from, to);
    } catch {
      // Incomplete dates and skipped hours use the form's existing validation.
      return "";
    }
  }
  const [farEnd, showFarEnd] = useState(false);
  const overlap = hint();
  const finish = () => {
    if (!mounted.current) return;
    text.clear();
    close();
  };
  function dismiss() {
    // In the new look closing never throws words away, so it has nothing to ask. Also not the words of an event that was
    // taken away elsewhere and that came back here.
    if (fresh) {
      const kept = drafts?.pages.has(key);
      close();
      if (kept) tell("Your words are kept. Open it again to go on.");
      return;
    }
    if (drafts?.pages.has(key)) {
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
  function freshFields() {
    const { name, place } = splitPlace(text.title.value);
    const week = prefs.weekStartsOn ?? 1;
    const today = cal.date();
    // An all-day event ends before a day. People say its last day.
    const last = validDay(text.fields.end) ? shift(text.fields.end, -1) : text.fields.start;
    return (
      <>
        <input type="hidden" name="title" value={text.title.value} />
        <NamePlace name={name} place={place} write={(title) => text.writeTitle(title, {})} />
        <Switch label="All day" checked={all} onChange={(on) => {
          const { start, end } = text.fields;
          const nextEnd = validDay(end) ? shift(end, on ? 1 : -1) : end;
          text.change({ mode: on ? "All day" : "Timed", end: nextEnd < start ? start : nextEnd });
        }} />
        <div className="cal-when-fields" data-days={all || undefined}>
          <DateField name="start" label={all ? "First day" : "Day"} value={text.fields.start} now={today} weekStart={week} onChange={(start) => {
            // The end moves along, so the length stays.
            const { start: was, end } = text.fields;
            const by = validDay(was) ? (Date.parse(start) - Date.parse(was)) / 86400000 : 0;
            text.change({ start, end: validDay(end) ? shift(end, by) : start });
          }} />
          {!all && <TimeField name="startTime" label="From" value={text.fields.startTime} onChange={(startTime) => text.change({ startTime })} />}
          {all ? <><DateField label="Last day" value={last} min={text.fields.start} now={today} weekStart={week} onChange={(day) => text.change({ end: shift(day, 1) })} /><input type="hidden" name="end" value={text.fields.end} /></>
            : <><TimeField name="endTime" label="Until" value={text.fields.endTime} onChange={(endTime) => {
              const { start, startTime, end } = text.fields;
              // An earlier hour means the next morning, and a later one on the same day comes back.
              text.change({ endTime, ...(end === start && endTime <= startTime ? { end: shift(start, 1) } : end === shift(start, 1) && endTime > startTime ? { end: start } : {}) });
            }} />
            {farEnd || text.fields.end !== text.fields.start
              ? <DateField name="end" label="Ends on" value={text.fields.end} min={text.fields.start} now={today} weekStart={week} onChange={(end) => text.change({ end })} />
              : <><input type="hidden" name="end" value={text.fields.end} /><Quiet className="cal-far" onClick={() => showFarEnd(true)}>Ends on another day</Quiet></>}</>}
        </div>
      </>
    );
  }
  if (text.review && !removed)
    return (
      <Sheet close={dismiss} label={fresh && !e ? "New event" : "Event"}>
        {text.review}
      </Sheet>
    );
  return (
    <Sheet close={dismiss} label={fresh && !e ? "New event" : "Event"}>
      <HelpBeforeSave><form
        onInvalid={(ev) => {
          if ((ev.target as HTMLInputElement).name !== "title") {
            ev.preventDefault();
            tell(invalidTime);
          }
        }}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (conflict) return;
          const element = ev.currentTarget;
          const d = new FormData(element);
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
            if (
              !fields.title ||
              !validDay(start) ||
              !validDay(end) ||
              (all
                ? end <= start
                : fields.endsAtMs == null
                  ? end !== start
                  : fields.endsAtMs <= fields.startsAtMs!)
            )
              return fail("validation");
            const repeat = !mock && !all && !e && version.current === undefined && text.fields.repeat;
            const days = repeat === "daily" ? 1 : repeat === "weekly" ? 7 : 0;
            const events = days ? Array.from({ length: days === 1 ? 7 : 4 }, (_, index) => ({
              id: index ? uuid() : id,
              startsAtMs: instant(shift(start, index * days), value(d, "startTime")),
              endsAtMs: time ? instant(shift(end, index * days), time) : null,
            })) : null;
            if (events) {
              for (const [i, event] of events.entries()) {
                const previous = events[i - 1];
                if (previous && (previous.endsAtMs ?? previous.startsAtMs + 1800000) > event.startsAtMs)
                  throw new ScheduleNotice("Choose a shorter event or repeat less often.");
              }
            } else if (!mock && all) {
              const at = await checkDays("event:" + id, start, end);
              if (at != null) {
                fields.startDate = cal.date(at);
                fields.endDate = shift(fields.startDate, (Date.parse(end) - Date.parse(start)) / 86400000);
              }
            } else if (!mock && fields.startsAtMs != null) {
              const start = fields.startsAtMs;
              const at = await checkTime("event:" + id, start, fields.endsAtMs ?? start + 1800000);
              fields.startsAtMs = at;
              if (fields.endsAtMs != null) fields.endsAtMs += at - start;
            }
            const overlap = (events ?? [fields]).flatMap(event => {
              const lo = event.startsAtMs ?? cal.startOfDay(fields.startDate ?? start);
              const hi = event.endsAtMs ?? (all ? cal.startOfDay(fields.endDate ?? end) : lo + 1800000);
              return bands(quiet.settings.rules, lo, hi);
            });
            const question = overlap.length ? "This event overlaps " + overlap[0].names.join(" and ") + ". Save anyway?" : "";
            if (question && !(ask ? await ask(question) : window.confirm(question))) throw new ScheduleNotice("Your event is still here.");
            const creating = version.current === undefined;
            const current = await verifyDraft(
              async () => {
                if (events) {
                  const result = await callToday<{ events: typeof events }>("repeat_events", {
                    title: fields.title, events,
                  });
                  fields.startsAtMs = result.events[0].startsAtMs;
                  fields.endsAtMs = result.events[0].endsAtMs;
                  return;
                }
                return version.current === undefined
                  ? create("calendar_events", fields, id)
                  : mock
                    ? update("calendar_events", id, fields)
                    : editEvent(uid, id, version.current, fields);
              },
              async () => (await client.list(uid, "calendar_events")).find((row) => row._id === id),
              fields,
              version.current,
              uid,
              id,
              (wasRemoved) => {
                version.current = undefined;
                offerSeparate(false);
                setRemoved(wasRemoved);
                setId(uuid());
              },
              (row) => {
                if (!creating) {
                  offerSeparate(false);
                  compare(row);
                  return "This changed in another tab";
                }
                offerSeparate(true);
                version.current = row.updatedAt;
                return (
                  "Already saved as “" +
                  row.title +
                  "” (" +
                  Object.values(defaults(row)).join(" · ") +
                  "). Save again to apply your changes to that event."
                );
              }
            );
            offerSeparate(false);
            told?.({ ids: events ? events.map((one) => one.id) : [id], before: creating ? undefined : (e ?? undefined), after: current });
            // A length editor can reopen before the range refresh completes.
            if (!creating) acknowledge({ ...current, id: current._id, version: current.updatedAt });
            await confirmDraft(drafts, key, id, element, d, async () => {
              version.current = current.updatedAt;
              // Keep the live editor's defaults stable. A reopened draft compares
              // against the version we just wrote, including after a reload.
              const newer = drafts?.pages.get(key);
              if (drafts && newer?.inline === id) {
                drafts.pages.set(key, {
                  ...newer,
                  base: {
                    title: current.title,
                    body: "",
                    schedule: JSON.stringify(defaults(current)),
                  },
                });
                drafts.flush();
              }
            });
          }, finish);
        }}
      >
        {conflict ? (
          <DraftComparison
            saved={{ title: conflict.title, times: Object.values(defaults(conflict)).map(words(cal.timeZone).wall).join(" · ") }}
            title={<Field label="Title" name="title" value={text.title.value} readOnly />}
            times={Object.values(text.fields).map(words(cal.timeZone).wall).join(" · ")}
            keep={() => {
              version.current = conflict.updatedAt;
              compare(undefined);
            }}
            useSaved={finish}
          />
        ) : (
          <>
            {text.notice}
            {fresh ? freshFields() : <>
            <Spoken><Field label="Title" required name="title" {...text.title} /></Spoken>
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
            <div className="tiles cal-event-times" key={String(all)}>
              <Field
                name="start"
                type="date"
                required
                label="Starts"
                value={text.fields.start}
                onChange={(ev) => {
                  const start = ev.target.value;
                  text.change(
                    automaticEnd.current &&
                      !all &&
                      !text.fields.endTime &&
                      text.fields.end === text.fields.start
                      ? { start, end: start }
                      : { start }
                  );
                }}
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
                value={text.fields.end}
                onChange={(ev) => {
                  automaticEnd.current = false;
                  text.change({ end: ev.target.value });
                }}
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
            </>}
            {!all && (text.fields.startTime === "00:00" || text.fields.endTime === "00:00") &&
              <p>00:00 is midnight. Did you mean 12:00?</p>}
            {overlap && <output dir="auto">{overlap}</output>}
            {!mock && !e && !all && version.current === undefined && fresh && (
              <div className="cal-again">
                <p id="cal-again">Again</p>
                {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would take the styles and the lock of a form */}
                <div className="look-choices" role="group" aria-labelledby="cal-again">
                  {([["once", "Once"], ["daily", "Each day, for a week"], ["weekly", "Each week, 4 times"]] as const).map(([key, words]) => (
                    <Choice key={key} pressed={(text.fields.repeat ?? "once") === key} onClick={() => text.change({ repeat: key })}>{words}</Choice>
                  ))}
                </div>
              </div>
            )}
            {!mock && !e && !all && version.current === undefined && !fresh && (
              <Select label="Repeat" name="repeat" {...text.field("repeat")}
                items={{ once: "Once", daily: "Daily for a week", weekly: "Weekly for four weeks" }} />
            )}
          </>
        )}
        {removed && (
          <>
            {e && <p>This changed in another tab</p>}
            <p role="alert">{removedDraft}</p>
          </>
        )}
        {message &&
          message !== removedDraft &&
          (conflict || message !== "This changed in another tab") && <p role="alert">{message}</p>}
        {conflict && <p>Close and reopen to decide later.</p>}
        {!quiet.ready && <output>Quiet times aren’t available yet. You can still save.</output>}
        {fresh ? <div className="cal-do"><Lit type="submit" busy={busy} disabled={!!conflict}>Save</Lit>
          {e && !removed && !conflict && removeIt && <Quiet danger busy={busy} onClick={removeIt}>Remove</Quiet>}</div> : <Button type="submit" className="primary" disabled={busy || !!conflict}>
          Save
        </Button>}
        {canSeparate && (
          <SeparateSave
            busy={busy}
            choose={() => {
              version.current = undefined;
              setId(uuid());
              offerSeparate(false);
              tell("");
            }}
          />
        )}
      </form></HelpBeforeSave>
      {e && !removed && !conflict && !fresh && (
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
