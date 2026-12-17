import { useState } from "react";
import { type Details, type Level, type Row, uuid } from "@/lib/insforge/flow/contract";
import { calendar, clock, minutes, shift, week } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, levels, Select, Sheet, To, useFlow, value } from "./ui";

type EventRow = Row<"calendar_events">;
type Block = Row<"time_blocks">;
export function Agenda({
  day,
  edit,
  block,
}: {
  day: string;
  edit?: (r: EventRow) => void;
  block?: (b: Block) => void;
}) {
  const { cal, rows, t, go, mock } = useFlow();
  const events = rows.calendar_events
    .filter((e) => cal.intersects(e, day))
    .sort((a, b) => (a.startsAtMs ?? 0) - (b.startsAtMs ?? 0));
  const blocks = rows.time_blocks
    .filter((b) => b.startsAtMs < cal.at(shift(day, 1)) && b.endsAtMs > cal.at(day))
    .sort((a, b) => a.startMinute - b.startMinute);
  if (!events.length && !blocks.length)
    return <Empty>{t("No plans yet.", "עדיין אין תוכניות.")}</Empty>;
  return (
    <>
      {events.map((e) => (
        <Button key={e._id} className="text" onClick={() => (edit ? edit(e) : go("calendar"))}>
          <small dir="auto">
            {e.startsAtMs != null ? cal.time(e.startsAtMs) : t("All day", "כל היום")}
          </small>
          <bdi>{e.title}</bdi>
        </Button>
      ))}
      {blocks.map((b) => (
        <Button
          className="text"
          key={b._id}
          disabled={!mock && !block}
          onClick={() => (block ? block(b) : go("plan"))}
        >
          <small dir="ltr">
            {cal.time(b.startsAtMs)} – {cal.time(b.endsAtMs)}
          </small>
          <bdi>{b.title}</bdi> ·{" "}
          {b.status === "done"
            ? t("Done", "הושלם")
            : b.status === "skipped"
              ? t("Skipped", "דילוג")
              : t("Planned", "בתכנון")}
        </Button>
      ))}
    </>
  );
}
export function Calendar() {
  const { screen, t, day: today, prefs, cal, rows } = useFlow();
  const [day, set] = useState(today);
  const [mode, view] = useState("day");
  const [event, edit] = useState<EventRow | null>();
  const [block, schedule] = useState<Block | null>();
  const plan = screen === "plan";
  const localDate = new Intl.DateTimeFormat(t("en-GB", "he-IL"), {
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
            day: t("Day", "יום"),
            week: t("Week", "שבוע"),
            month: t("Month", "חודש"),
          }).map(([k, label]) => (
            <Button aria-pressed={mode === k} key={k} onClick={() => view(k)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      <div className="line date-nav">
        <Button onClick={() => move(-1)}>{t("Previous", "הקודם")}</Button>
        <Field
          type="date"
          label={t("Date", "תאריך")}
          value={day}
          onChange={(e) => {
            if (e.target.value) set(e.target.value);
          }}
        />
        <Button onClick={() => move(1)}>{t("Next", "הבא")}</Button>
      </div>
      {mode !== "day" && (
        <div className="grid7">
          {days.slice(0, 7).map((d) => (
            <small key={d}>
              {new Intl.DateTimeFormat(t("en", "he"), { weekday: "short", timeZone: "UTC" }).format(
                new Date(d)
              )}
            </small>
          ))}
          {days.map((d) => {
            const count =
              rows.calendar_events.filter((e) => cal.intersects(e, d)).length +
              rows.time_blocks.filter((b) => b.localDate === d).length;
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
              <Button onClick={() => schedule(null)}>{t("Schedule block", "תזמון מקטע")}</Button>
            ) : (
              <Button className="primary" onClick={() => edit(null)}>
                {t("Add event", "הוספת אירוע")}
              </Button>
            )}
            <To screen={plan ? "calendar" : "plan"} />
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
  const { t, cal, run, remove, create, update } = useFlow();
  const [all, set] = useState(!!e?.startDate);
  return (
    <Sheet close={close} label={t("Event", "אירוע")}>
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
        <Field label={t("Title", "כותרת")} required name="title" defaultValue={e?.title} />
        <label>
          <input type="checkbox" checked={all} onChange={() => set(!all)} />
          {t("All day", "כל היום")}
        </label>
        <div className="tiles" key={String(all)}>
          <Field
            name="start"
            type="date"
            required
            label={t("Starts", "התחלה")}
            defaultValue={e?.startDate ?? (e?.startsAtMs != null ? cal.date(e.startsAtMs) : day)}
          />
          {!all && (
            <Field
              name="startTime"
              type="time"
              required
              label={t("Start time", "שעת התחלה")}
              defaultValue={e?.startsAtMs != null ? cal.time(e.startsAtMs) : "09:00"}
            />
          )}
          <Field
            name="end"
            type="date"
            required
            label={all ? t("Ends before", "עד לתאריך (לא כולל)") : t("Ends", "סיום")}
            defaultValue={
              e?.endDate ?? (e?.endsAtMs != null ? cal.date(e.endsAtMs) : all ? shift(day, 1) : day)
            }
          />
          {!all && (
            <Field
              name="endTime"
              type="time"
              label={t("End time (optional)", "שעת סיום (רשות)")}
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
          {t("Remove event", "הסרת אירוע")}
        </Button>
      )}
    </Sheet>
  );
}
function Plan({ day }: { day: string }) {
  const { rows, t, cal, create, update } = useFlow();
  const plan = rows.day_plans.find((p) => p.localDate === day);
  const [selected, set] = useState(plan?.topTaskIds ?? []);
  const ids = selected.filter((id) => rows.tasks.some((task) => task._id === id));
  return (
    <section>
      <Form
        label={t("Commit plan", "אישור התוכנית")}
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
        <Field label={t("Intention", "כוונה")} name="aim" defaultValue={plan?.intention ?? ""} />
        <Select
          name="energy"
          label={t("Energy", "אנרגיה")}
          items={levels(t)}
          defaultValue={plan?.energy ?? "medium"}
        />
        <h3>{t("Top three", "שלוש המשימות החשובות")}</h3>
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
  const { client, uid, t, rows, cal, run } = useFlow();
  const date = b?.localDate ?? day;
  const zone = rows.day_plans.find((plan) => plan.localDate === date)?.timezone ?? cal.timeZone;
  const [kind, set] = useState<Details["kind"]>(b?.kind ?? "focus");
  const [id] = useState(uuid);
  return (
    <Sheet close={close} label={t("Time block", "מקטע זמן")}>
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
        <Field label={t("Title", "כותרת")} name="title" required defaultValue={b?.title} />
        <Field
          name="time"
          type="time"
          label={t("Start", "התחלה") + " (" + zone + ")"}
          required
          defaultValue={clock(b?.startMinute ?? 540)}
        />
        <Field
          name="minutes"
          type="number"
          min={5}
          max={720}
          required
          label={t("Minutes", "דקות")}
          defaultValue={b?.durationMinutes ?? 25}
        />
        <Select
          label={t("Kind", "סוג")}
          disabled={!!(b?.habitId || b?.taskId)}
          items={{
            focus: t("Focus", "מיקוד"),
            task: t("Task", "משימה"),
            habit: t("Habit", "הרגל"),
            break: t("Break", "הפסקה"),
            other: t("Other", "אחר"),
          }}
          value={kind}
          onChange={(e) => set(e.target.value as Details["kind"])}
        />
        {!b && (kind === "task" || kind === "habit") && (
          <Select
            label={t("Link", "קישור")}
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
                ? t("Finish", "סיום")
                : status === "skipped"
                  ? t("Skip", "דילוג")
                  : t("Reopen", "פתיחה מחדש")}
            </Button>
          ))}
          <Button
            className="remove"
            onClick={() => {
              if (confirm(t("Remove this block permanently?", "להסיר את המקטע לצמיתות?")))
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
            {t("Remove", "הסרה")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
