import { useLayoutEffect, useRef, useState } from "react";
import { PickField } from "../../look/PickField";
import { Button, Field } from "../../flow/ui";

import { Help, type useHelpGate, type Warning } from "../../coach-crisis/Help";
import { calendar } from "../../../lib/insforge/flow/dates";
import { uuid } from "../../../lib/insforge/flow/contract";
import {
  current,
  quick,
  slot,
  type Rule,
  validRule,
  weekdays,
  words,
} from "../../../lib/parts/repeat/schedule";
import type { Task } from "../../../lib/parts/repeat/tasks";

export function defaultRule(zone: string): Rule {
  const start = calendar(zone).date();
  return {
    start,
    time: "09:00",
    kind: "daily",
    days: [new Date(start).getUTCDay()],
    every: 2,
    zone,
  };
}
type Gate = ReturnType<typeof useHelpGate>;
function InlineHelp({ help, gate }: { help: Warning; gate: Gate }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    box.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, []);
  return (
    <div ref={box} style={{ flexBasis: "100%" }}>
      <Help typing hint={help.hint} close={() => gate.close(help)} />
    </div>
  );
}
function focusHelp(form: HTMLFormElement) {
  form.querySelector<HTMLAnchorElement>('a[href="tel:101"]')?.focus();
}

export function Quick({
  gate,
  line,
  set,
  zone,
  open,
}: {
  gate: Gate;
  line: string;
  set: (s: string) => void;
  zone: string;
  open: (task: Task) => void;
}) {
  const help = gate.read("", [], line);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (help) return focusHelp(e.currentTarget);
        if (!line.trim()) return;
        const { title, rule } = quick(line, defaultRule(zone));
        open({
          id: uuid(),
          version: 0,
          title,
          series: { rule, cursor: slot(rule, rule.start) },
          steps: [],
          status: "todo",
          completedAt: null,
          dueAt: null,
          dueOn: null,
        });
      }}
    >
      <Field
        name="goal"
        label="What comes back?"
        value={line}
        onChange={(e) => set(e.target.value)}
        placeholder="bins every tuesday 8pm"
        maxLength={500}
        required
      />
      {help && <InlineHelp help={help} gate={gate} />}
      <Button className="primary" type="submit">
        Set repeat
      </Button>
    </form>
  );
}

