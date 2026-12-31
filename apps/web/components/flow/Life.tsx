import { AnswerText } from "@/components/coach-crisis/Help";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { crisis } from "@/lib/ai/crisis";
import { line } from "@/lib/ai/dose";
import { heldDrafts } from "@/lib/self/morning";
import { tabSessionStore, TASK_DRAFT_TTL_MS } from "@/lib/task-draft-session";
import { reason, uuid, validId, type Fields, type Row } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { shift } from "@/lib/insforge/flow/dates";

import { useContext, useEffect, useRef, useState } from "react";
import { Area, Button, Empty, Field, Form, Links, Missing, Select, Sheet, To, elapsed, useFlow, value } from "./ui";

import { Drafts, hasPageDraft, pageDrafts, RemovedDrafts, usePlannerText } from "./Pages";
import { Item, ItemGroup } from "@/components/ui/item";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Progress } from "@/components/ui/progress";
import { ChevronRight, ListChecks } from "lucide-react";
import { DayRing, dayWords } from "../habits/DayRing";
import { Mascot } from "./Zen";

import { Habits } from "../habits/Habits";
export { HabitStrip } from "../habits/Habits";

export function Life() {
  const { screen } = useFlow();
  if (screen === "tracking") return <><PrivatePlace /><Tracking /></>;
  if (screen === "movement" || screen === "breathwork")
    return <Exercise breath={screen === "breathwork"} />;
  if (screen === "routine" || screen === "routines") return <Routines />;
  if (screen === "goal" || screen === "goals" || screen === "progress") return <Goals />;
  return <Habits />;
}
function Routines() {
  const { rows, id, update, remove, create, run, go } = useFlow();
  const [step, move] = useState(0);
  const routine = rows.flow_items.find((r) => r._id === id);
  const draft = usePlannerText("routine:" + (id || "new"), routine?.title, routine?.body);
  if (id && !routine) return <Missing back="routines" />;
  if (draft.review) return draft.review;
  const steps = routine?.body.split("\n").filter((s) => s.trim()) ?? [];
  return (
    <div className="habit-layout">
      <div>
        {routine ? (
          <div className="stack">
            <h2 dir="auto">{routine.title}</h2>
            <Progress aria-label={routine.title} value={step} max={steps.length || 1} />
            <span className="quiet">{step} of {steps.length} done</span>
            <h2 aria-live="polite" dir="auto">{steps[step] ?? "All done"}</h2>
            <div className="line">
              <Button className="primary" disabled={step === steps.length} onClick={() => move(step + 1)}>
                Next
              </Button>
              <Button onClick={() => move(0)}>Restart</Button>
            </div>
          </div>
        ) : rows.flow_items.length ? (
          <ItemGroup>
            {rows.flow_items.map((r) => {
              const lines = r.body.split("\n").filter((line) => line.trim());
              return (
                <Item role="listitem" key={r._id}>
                  <ListChecks aria-hidden="true" />
                  <To id={r._id} screen="routine" className="text grow">
                    <span className="habit-name grow">
                      <strong><bdi>{r.title}</bdi></strong>
                      <small>{lines.length} {lines.length === 1 ? "step" : "steps"}. First: <bdi>{lines[0]}</bdi></small>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </To>
                </Item>
              );
            })}
          </ItemGroup>
        ) : (
          <Empty>What you add will show up here. Name a routine and write one step per line.</Empty>
        )}
      </div>
      <aside>
        <Card className="habit-peek">
          <h2>{routine ? "Edit" : "New routine"}</h2>
          <Form
            primary={!routine}
            after={() => {
              draft.clear();
              move(0);
            }}
            label={routine ? "Save" : "Add routine"}
            submit={(d) => {
              const fields = {
                title: value(d, "title"),
                body: value(d, "body")
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .join("\n"),
              };
              return routine
                ? update("flow_items", id, fields)
                : create("flow_items", { ...fields, enabled: true, kind: "routine" });
            }}
          >
            {draft.notice}
            <Field
              name="title"
              required
              maxLength={200}
              label="Name"
              {...draft.title}
            />
            <Area
              name="body"
              required
              maxLength={20000}
              label="One step per line"
              {...draft.description}
            />
          </Form>
          {routine && (
            <Button
              className="remove"
              onClick={() =>
                run(
                  () => remove("flow_items", id),
                  () => go("routines")
                )
              }
            >
              Remove
            </Button>
          )}
        </Card>
      </aside>
    </div>
  );
}
function Goals() {
  const { rows, screen, id, cal, run, go, create, update, remove } = useFlow();
  const goal = rows.goals.find((r) => r._id === id);
  const draft = usePlannerText("goal:" + (id || "new"), goal?.title, goal?.description ?? "", {
    date: goal?.targetDate != null ? cal.date(goal.targetDate) : "",
    progress: String(goal?.progressPercent ?? 0),
    status: goal?.status ?? "active",
  });
  if (id && !goal) return <><RemovedDrafts kind="goal" /><Missing back="goals" /></>;
  if (draft.review) return draft.review;
  const progress = screen === "progress";
  return (
    <div className="habit-layout">
      <div className="stack">
        {!id && <RemovedDrafts kind="goal" />}
        {progress ? (
          <h2>{rows.goals.filter((g) => g.status === "completed").length} / {rows.goals.length} completed</h2>
        ) : <To className="link" screen="progress" />}
        {!rows.goals.length && (
          <Empty>What you add will show up here. {progress ? "Open Goals to add one." : "Give your first goal a name."}</Empty>
        )}
        {(["active", "completed", "archived"] as const).map(status => {
          const group = rows.goals.filter(g => (g.status ?? "active") === status);
          return group.length > 0 && (
            <div className="habit-group" key={status}>
              <h2>{{active:"Active", completed:"Completed", archived:"Archived"}[status]}</h2>
              <ItemGroup>
                {group.map(g => {
                  const percent = g.progressPercent ?? 0;
                  return (
                    <Item key={g._id} role="listitem" aria-current={id === g._id}>
                      {!progress && <DayRing fraction={percent / 100} done={status === "completed"} />}
                      <To screen="goal" id={g._id} className="text grow">
                        <span className="habit-name grow">
                          <strong><bdi>{g.title}</bdi></strong>
                          <small>{percent}% · {g.targetDate == null ? "No target day" : "By " + dayWords(cal.date(g.targetDate))}</small>
                        </span>
                        <ChevronRight aria-hidden="true" />
                      </To>
                      <Progress aria-label={g.title} value={percent} />
                    </Item>
                  );
                })}
              </ItemGroup>
            </div>
          );
        })}
      </div>
      {!progress && (
        <aside>
          <Card className="habit-peek">
            <h2>{goal ? "Edit" : "New goal"}</h2>
            <Form
              className="habit-form"
              after={draft.clear}
              label={goal ? "Save" : "Add goal"}
              submit={(d) => {
                const title = value(d, "title"),
                  date = value(d, "date");
                if (!goal) return create("goals", { title, progressPercent: 0, status: "active" });
                return update("goals", id, {
                  title,
                  description: value(d, "description"),
                  targetDate: date ? cal.at(date) : null,
                  progressPercent: Number(value(d, "progress")),
                  status: value(d, "status") as Fields["goals"]["status"],
                });
              }}
            >
              {draft.notice}
              <Field label="Goal" name="title" required {...draft.title} />
              {goal && (
                <>
                  <Area
                    name="description"
                    label="Description"
                    {...draft.description}
                  />
                  <div className="stack">
                    <span>Target</span>
                    <DatePicker label="Target" name="date" value={draft.fields.date}
                      onValueChange={(date) => draft.change({date})} />
                    {draft.fields.date && (
                      <Button className="link" onClick={() => draft.change({date:""})}>Clear target</Button>
                    )}
                  </div>
                  <Field
                    type="number"
                    name="progress"
                    min={0}
                    max={100}
                    required
                    label="Progress (%)"
                    {...draft.field("progress")}
                  />
                  <Select
                    name="status"
                    label="Status"
                    {...draft.field("status")}
                    items={{
                      active: "Active",
                      completed: "Completed",
                      archived: "Archived",
                    }}
                  />
                </>
              )}
            </Form>
            {goal && (
              <Button
                className="remove"
                onClick={() =>
                  run(
                    () => remove("goals", id),
                    () => go("goals")
                  )
                }
              >
                Remove
              </Button>
            )}
          </Card>
        </aside>
      )}
    </div>
  );
}
export type Timer = {
  stopped?: boolean;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  taskId: string | null;
  label: string | null;
};
export { elapsed } from "./ui";
function useClock(active: boolean) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    set(Date.now());
    const timer = setInterval(() => set(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
const display = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
function Tracking() {
  const { rows, cal, run, create, id, focus: timer, setFocus: set } = useFlow();
  const now = useClock(!!timer && !timer.pausedAt);
  const [discarding, confirmDiscard] = useState(false);
  const duration = timer ? elapsed(timer, now) : 0;
  const missingTask = timer?.taskId && !rows.tasks.some((task) => task._id === timer.taskId);
  const draft = usePlannerText("focus", "", "", { taskId: "", minutes: "" });
  const taskId = draft.fields.taskId;
  const linked = rows.tasks.some((task) => task._id === taskId);
  const fields = { label: draft.title.value.trim() || null, taskId: linked ? taskId : null };
  const history = rows.focus_blocks.slice().sort((a, b) => b.startedAtMs - a.startedAtMs);
  const reset = () => {
    set(undefined);
    // Logging minutes and timing a session are independent ways to record time.
    if (!timer || !draft.fields.minutes) draft.clear();
  };
  return (
    <div className="habit-layout focus-layout">
      <div className="hero stack">
        {timer ? (
          <>
            <h2 dir="auto">{timer.label ?? "Focus"}</h2>
            <strong className="feature" dir="ltr">
              {display(duration)}
            </strong>
            {duration > 28800000 && (
              <p>Sessions can be up to eight hours.</p>
            )}
            <div className="line">
              {timer.stopped ? (
                <Button
                  className="primary"
                  disabled={duration < 1 || duration > 28800000}
                  onClick={() =>
                    run(async () => {
                      await create("focus_blocks", {
                        startedAtMs: timer.startedAt,
                        taskId: missingTask ? null : timer.taskId,
                        label: timer.label,
                        durationMs: duration,
                      });
                      reset();
                    })
                  }
                >
                  {missingTask ? "Save without the task" : "Save elapsed time"}
                </Button>
              ) : (
                <>
                  <Button
                    onClick={() =>
                      set(
                        timer.pausedAt
                          ? {
                              ...timer,
                              pausedAt: null,
                              pausedMs: timer.pausedMs + Date.now() - timer.pausedAt,
                            }
                          : { ...timer, pausedAt: Date.now() }
                      )
                    }
                  >
                    {timer.pausedAt ? "Resume" : "Pause"}
                  </Button>
                  <Button
                    onClick={() => {
                      set({ ...timer, pausedAt: timer.pausedAt ?? Date.now(), stopped: true });
                    }}
                  >
                    Stop
                  </Button>
                </>
              )}
              <Button className="link" onClick={() => confirmDiscard(true)}>Discard</Button>
              {discarding && (
                <Sheet label="Discard this session?" close={() => confirmDiscard(false)}>
                  <p>This time will not be saved.</p>
                  <div className="line">
                    <Button onClick={() => confirmDiscard(false)}>Keep session</Button>
                    <Button onClick={() => { confirmDiscard(false); reset(); }}>Discard session</Button>
                  </div>
                </Sheet>
              )}
            </div>
          </>
        ) : (
          <>
            {draft.notice}
            <Field label="Focus on" {...draft.title} maxLength={120} />
            {taskId && !linked && <p>The linked task is no longer available. Choose another or save without it.</p>}
            <Select
              label="Link task"
              items={{
                "": "—",
                ...Object.fromEntries(rows.tasks.map((task) => [task._id, task.title])),
              }}
              {...draft.field("taskId")}
              value={fields.taskId ?? ""}
            />
            <Button
              className="primary"
              onClick={() => set({ ...fields, startedAt: Date.now(), pausedAt: null, pausedMs: 0 })}
            >
              Start focus
            </Button>
            <Form
              clear
              primary={false}
              after={reset}
              className="line"
              label="Log minutes"
              submit={(d) => {
                const durationMs = Number(value(d, "minutes")) * 60000;
                return create("focus_blocks", {
                  ...fields,
                  durationMs,
                  startedAtMs: Date.now() - durationMs,
                });
              }}
            >
              <Field
                name="minutes"
                {...draft.field("minutes")}
                label="Minutes"
                type="number"
                required
                min={1}
                max={480}
              />
            </Form>
          </>
        )}
        <Links to={["movement", "breathwork"]} />
      </div>
      <aside>
        <h2>
          {Math.round(history.reduce((sum, b) => sum + b.durationMs, 0) / 60000)}{" "}
          minutes total
        </h2>
        {!history.length && <Empty>What you add will show up here. Start the timer or enter your minutes.</Empty>}
        {history.length > 0 && <ItemGroup>
          {history.map((b) => (
            <Item role="listitem" aria-current={b._id === id ? "true" : undefined} key={b._id}>
              <bdi className="grow">{b.label ?? "Focus"}</bdi>
              <span className="quiet" dir="ltr">
                {dayWords(cal.date(b.startedAtMs))} · {display(b.durationMs)}
              </span>
            </Item>
          ))}
        </ItemGroup>}
      </aside>
    </div>
  );
}
function Exercise({ breath }: { breath: boolean }) {
  const { go } = useFlow();
  const [kind, choose] = useState("shoulders");
  const [timer, set] = useState<Timer>();
  const now = useClock(!!timer && !timer.pausedAt);
  const steps = breath
    ? ["Inhale", "Exhale"]
    : kind === "hands"
      ? [
          "Rest your hands.",
          "Gently spread your fingers.",
          "Relax your fingers.",
        ]
      : [
          "Sit comfortably.",
          "Lift your shoulders gently.",
          "Let them settle.",
        ];
  const seconds = timer ? Math.floor(elapsed(timer, now) / 1000) : 0;
  const length = breath ? 4 : 10,
    step = Math.floor(seconds / length);
  const done = !breath && step >= steps.length;
  function start(offset = 0) {
    set({
      startedAt: Date.now() - offset * 1000,
      pausedMs: 0,
      pausedAt: null,
      taskId: null,
      label: null,
    });
  }
  return (
    <div className="stack items-center text-center">
      <Mascot pose={timer && !done ? "steady" : "resting"} />
      {!timer || done ? (
        <>
          {done && <h2>Finished</h2>}
          {!breath && (
            <Select
              label="Exercise"
              items={{ shoulders: "Shoulders", hands: "Hands" }}
              value={kind}
              onChange={(e) => choose(e.target.value)}
            />
          )}
          <Button className="primary" onClick={() => start()}>
            Start
          </Button>
        </>
      ) : (
        <>
          <h2 aria-live="polite">{steps[step % steps.length]}</h2>
          <strong className="feature" dir="ltr">{length - (seconds % length)}</strong>
          <Button
            className="primary"
            onClick={() =>
              set(
                timer.pausedAt
                  ? {
                      ...timer,
                      pausedAt: null,
                      pausedMs: timer.pausedMs + Date.now() - timer.pausedAt,
                    }
                  : { ...timer, pausedAt: Date.now() }
              )
            }
          >
            {timer.pausedAt ? "Resume" : "Pause"}
          </Button>
          {!breath && (
            <Button onClick={() => start((step + 1) * length)}>Next step</Button>
          )}
        </>
      )}
      <Button onClick={() => go("tracking")}>Stop and exit</Button>
    </div>
  );
}

type PrivateEntry = {
  id: string;
  rev: number;
  kind: "log" | "page";
  day: string;
  title: string;
  body: string;
  tags: string;
  score: number | null;
};

function counts(entries: PrivateEntry[], month: string) {
  const logs = entries.filter((e) => e.kind === "log" && e.day.slice(0, 7) === month);
  return {
    entries: logs.length,
    days: new Set(logs.map((e) => e.day)).size,
    scores: [0, 1, 2, 3, 4, 5].map((n) => logs.filter((e) => e.score === n).length),
  };
}

// Separate from ordinary drafts. This prefix participates in cross-tab sign-out cleanup.
const privateKey = "tempo:tasks:private-draft:v1";
const pending = new WeakMap<object, PrivateEntry>();

const saving = new WeakMap<object, Promise<void>>();

export function clearPrivateDraft(scope: object) {
  // A response from a previous workspace must never clear a newer person's edit.
  if (!pending.delete(scope) || heldDrafts() !== scope) return;
  try {
    tabSessionStore()?.removeItem(privateKey);
  } catch {
    // Tab storage may be disabled.
  }
}

export function restorePrivateDraft(scope: object, uid: string) {
  const store = tabSessionStore();
  try {
    const raw = store?.getItem(privateKey);
    if (!raw) return;
    const { owner, savedAt, entry } = JSON.parse(raw);
    const age = Date.now() - savedAt;
    if (
      owner === uid && Number.isSafeInteger(savedAt) && age >= 0 && age < TASK_DRAFT_TTL_MS &&
      typeof entry?.id === "string" && validId(entry.id) && Number.isSafeInteger(entry.rev) &&
      (entry.kind === "page" || entry.kind === "log") &&
      [entry.title, entry.body, entry.tags, entry.day].every((v) => typeof v === "string") &&
      (entry.score === null || (Number.isInteger(entry.score) && entry.score >= 0 && entry.score <= 5))
    ) {
      pending.set(scope, entry);
      return;
    }
  } catch {
    // Ignore damaged data or an unavailable store.
  }
  try {
    store?.removeItem(privateKey);
  } catch {
    // Storage is optional.
  }
}

export function hasPrivateDraft(scope: object) {
  return pending.has(scope);
}

type Recovery = ReturnType<typeof pageDrafts>[number] & { moved: string | null };

function DeviceWords({ draft, entry, finish }: {
  draft: Recovery;
  entry?: PrivateEntry;
  finish: (choice: "append" | "separate" | "discard") => void;
}) {
  const [confirm, ask] = useState(false);
  const [message, say] = useState("");
  const area = useRef<HTMLElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.words);
      say("Copied");
    } catch {
      const field = area.current?.querySelector("textarea");
      field?.focus();
      field?.select();
      say("Text selected. Use Copy on your device.");
    }
  }
  return <section ref={area} className="grid min-w-0 gap-2">
    <h2>Unsaved words on this device</h2>
    {entry && <p>Add these words to the end of “{entry.title}” or keep both as separate private pages.</p>}
    <Area label="Unsaved words" aria-label="Unsaved words" value={draft.words}
      readOnly autoComplete="off" spellCheck={false} onFocus={event => event.currentTarget.select()} />
    <Button onClick={copy}>Copy draft</Button>
    {message && <output>{message}</output>}
    {entry && <Button onClick={() => finish("append")}>Add to page</Button>}
    <Button onClick={() => finish("separate")}>{entry ? "Keep both" : "Save as a new private page"}</Button>
    {confirm ? <>
      <p>Discard the unsaved words on this device?</p>
      <Button onClick={() => ask(false)}>Cancel</Button>
      <Button onClick={() => finish("discard")}>Yes, discard</Button>
    </> : <Button onClick={() => ask(true)}>Discard draft</Button>}
  </section>;
}

