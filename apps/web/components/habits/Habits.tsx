import type { Row } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, Missing, Select, To, useFlow, value } from "../flow/ui";
import { usePlannerText } from "../flow/Pages";

function Check({
  habit,
  date,
  compact,
}: {
  habit: Row<"habits">;
  date: string;
  compact?: boolean;
}) {
  const { rows, create, run, remove, screen } = useFlow();
  const check = rows.habit_check_ins.find((c) => c.localDate === date && c.habitId === habit._id);
  return (
    <Button
      aria-label={`${habit.name} ${date}`}
      title={date}
      aria-pressed={!!check}
      onClick={() =>
        run(() =>
          check
            ? remove("habit_check_ins", check._id)
            : create("habit_check_ins", {
                localDate: date,
                habitId: habit._id,
                source: screen === "today" ? "today" : "habits",
                checkedAt: Date.now(),
              })
        )
      }
    >
      {check ? "✓ " : ""}
      {compact ? date.slice(8) : check ? "Checked" : "Check"}
    </Button>
  );
}
export function HabitStrip() {
  const { rows, day, screen } = useFlow();
  if (!rows.habits.length) return <Empty />;
  if (screen === "habits")
    return (
      <div className="collection">
        {rows.habits.map((h) => {
          const checked = new Set(
            rows.habit_check_ins.filter((c) => c.habitId === h._id).map((c) => c.localDate)
          );
          const days = Array.from({ length: 7 }, (_, i) => shift(day, i - 6));
          return (
            <section key={h._id}>
              <div className="line">
                <To screen="habit" className="text tile-title grow" id={h._id}>
                  <bdi>{h.name}</bdi>
                </To>
                <span className="tag">
                  {h.cadence === "daily" ? "Daily" : "Weekly"}
                </span>
              </div>
              <div className="dots" aria-hidden="true">
                {days.map((d) => (
                  <span key={d} data-checked={checked.has(d)} />
                ))}
              </div>
              <div className="line">
                <span className="grow quiet">
                  Last 7 days · {days.filter((d) => checked.has(d)).length}
                  /7
                </span>
                <Check habit={h} date={day} />
              </div>
            </section>
          );
        })}
      </div>
    );
  return (
    <>
      {rows.habits.map((h) => (
        <div className="row" key={h._id}>
          <To screen="habit" className="text grow" id={h._id}>
            <bdi>{h.name}</bdi>
          </To>
          <small>{h.cadence === "daily" ? "Daily" : "Weekly"}</small>
          <Check habit={h} date={day} />
        </div>
      ))}
    </>
  );
}
export function Habits() {
  const { id, rows, day, go, run, update, remove, create } = useFlow();
  const habit = rows.habits.find((r) => r._id === id);
  const draft = usePlannerText("habit:" + (id || "new"), habit?.name, "", {
    cadence: habit?.cadence ?? "daily",
  });
  if (id && !habit) return <Missing back="habits" />;
  if (draft.review) return draft.review;
  return (
    <>
      <Form
        className="line"
        after={draft.clear}
        label={habit ? "Save" : "Add habit"}
        submit={(d) => {
          const fields = {
            name: value(d, "name"),
            cadence: value(d, "cadence") as "daily" | "weekly",
          };
          return habit ? update("habits", id, fields) : create("habits", fields);
        }}
      >
        {draft.notice}
        <Field name="name" required label="Habit" {...draft.title} />
        <Select
          name="cadence"
          label="How often"
          {...draft.field("cadence")}
          items={{ daily: "Daily", weekly: "Weekly" }}
        />
      </Form>
      {habit ? (
        <>
          <h2>Last six weeks</h2>
          <div className="grid7">
            {Array.from({ length: 42 }, (_, i) => shift(day, i - 41)).map((date) => (
              <Check compact key={date} date={date} habit={habit} />
            ))}
          </div>
          <Button
            className="remove"
            onClick={() =>
              run(
                () => remove("habits", id),
                () => go("habits")
              )
            }
          >
            Remove
          </Button>
        </>
      ) : (
        <HabitStrip />
      )}
    </>
  );
}