export type Fields = {
  title: string;
  steps: Task["steps"];
  rule: Rule;
  oneOff: boolean;
  once: { day: string; time: string };
  changedRule: boolean;
};
export function Editor({
  gate,
  initial,
  keep,
  task,
  zone,
  save,
  cancel,
  move,
  rhythm,
}: {
  gate: Gate;
  initial?: Fields;
  keep: (fields: Fields) => void;
  task: Task;
  zone: string;
  save: (t: Task) => void;
  cancel: () => void;
  move: boolean;
  /** Opened to give this task a rhythm, so the form begins with it. */
  rhythm?: boolean;
}) {
  const [oneOff, only] = useState(initial?.oneOff ?? (!!task.version && !task.series && !rhythm));
  const [title, setTitle] = useState(initial?.title ?? task.title);
  const [steps, setSteps] = useState(initial?.steps ?? task.steps);
  const [rule, set] = useState(() => initial?.rule ?? task.series?.rule ?? defaultRule(zone));
  const [changedRule, mark] = useState(initial?.changedRule ?? false);
  const [once, setOnce] = useState(
    () =>
      initial?.once ??
      (task.series ? current(task.series, Date.now()) : { day: rule.start, time: rule.time })
  );
  const [error, warn] = useState("");
  const [field, at] = useState("");
  const help = gate.read(steps.map((s) => s.text).join("\n"), [], title);
  const inline = help && <InlineHelp help={help} gate={gate} />;
  useLayoutEffect(() => {
    keep({ title, steps, rule, oneOff, once, changedRule });
  }, [keep, title, steps, rule, oneOff, once, changedRule]);
  const update = (patch: Partial<Rule>) => {
    mark(true);
    set({ ...rule, ...patch });
  };
  const valid = validRule(rule);
  const today = calendar(
    move && task.series ? task.series.rule.zone : valid ? rule.zone : zone
  ).date();
  // Editing words or steps must not bring a skipped task back or cancel a one-time move.
  const unchanged = changedRule ? null : task.series;
  const first = unchanged
    ? current(unchanged, Date.now()).day
    : valid
      ? slot(rule, rule.start > today ? rule.start : today)
      : "";
  if (move && task.series)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (help) return focusHelp(e.currentTarget);
          if (task.series)
            save({ ...task, series: { ...task.series, move: { day: once.day, time: once.time } } });
        }}
      >
        <h3>Move just this one</h3>
        {inline}
        <p dir="auto">{title}</p>
        <PickField
          label="Day"
          type="date"
          min={today}
          required
          value={once.day}
          onChange={(e) => setOnce({ ...once, day: e.target.value })}
        />
        <PickField
          label="Time"
          type="time"
          required
          value={once.time}
          onChange={(e) => setOnce({ ...once, time: e.target.value })}
        />
        <p>
          {rule.zone} · Then back to {words(rule).toLowerCase()}.
        </p>
        <div>
          <Button type="submit" className="primary">
            Move once
          </Button>
          <Button onClick={cancel}>Cancel</Button>
        </div>
      </form>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (help) return focusHelp(e.currentTarget);
        if (!title.trim() || steps.some((step) => !step.text.trim()))
          return warn("Write a task and fill in each step.");
        if (oneOff) return save({ ...task, title, steps, series: null });
        if (!valid) return warn("Check the days, time and time zone.");
        save({
          ...task,
          title,
          steps,
          series: unchanged ?? { rule, cursor: first },
          status: task.status === "done" ? "todo" : task.status,
          completedAt: null,
        });
      }}
    >
      <h3>
        {task.version ? (oneOff ? "Edit task" : rhythm && !task.series ? "Choose a rhythm" : "Change this and later tasks") : "Choose a rhythm"}
      </h3>
      <Field
        label="Task"
        value={title}
        onChange={(e) => {
          at("");
          setTitle(e.target.value);
        }}
        maxLength={500}
        required
      />
      {!steps.some((step) => step.id === field) && inline}
      {!task.series && (
        <label>
          <input type="checkbox" checked={oneOff} onChange={(e) => only(e.target.checked)} />
          Just this task
        </label>
      )}
      {!oneOff && (
        <>
          <label>
            How often?
            <select
              value={rule.kind}
              onChange={(e) => update({ kind: e.target.value as Rule["kind"] })}
            >
              <option value="daily">Every day</option>
              <option value="weekly">On chosen days</option>
              <option value="interval">Every few days</option>
              <option value="monthly">Every month</option>
              <option value="after">Some days after I finish</option>
            </select>
          </label>
          {rule.kind === "weekly" && (
            <fieldset>
              <legend>Which days?</legend>
              <div>
                {weekdays.map((day, i) => (
                  <label key={day}>
                    <input
                      type="checkbox"
                      checked={rule.days.includes(i)}
                      onChange={(e) =>
                        update({
                          days: e.target.checked
                            ? [...rule.days, i].sort()
                            : rule.days.filter((n) => n !== i),
                        })
                      }
                    />
                    {day}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {(rule.kind === "after" || rule.kind === "interval") && (
            <Field
              label="Days between tasks"
              type="number"
              min={1}
              max={365}
              required
              value={rule.every || ""}
              onChange={(e) => update({ every: Number(e.target.value) })}
            />
          )}
          <div>
            <PickField
              type="date"
              label="Start on"
              required
              value={rule.start}
              onChange={(e) => update({ start: e.target.value })}
            />
            <PickField
              type="time"
              label="Time"
              required
              value={rule.time}
              onChange={(e) => update({ time: e.target.value })}
            />
          </div>
          {rule.kind === "monthly" && Number(rule.start.slice(8)) > 28 && (
            <p>Short months use their last day.</p>
          )}
          <label>
            Time zone
            <select dir="ltr" value={rule.zone} onChange={(e) => update({ zone: e.target.value })}>
              {[...new Set([zone, rule.zone, "UTC", ...Intl.supportedValuesOf("timeZone")])].map(
                (z) => (
                  <option key={z}>{z}</option>
                )
              )}
            </select>
          </label>
        </>
      )}
      {steps.map((step, i) => (
        <div key={step.id}>
          <Field
            label={"Step " + (i + 1)}
            value={step.text}
            maxLength={500}
            required
            onChange={(e) => {
              at(step.id);
              setSteps(steps.map((s) => (s === step ? { ...s, text: e.target.value } : s)));
            }}
          />
          {field === step.id && inline}
          <Button
            aria-label={"Remove step " + (i + 1)}
            onClick={() => setSteps(steps.filter((s) => s !== step))}
          >
            Remove
          </Button>
        </div>
      ))}
      {steps.length < 100 && (
        <Button onClick={() => setSteps([...steps, { id: uuid(), text: "", completed: false }])}>
          Add a step
        </Button>
      )}
      {!oneOff && valid && (
        <p aria-live="polite">
          {words(rule)} · Next{" "}
          <bdi>
            {first} {unchanged?.move?.time ?? rule.time}
          </bdi>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div>
        <Button className="primary" type="submit">
          {task.version ? "Save changes" : "Save task"}
        </Button>
        <Button onClick={cancel}>Cancel</Button>
      </div>
    </form>
  );
}
