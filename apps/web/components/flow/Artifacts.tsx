import { useEffect, useState, type ReactNode } from "react";
import {
  artifact,
  proposedView,
  views,
  viewNames,
  type Block,
  type View,
} from "../../lib/dashboards/definition";
import { dayWords } from "../../lib/dashboards/words";
import type { Item } from "../../lib/dashboards/data";
import { shift } from "../../lib/insforge/flow/dates";
import { Button, useFlow } from "./ui";
import { Mascot } from "./Zen";
import "./areas/artifacts.css";

export const libraryOn = process.env.NEXT_PUBLIC_ARTIFACT_LIBRARY !== "off";
const local = new Set<View>(["timer", "breathe", "countdown", "mood", "knob", "stepper"]);
const messages = {
  empty: "Nothing here yet.",
  loading: "Loading this artifact…",
  error: "This artifact couldn’t load.",
  offline: "Offline. Reconnect to load this artifact.",
};
type State = "ready" | keyof typeof messages;
function samples(view: View, day: string): Item[] {
  const tasks = ["Sketch the cover", "Print a proof", "Choose the paper"].map((text, i) => ({
    text,
    done: i === 2,
  }));
  switch (views[view][2]) {
    case "checks":
    case "minutes":
      return [2, 5, 0, 3, 7, 4, 6].map((value, i) => ({
        text: shift(day, i - 6),
        value: view === "line" || view === "bar" || view === "compare" ? value * 5 : value,
      }));
    case "cards":
      return [
        { text: "What makes green?", detail: "Blue and yellow paint" },
        { text: "What makes orange?", detail: "Red and yellow paint" },
        { text: "What makes purple?", detail: "Red and blue paint" },
      ];
    case "events":
      return ["Open studio", "Paper delivery", "Print workshop"].map((text, i) => ({
        text,
        detail: ["09:00", "14:30", "Friday"][i],
        value: i === 2 ? 3 : 0,
      }));
    case "goals":
      return [
        { text: "Sketchbook", detail: "60%" },
        { text: "Postcard series", detail: "25%" },
      ];
    case "notes":
      return [{ text: "Print notes", detail: "Try a thinner wash of indigo on the second proof." }];
    case "projects":
      return [{ text: "A spring print series" }];
    case "open":
    case "energy":
      return tasks.slice(0, 2);
    default:
      return tasks;
  }
}
export function Gallery({
  add,
  full,
  name,
  close,
}: {
  add: (b: Block) => void;
  full: boolean;
  name: string;
  close: () => void;
}) {
  const { day } = useFlow();
  const [view, pick] = useState<View>("line");
  const [state, show] = useState<State>("ready");
  const [coach, suggest] = useState(false);
  const index = viewNames.indexOf(view);
  function choose(next: View) {
    pick(next);
    suggest(false);
    show("ready");
  }
  return (
    <section className="art-gallery art-enter" aria-label="Artifact gallery">
      <div className="art-row">
        <h2>Artifact gallery</h2>
        <Button onClick={close}>Back to dashboards</Button>
      </div>
      <div className="art-grid">
        <div className="art-controls">
          <label>
            Try an artifact
            <select value={view} onChange={(e) => choose(e.target.value as View)}>
              {viewNames.map((v, i) => (
                <option key={v} value={v}>
                  {i + 1} · {views[v][0]}
                </option>
              ))}
            </select>
          </label>
          <div className="art-row">
            <Button
              onClick={() => choose(viewNames[(index + viewNames.length - 1) % viewNames.length])}
            >
              Previous
            </Button>
            <Button onClick={() => choose(viewNames[(index + 1) % viewNames.length])}>Next</Button>
          </div>
          <label>
            Preview state
            <select value={state} onChange={(e) => show(e.target.value as State)}>
              {["ready", ...Object.keys(messages)].map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <Button
            onClick={() => {
              const proposal = proposedView(artifact("checklist"));
              if (!proposal) return;
              choose(proposal);
              suggest(true);
            }}
          >
            Ask the coach
          </Button>
        </div>
        <div className="dash-block">
          <p>
            Example data · {index + 1} of {viewNames.length}
          </p>
          <h3 aria-live="polite">
            {coach ? "Coach suggestion · " : ""}
            {views[view][0]}
          </h3>
          {coach && <p>Try a short checklist to see what’s on today’s plan.</p>}
          <Artifact key={view} view={view} items={samples(view, day)} state={state} example />
          <p>
            {full
              ? "This dashboard has 12 blocks. Remove one to make room."
              : "Review changes to “" + name + "” before saving. Examples stay here."}
          </p>
          <div className="art-row">
            {!full && (
              <Button className="primary" onClick={() => add(artifact(view))}>
                Add to my dashboard
              </Button>
            )}
            {coach && <Button onClick={() => choose("line")}>Decline</Button>}
          </div>
        </div>
      </div>
    </section>
  );
}

function Clock({ view }: { view: View }) {
  const [running, start] = useState<number>();
  const [seconds, set] = useState(0);
  useEffect(() => {
    if (!running) return;
    const origin = running;
    const handle = setInterval(() => {
      const elapsed = Math.floor((Date.now() - origin) / 1000);
      set(view === "countdown" ? Math.min(elapsed, 60) : elapsed);
      if (view === "countdown" && elapsed >= 60) start(undefined);
    }, 250);
    return () => clearInterval(handle);
  }, [running, view]);
  const t = view === "countdown" ? 60 - seconds : seconds;
  const done = view === "countdown" && !t;
  return (
    <>
      <div className="art-row">
        {view === "timer" && (
          <span className="art-beat art-change" data-beat={running ? seconds % 2 : undefined}>
            <Mascot />
          </span>
        )}
        <strong className="art-value" role="timer">
          {Math.floor(t / 60)}:{String(t % 60).padStart(2, "0")}
        </strong>
        {view === "breathe" && (
          <output>
            {!running ? "At your own pace" : seconds % 8 < 4 ? "Breathe in" : "Breathe out"}
          </output>
        )}
        {done && <output className="art-done">Time’s up</output>}
      </div>
      <div className="art-row">
        {!done && (
          <Button onClick={() => start(running ? undefined : Date.now() - seconds * 1000)}>
            {running ? "Pause" : seconds ? "Resume" : "Start"}
          </Button>
        )}
        <Button
          onClick={() => {
            start(undefined);
            set(0);
          }}
        >
          Reset
        </Button>
      </div>
    </>
  );
}
function Scale({ name, dial = false }: { name: string; dial?: boolean }) {
  const [n, set] = useState(5);
  return (
    <label>
      {name} · {n} of 10
      {dial && (
        <span
          aria-hidden="true"
          className="art-dial art-change"
          style={{ transform: "rotate(" + (n * 27 - 135) + "deg)" }}
        />
      )}
      <input
        aria-label={name}
        type="range"
        min="0"
        max="10"
        value={n}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
function Week({ view, items, day }: { view: View; items: Item[]; day: string }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(day, i - 6));
  const values = days.map((d) => items.find((x) => x.text === d)?.value ?? 0);
  const max = Math.max(1, ...values);
  if (view === "compare")
    return (
      <div className="art-row">
        {[0, 6].map((i) => (
          <div key={i}>
            {dayWords(days[i], day)}
            <strong className="art-value">{values[i]} min</strong>
          </div>
        ))}
      </div>
    );
  if (view === "bestRun") {
    let best = 0,
      run = 0;
    for (const n of values) {
      run = n ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return (
      <>
        <strong className="art-value">
          {best} {best === 1 ? "day" : "days"}
        </strong>
        <p>Every check-in counts. Rest days are welcome.</p>
      </>
    );
  }
  const focus = view === "line" || view === "bar";
  return (
    <figure>
      <figcaption>{focus ? "Focus minutes" : "Habit check-ins"} · last 7 days</figcaption>
      {view === "line" && (
        <svg aria-hidden="true" viewBox="0 0 280 100" className="art-line">
          {[20, 50, 80].map((y) => (
            <path key={y} d={"M20 " + y + " h240"} stroke="var(--tp-line)" />
          ))}
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            points={values.map((n, i) => [20 + i * 40, 90 - (80 * n) / max].join(",")).join(" ")}
          />
          {values.map((n, i) => (
            <circle
              key={days[i]}
              cx={20 + i * 40}
              cy={90 - (80 * n) / max}
              r="4"
              fill="currentColor"
            />
          ))}
        </svg>
      )}
      <ol className="art-week">
        {values.map((n, i) => (
          <li key={days[i]}>
            {view !== "line" && (
              <span
                aria-hidden="true"
                className="art-mark art-change"
                style={{
                  height: view === "bar" ? (n / max) * 120 : 30,
                  opacity: view === "heat" ? 0.08 + (0.92 * n) / max : n ? 1 : 0.08,
                  borderRadius: view === "habits" ? "50%" : 0,
                }}
              />
            )}
            <b>{n}</b>
            <time dateTime={days[i]}>
              <span className="sr-only">{dayWords(days[i], day)}</span>
              <span aria-hidden="true">{days[i].slice(-2)}</span>
            </time>
          </li>
        ))}
      </ol>
    </figure>
  );
}
function Cards({ items, quiz }: { items: Item[]; quiz: boolean }) {
  const [index, next] = useState(0);
  const [answer, set] = useState<string>();
  const card = items[index % items.length];
  const choices = Array.from(
    new Set([card.detail, ...items.map((i) => i.detail)].filter((s): s is string => !!s))
  )
    .slice(0, 4)
    .sort();
  return (
    <>
      <p>{card.text}</p>
      {quiz && card.detail && choices.length > 1 ? (
        choices.map((c) => (
          <Button key={c} onClick={() => set(c)}>
            {c}
          </Button>
        ))
      ) : (
        <Button onClick={() => set(card.detail ?? "")}>Reveal answer</Button>
      )}
      <output>
        {answer !== undefined &&
          (answer === (card.detail ?? "")
            ? (quiz && card.detail ? "Correct · " : "") + (card.detail || "No answer yet")
            : "Try again")}
      </output>
      <Button
        onClick={() => {
          next((index + 1) % items.length);
          set(undefined);
        }}
      >
        Next card
      </Button>
    </>
  );
}
function Interactive({ view, items, example }: { view: View; items: Item[]; example: boolean }) {
  const { go, run, tick } = useFlow();
  const [n, set] = useState(0);
  const [checks, change] = useState(items.map((i) => !!i.done));
  switch (view) {
    case "timer":
    case "countdown":
    case "breathe":
      return <Clock view={view} />;
    case "mood":
      return (
        <>
          <Scale name="Mood" />
          <Scale name="Energy" />
        </>
      );
    case "knob":
      return <Scale name="Focus" dial />;
    case "stepper":
      return (
        <div className="art-row">
          <Button onClick={() => set(Math.max(0, n - 1))} aria-label="One less round">
            −
          </Button>
          <output>{n} rounds</output>
          <Button onClick={() => set(n + 1)} aria-label="One more round">
            +
          </Button>
        </div>
      );
    case "quiz":
    case "flash":
      return <Cards items={items} quiz={view === "quiz"} />;
    case "checklist":
      return (
        <>
          {items.map((i, j) => (
            <label key={i.task?._id ?? j}>
              <input
                type="checkbox"
                checked={example ? checks[j] : !!i.done}
                onChange={() => {
                  const task = i.task;
                  if (example) change(checks.map((v, k) => (k === j ? !v : v)));
                  else if (task) run(() => tick(task));
                }}
              />{" "}
              {i.text}
            </label>
          ))}
        </>
      );
    case "link":
      return (
        <>
          <strong>{items[0].text}</strong>
          <Button onClick={() => go("projects")}>Open projects ↗</Button>
        </>
      );
    default:
      return <TaskPicker items={items} decide={view === "decide"} />;
  }
}

function Decision() {
  const [quick, prefer] = useState(false);
  const [important, priority] = useState(false);
  return (
    <>
      <label>
        <input type="checkbox" checked={important} onChange={() => priority(!important)} />{" "}
        Important today
      </label>
      <label>
        <input type="checkbox" checked={quick} onChange={() => prefer(!quick)} /> Fits the
        time available
      </label>
      <output>
        {important
          ? quick
            ? "Try it now"
            : "Choose a smaller first step"
          : quick
            ? "Keep it as an option"
            : "Consider it another day"}
      </output>
    </>
  );
}

function TaskPicker({ items, decide }: { items: Item[]; decide: boolean }) {
  // Gallery examples have unique titles and no database row.
  const key = (item: Item) => item.task?._id ?? item.text;
  const [id, select] = useState(() => key(items[0]));
  const selected = items.find((item) => key(item) === id) ?? items[0];
  if (key(selected) !== id) select(key(selected));
  return (
    <>
      <label>
        Choose a task
        <select value={id} onChange={(e) => select(e.target.value)}>
          {items.map((item) => (
            <option key={key(item)} value={key(item)}>
              {item.text} {item.detail}
            </option>
          ))}
        </select>
      </label>
      {decide ? <Decision key={id} /> : <output>{selected.text}</output>}
    </>
  );
}

export const limitedViews = new Set<View>([
  "checklist", "kanban", "timeline", "calendar", "table", "picker", "decide", "flash", "quiz",
]);

export function Artifact({
  view,
  limit,
  items,
  state = "ready",
  example = false,
  preview = false,
}: {
  view: View;
  limit?: number;
  items: Item[];
  state?: State;
  example?: boolean;
  preview?: boolean;
}) {
  const { day } = useFlow();
  const available = view === "timeline" ? items.filter((i) => i.value === 0) : items;
  const rows = limitedViews.has(view) ? available.slice(0, limit) : available;
  // A connectivity change must not reset an active clock or session control.
  const detached = !example && local.has(view);
  const cached = !example && state === "offline" && rows.length > 0;
  if (!detached && !cached && (state !== "ready" || (!local.has(view) && !rows.length)))
    return (
      <p role={state === "error" ? "alert" : "status"}>
        {messages[state === "ready" ? "empty" : state]}
      </p>
    );
  const done = rows.filter((i) => i.done).length;
  const percent = Math.round((done / Math.max(1, rows.length)) * 100);
  function content(): ReactNode {
    switch (view) {
      case "line":
      case "bar":
      case "habits":
      case "heat":
      case "bestRun":
      case "compare":
        return <Week {...{ view, items, day }} />;
      case "ring":
      case "progress":
        return (
          <div className="art-row">
            {view === "ring" ? (
              <svg aria-hidden="true" viewBox="0 0 100 100" width="100">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  stroke="var(--tp-line)"
                  fill="none"
                  strokeWidth="9"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  pathLength="100"
                  strokeDasharray={percent + " 100"}
                  transform="rotate(-90 50 50)"
                  stroke="currentColor"
                  fill="none"
                  strokeWidth="9"
                />
              </svg>
            ) : (
              <progress aria-label="Tasks done" max={rows.length} value={done} />
            )}
            <strong>
              {done} of {rows.length} done
            </strong>
          </div>
        );
      case "number":
        return <strong className="art-value">{rows.length}</strong>;
      case "kanban":
        return (
          <div className="art-lanes">
            {["To do", "Doing", "Done"].map((title, j) => (
              <div key={title}>
                <strong>{title}</strong>
                {rows
                  .filter(
                    (i, k) =>
                      (i.done
                        ? 2
                        : i.task?.status === "in_progress" || (example && k === 1)
                          ? 1
                          : 0) === j
                  )
                  .map((i, k) => (
                    <p key={k}>{i.text}</p>
                  ))}
              </div>
            ))}
          </div>
        );
      case "calendar":
        return (
          <ol className="dash-days">
            {Array.from({ length: 7 }, (_, j) => (
              <li key={j}>
                <strong>{dayWords(shift(day, j), day)}</strong>
                {rows
                  .filter((i) => i.value === j)
                  .map((i, k) => (
                    <p key={k}>{i.text}</p>
                  ))}
              </li>
            ))}
          </ol>
        );
      case "timeline":
        return (
          <ol>
            {rows.map((i, j) => (
              <li key={j}>
                <strong>{i.detail}</strong> · {i.text}
              </li>
            ))}
          </ol>
        );
      case "table":
        return (
          <table>
            <thead>
              <tr>
                <th>Goal</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i, j) => (
                <tr key={j}>
                  <td>{i.text}</td>
                  <td>{i.detail ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      case "note":
        return (
          <article>
            <strong>{rows[0].text}</strong>
            <p className="whitespace-pre-wrap">{rows[0].detail}</p>
          </article>
        );
      default:
        return preview && view === "checklist" ? (
          <ul>
            {rows.map((i) => (
              <li key={i.task?._id}>
                {i.text} · {i.done ? "Done" : "Open"}
              </li>
            ))}
          </ul>
        ) : (
          <Interactive view={view} items={rows} example={example} />
        );
    }
  }
  return (
    <div className="art-piece art-enter">
      {state === "offline" && (
        <output className="block">{detached ? "Offline · available on this device" : "Offline · showing last loaded data"}</output>
      )}
      {content()}
      {rows.length < available.length && <small>Showing {rows.length} of {available.length}</small>}
      {local.has(view) && <p>For this session only</p>}
    </div>
  );
}