function PrivatePlace() {
  const { day, uid, client, mock } = useFlow();
  const drafts = useContext(Drafts);
  const scope = drafts ?? client;
  const [open, show] = useState(false);
  const [entries, list] = useState<PrivateEntry[]>([]);
  const [recoveries, offerDrafts] = useState<Recovery[]>([]);
  const [edit, set] = useState(() => pending.get(scope));
  const [dirty, mark] = useState(!!edit);
  const [busy, wait] = useState(false);
  const [notice, say] = useState("");
  const [confirm, ask] = useState<"erase" | "coach">();
  const [pages, offer] = useState<Row<"notes">[]>([]);
  const [month, view] = useState(day.slice(0, 7));
  const [other, compare] = useState(shift(day.slice(0, 8) + "01", -1).slice(0, 7));
  const [chosen, choose] = useState<string[]>([]);
  const [time, schedule] = useState("");
  const [failed, retry] = useState<"failed" | "conflict">();
  const trigger = useRef<HTMLButtonElement>(null);
  const session = useRef(0);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice || (!busy && edit?.id)) panel.current?.scrollTo(0, 0);
  }, [notice, busy, edit?.id]);

  async function request(op: string, fields: Record<string, unknown> = {}) {
    if (mock) throw Error();
    return callFlow<{
      entries: PrivateEntry[];
      entry: PrivateEntry;
      erased: boolean;
      answer: string;
    }>("pages", "private." + op, { ...fields, account: uid }).catch((error) => {
      if (op === "save" && reason(error) === "conflict") throw Error("conflict");
      throw Error(op);
    });
  }

  async function work(action: () => Promise<void>) {
    if (busy) return;
    retry(undefined);
    wait(true);
    say("");
    try {
      await action();
    } catch (error) {
      const conflict = error instanceof Error && error.message === "conflict";
      retry(conflict ? "conflict" : "failed");
      if (conflict)
        return say("The saved entry changed. You can keep your edits as a new entry.");
      say(
        error instanceof Error && error.message === "move"
          ? "Couldn’t move this page. Check for links or newer edits."
          : "Couldn’t finish. Check your connection and try again."
      );
    } finally {
      wait(false);
    }
  }

  function save() {
    if (!edit || !edit.day || edit.day > day) return say("Choose today or an earlier date.");
    if (busy) return;
    const task = work(async () => {
      const { entry } = await request("save", edit);
      if (pending.get(scope) === edit) clearPrivateDraft(scope);
      list((old) => [entry, ...old.filter((e) => e.id !== edit.id)]);
      view(edit.day.slice(0, 7));
      set(undefined);
      mark(false);
      say("Saved.");
    });
    saving.set(scope, task);
    void task.finally(() => saving.delete(scope));
  }

  function finishDraft(draft: Recovery, choice: "append" | "separate" | "discard") {
    void work(async () => {
      if (choice !== "discard") {
        const current = entries.find(e => e.id === draft.moved);
        if (choice === "append" && !current) throw Error("conflict");
        const next = choice === "append" && current
          ? { ...current, body: [current.body, draft.words].filter(Boolean).join("\n\n") }
          : { id: uuid(), rev: 0, kind: "page", day, title: "Words from this device",
              body: draft.words, tags: "", score: null };
        const { entry } = await request("save", next);
        if (entry.id !== next.id || entry.body !== next.body) throw Error("conflict");
        list(old => [entry, ...old.filter(e => e.id !== entry.id)]);
      }
      draft.forget();
      offerDrafts(old => old.filter(item => item !== draft));
      say(choice === "discard" ? "Draft discarded." : "Saved.");
    });
  }

  function cover() {
    offerDrafts([]);
    session.current++;
    show(false);
    ask(undefined);
    offer([]);
    // A quick reopen must keep the whole list until the write completes.
    if (!busy && !dirty) list([]);
    choose([]);
    say("");
    if (dirty && !busy) save();
    else if (!dirty) set(undefined);
  }

  useEffect(() => {
    if (!open) return;
    const hide = () => {
      if (document.hidden) cover();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        cover();
      }
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pagehide", cover);
    window.addEventListener("popstate", cover);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pagehide", cover);
      window.removeEventListener("popstate", cover);
      document.removeEventListener("visibilitychange", hide);
    };
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(patch: Partial<PrivateEntry>) {
    if (!edit) return;
    const next = { ...edit, ...patch };
    pending.set(scope, next);
    try {
      // Synchronous so even a reload on the last keystroke has the full edit.
      tabSessionStore()?.setItem(privateKey, JSON.stringify({ owner: uid, savedAt: Date.now(), entry: next }));
    } catch {
      // Keep the in-memory draft and unload guard if storage is full.
    }
    set(next);
    if (patch.id) retry(undefined);
    mark(true);
    say("");
    ask(undefined);
  }
  function start(kind: PrivateEntry["kind"]) {
    set({ id: uuid(), rev: 0, day, kind, title: "", body: "", tags: "", score: null });
    say("");
  }
  function download(selected: PrivateEntry[]) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(selected, null, 2)], { type: "application/json" })
    );
    a.download = "entries.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function summary(m: string) {
    if (!m) return null;
    const c = counts(entries, m);
    return (
      <p>
        {m} · Entries {c.entries} · Days {c.days}
        <br />
        Scores {c.scores.map((n, i) => i + " (" + n + ")").join(" · ")}
      </p>
    );
  }
  if (mock) return null;
  const visible = entries
    .filter((e) => e.kind === "page" || e.day.startsWith(month))
    .sort((a, b) => b.day.localeCompare(a.day));
  const words = (e: PrivateEntry) => [e.title, e.body, e.tags].join("\n");
  const text = open && (edit ? words(edit) : visible.map(words).find((value) => crisis(value)));
  return (
    <>
      <div className="line">
        <Button
          ref={trigger}
          aria-haspopup="dialog"
          onClick={() => {
            show(true);
            if (!busy)
              void work(async () => {
                // A save can outlive the tracking screen. Wait for its revision.
                await saving.get(scope);
                const draft = pending.get(scope);
                set(draft);
                mark(!!draft);
                if (draft && (!draft.day || draft.day > day)) say("Choose today or an earlier date.");
                else if (draft) say("Something is not saved yet.");
                list([]);
                const token = session.current;
                const data = await request("open");
                if (token !== session.current) return;
                list(data.entries);
                const copies = await Promise.all(pageDrafts(drafts, uid).map(async copy => {
                  const status = await copy.check();
                  return status.ordinary === false ? [{ ...copy, moved: status.moved }] : [];
                }));
                if (token !== session.current) return;
                offerDrafts(copies.flat());
                // The write may have committed just before reload took its reply away.
                const saved = draft && data.entries.find((e) => e.id === draft.id);
                if (
                  draft && saved && pending.get(scope) === draft &&
                  saved.rev > draft.rev && saved.kind === draft.kind && saved.day === draft.day &&
                  saved.title === draft.title && saved.body === draft.body &&
                  saved.tags === draft.tags && saved.score === draft.score
                ) {
                  clearPrivateDraft(scope);
                  set(saved);
                  mark(false);
                  say("Saved.");
                }
              });
          }}
        >
          Private pages and log
        </Button>
        {!open && dirty && <output>Something is not saved yet.</output>}
      </div>
      {open && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) cover();
          }}
        >
          <DialogContent
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
            aria-describedby={undefined}
            onInteractOutside={(e) => e.preventDefault()}
            className="data-[state=open]:animate-none overflow-hidden grid-rows-[auto_minmax(0,1fr)] text-lg [&_*]:text-lg! [overflow-wrap:anywhere]"
          >
            <div>
              <div className="flex items-center justify-between bg-popover">
                <DialogTitle>Private</DialogTitle>
                <Button className="primary" onClick={cover}>
                  Cover
                </Button>
              </div>
              {text && crisis(text) && <p role="alert"><AnswerText text={line("emergency", text)} /></p>}
            </div>
            <div ref={panel} className="grid gap-3 overflow-y-auto overscroll-contain p-1">
              <p>Cover or press Escape to save and hide.</p>
              {(busy || notice) && <output>{busy ? "Working…" : notice}</output>}
              <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-4">
                {edit ? (
                  <>
                    <h2>{edit.kind === "log" ? "Private log" : "Private page"}</h2>
                    <Field
                      label="Date"
                      type="date"
                      max={day}
                      value={edit.day}
                      onChange={(e) => change({ day: e.target.value })}
                    />
                    <Field
                      label="Title (optional)"
                      autoComplete="off"
                      value={edit.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                    <Area
                      label="My words"
                      autoComplete="off"
                      spellCheck={false}
                      value={edit.body}
                      onChange={(e) => change({ body: e.target.value })}
                    />
                    <Field
                      label="My tags"
                      autoComplete="off"
                      value={edit.tags}
                      onChange={(e) => change({ tags: e.target.value })}
                    />
                    {edit.kind === "log" && (
                      <label>
                        Score (optional)
                        <select
                          className="block w-full bg-popover p-2"
                          value={edit.score ?? ""}
                          onChange={(e) =>
                            change({ score: e.target.value ? Number(e.target.value) : null })
                          }
                        >
                          <option value="">None</option>
                          {[0, 1, 2, 3, 4, 5].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {dirty ? (
                      <>
                        <Button className="primary" onClick={save}>
                          Save privately
                        </Button>
                        {failed && (
                          <Button onClick={() => download([edit])}>Download my draft</Button>
                        )}
                        {failed && (failed === "conflict" || !!edit.rev) && (
                          <Button onClick={() => change({ id: uuid(), rev: 0 })}>
                            Keep edits as a new entry
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button
                        onClick={() => {
                          set(undefined);
                          ask(undefined);
                          say("");
                        }}
                      >
                        All entries
                      </Button>
                    )}
                    {!!edit.rev &&
                      !dirty &&
                      (!confirm ? (
                        <>
                          <Button onClick={() => ask("coach")}>Ask Coach once</Button>
                          <Button onClick={() => ask("erase")}>Erase</Button>
                        </>
                      ) : (
                        <>
                          <p>
                            {confirm === "erase"
                              ? "Erase this entry’s date, title, words, tags and score for good? Downloads stay on your device."
                              : "Send only this entry to Coach for one question? It stays out of chat and memory."}
                          </p>
                          <Button onClick={() => ask(undefined)}>Cancel</Button>
                          <Button
                            onClick={() =>
                              void work(async () => {
                                const token = session.current;
                                const result = await request(confirm, {
                                  id: edit.id,
                                  rev: edit.rev,
                                  yes: true,
                                });
                                ask(undefined);
                                if (confirm === "coach") {
                                  if (token === session.current) say(result.answer);
                                } else if (result.erased) {
                                  list((old) => old.filter((e) => e.id !== edit.id));
                                  choose((old) => old.filter((id) => id !== edit.id));
                                  set(undefined);
                                  say("Erased.");
                                }
                              })
                            }
                          >
                            {confirm === "erase" ? "Yes, erase" : "Yes, send once"}
                          </Button>
                        </>
                      ))}
                  </>
                ) : (
                  <>
                    {recoveries.map((draft, index) => (
                      <DeviceWords key={draft.scope + ":" + index} draft={draft}
                        entry={entries.find(e => e.id === draft.moved)}
                        finish={choice => finishDraft(draft, choice)} />
                    ))}
                    <Button className="primary" onClick={() => start("log")}>
                      New private log entry
                    </Button>
                    <Button onClick={() => start("page")}>New private page</Button>
                    <details>
                      <summary className="min-h-11">Make a saved page or journal entry private</summary>
                      <p>
                        Save your edits first. Linked pages can’t move. Copies already shared stay
                        shared.
                      </p>
                      <Button
                        onClick={() =>
                          void work(async () => {
                            const notes = await client.list(uid, "notes");
                            offer(notes);
                            if (!notes.length) say("No saved pages.");
                          })
                        }
                      >
                        Show saved pages
                      </Button>
                      {pages.map((n) => (
                        <Button
                          className="h-auto whitespace-normal"
                          key={n._id}
                          onClick={() =>
                            void work(async () => {
                              if (hasPageDraft(drafts, uid, n)) {
                                say("Save the draft on that page first.");
                                return;
                              }
                              const { entry } = await request("move", {
                                id: n._id,
                                title: n.title,
                                body: n.body,
                                day,
                              });
                              list((old) => [entry, ...old]);
                              offer([]);
                              view(entry.day.slice(0, 7));
                              say("Moved to Private.");
                              if (typeof BroadcastChannel !== "undefined") {
                                const channel = new BroadcastChannel("tempo-page-tasks");
                                channel.postMessage("move");
                                channel.close();
                              }
                            })
                          }
                        >
                          Make private · {n.title}
                        </Button>
                      ))}
                    </details>
                    <Field
                      label="Log month"
                      type="month"
                      value={month}
                      onChange={(e) => view(e.target.value)}
                    />
                    <details>
                      <summary className="min-h-11">Compare months</summary>
                      <Field
                        label="Compare with"
                        type="month"
                        value={other}
                        onChange={(e) => compare(e.target.value)}
                      />
                      {summary(month)}
                      {summary(other)}
                    </details>
                    <h2>Pages and this month’s log</h2>
                    {!visible.length && <p>No entries here yet.</p>}
                    {visible.map((e) => (
                      <div key={e.id} className="grid gap-2">
                        <Button
                          className="h-auto whitespace-normal"
                          onClick={() => {
                            set(e);
                            say("");
                          }}
                        >
                          {e.day} · {e.title || e.tags || e.body.slice(0, 40) || e.kind}
                          {e.score !== null && " · " + e.score}
                        </Button>
                        <label>
                          <input
                            type="checkbox"
                            checked={chosen.includes(e.id)}
                            onChange={(ev) =>
                              choose(
                                ev.target.checked
                                  ? [...chosen, e.id]
                                  : chosen.filter((id) => id !== e.id)
                              )
                            }
                          />{" "}
                          Include in download
                        </label>
                      </div>
                    ))}
                    {!!chosen.length && (
                      <Button
                        onClick={() => download(entries.filter((e) => chosen.includes(e.id)))}
                      >
                        Download selected ({chosen.length})
                      </Button>
                    )}
                    <Field
                      type="time"
                      label="Remind me once"
                      value={time}
                      onChange={(e) => schedule(e.target.value)}
                    />
                    {time && (
                      <Button
                        onClick={() =>
                          void work(async () => {
                            const next = new Date();
                            const [h, m] = time.split(":").map(Number);
                            next.setHours(h, m, 0, 0);
                            if (+next <= Date.now()) next.setDate(next.getDate() + 1);
                            await request("remind", { due: +next });
                            say("Reminder set. Quiet hours and message limits apply.");
                          })
                        }
                      >
                        Set reminder
                      </Button>
                    )}
                  </>
                )}
              </fieldset>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
