import { useState } from "react";
import { type Details, type Level, type Row, uuid } from "@/lib/insforge/flow/contract";
import { calendar, clock, minutes } from "@/lib/insforge/flow/dates";
import { usePlannerText } from "./Pages";
import { Button, Field, Form, levels, Select, Sheet, To, useFlow, value } from "./ui";

type Block = Row<"time_blocks">;
export function Plan({ day }: { day: string }) {
  const { rows, cal, create, update } = useFlow();
  const plan = rows.day_plans.find((p) => p.localDate === day);
  const intention = usePlannerText("plan:" + day, plan?.intention ?? "", "", {
    energy: plan?.energy ?? "medium",
    top: (plan?.topTaskIds ?? []).join(","),
  });
  const selected = intention.fields.top.split(",").filter(Boolean);
  if (intention.review) return intention.review;
  const ids = selected.filter((id) => rows.tasks.some((task) => task._id === id));
  return (
    <section>
      <Form
        label="Commit plan"
        after={intention.clear}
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
        {intention.notice}
        <Field label="Intention" name="aim" {...intention.title} />
        <Select
          name="energy"
          label="Energy"
          items={levels}
          {...intention.field("energy")}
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
                  intention.change({
                    top: (e.target.checked ? [...ids, r._id] : ids.filter((id) => id !== r._id)).join(","),
                  })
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
export function BlockEditor({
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
  const [id] = useState(uuid);
  const text = usePlannerText("block:" + (b?._id ?? day), b?.title, "", {
    time: clock(b?.startMinute ?? 540),
    minutes: String(b?.durationMinutes ?? 25),
    kind: b?.kind ?? "focus",
    link: b?.taskId ?? b?.habitId ?? "",
  });
  const kind = text.fields.kind as Details["kind"];
  const finish = () => { text.clear(); close(); };
  if (text.review) return <Sheet close={close} label="Time block">{text.review}</Sheet>;
  return (
    <Sheet close={close} label="Time block">
      <Form
        after={finish}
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
        {text.notice}
        <Field label="Title" required name="title" {...text.title} />
        <Field
          name="time"
          type="time"
          label={`Start (${zone})`}
          required
          {...text.field("time")}
        />
        <Field
          name="minutes"
          type="number"
          min={5}
          max={720}
          required
          label="Minutes"
          {...text.field("minutes")}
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
          onChange={(e) => text.change({ kind: e.target.value, link: "" })}
        />
        {!b && (kind === "task" || kind === "habit") && (
          <Select
            label="Link"
            name="link"
            {...text.field("link")}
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
                  finish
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
