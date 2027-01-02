import { AddBox } from "./AddBox";
import { repeats, TaskList } from "./TaskList";
import { Spoken } from "@/components/ear/Ear";
import { useRemovalRows } from "./Removal";
import { Choice, Quiet } from "@/components/look";
import { useNewLook } from "@/components/look/mark";
import { PickField } from "@/components/look/PickField";
import RepeatDoor from "../parts/repeat/Door";
import { TaskReview, useReviewHelp } from "./TaskReview";
import { invalidPlan, planItems, readRows, replan } from "./task-review";
import { MailDraft } from "./MailDraft";
import { CallPage } from "./CallPage";
import { DayBrief } from "./DayBrief";
import { TaskReminder } from "./TaskReminder";
import { DayPicks } from "./DayPicks";
import { DumpReview } from "./DumpReview";
import { Repeat2, Trash2 } from "lucide-react";
import { flushSync } from "react-dom";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { isPractice } from "@/lib/insforge/flow/practice";
import dynamic from "next/dynamic";
import { type ComponentType, Suspense, createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Agents } from "./Agents";
import { type Level, type Proposal, type Row, uuid } from "@/lib/insforge/flow/contract";
import { shift, validDay } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { HelpFirst } from "./HelpFirst";
import { TooLong } from "./TooLong";
import { DatePicker } from "@/components/ui/date-picker";
import { quickDay } from "@/lib/projects/quickDay";
import { settleQuickAdd, unconfirmedMessage } from "@/lib/projects/send";
import { addTask, liveStore, readTask } from "@/lib/projects/store";
import { dateWords } from "@/lib/projects/board";
import { matches } from "@/lib/projects/match";
import { open, ordered } from "@/lib/today/order";
import { ProjectsArea } from "../projects/Projects";
import { Capture, useCards } from "./Capture";
import { RemovedDrafts, usePlannerText } from "./Pages";
import { ProposalCard } from "./ProposalCard";
import type { useDomains } from "./Knowledge";
import { Today } from "./Today";
import {
  To,
  Area,
  Button,
  Empty,
  Field,
  Form,
  type Held,
  Links,
  levels,
  Select,
  Sheet,
  statuses,
  useFlow,
  value,
} from "./ui";
import { TaskOwner } from "../parts/agent-give/Door";
import SendTask from "../parts/sendtask/Door";
import { AtPicker, AtRow, Mentioned, on as linksOn } from "../parts/links/Door";

type Task = Row<"tasks">;
type Note = Row<"notes">;
// Optional hosts register import callbacks at startup. No editor code or user
// data is loaded by a slot until the corresponding task sheet opens.
type Loader<P> = () => Promise<{ default: ComponentType<P> }>;
type StyleProps = {
  field: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
};
let Repeat: ComponentType<{ task: Task }> | undefined;
let Style: ComponentType<StyleProps> | undefined;
export function registerTaskRepeat(load: Loader<{ task: Task }>) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT === "1") Repeat ??= dynamic(load);
}
export function registerTaskStyle(load: Loader<StyleProps>) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_STYLE === "1") Style ??= dynamic(load);
}
export { open };
export function Tasks() {
  const { screen, rows, id, remove } = useFlow();
  const draw = useRemovalRows("tasks");
  const look = useNewLook();
  const dropped = useRef("");
  async function drop(id: string) {
    await remove("tasks", id);
    dropped.current = id;
  }
  useEffect(() => {
    if (!dropped.current || rows.tasks.some(task => task._id === dropped.current)) return;
    const undo = document.querySelector<HTMLButtonElement>(".tf .undo button");
    if (undo?.disabled) return;
    dropped.current = "";
    undo?.focus({ preventScroll: true });
  });
  const [selected, setSelected] = useState(screen === "tasks" ? id : "");
  useEffect(() => {
    if (screen === "tasks" && location.hash.startsWith("#task-")) setSelected(location.hash.slice(6));
  }, [screen]);
  // A link to another task, pressed while one is open, turns the sheet to that task.
  useEffect(() => {
    if (screen === "tasks" && id) setSelected(id);
  }, [screen, id]);
  // A link to a task, tapped while this list is open already.
  useEffect(() => {
    if (!linksOn) return;
    const show = (event: Event) => setSelected(String((event as CustomEvent).detail));
    window.addEventListener("tempo:open-task", show);
    return () => window.removeEventListener("tempo:open-task", show);
  }, []);
  if (screen === "dump") return <Capture />;
  if (screen === "today") return <Today />;
  const tasks = rows.tasks.slice().sort(ordered);
  const active = tasks.filter(open);
  if (screen === "projects" || screen === "project" || screen === "board") {
    return <ProjectsArea tasks={tasks} />;
  }
  const task = tasks.find((task) => task._id === selected);
  return (
    <>
      <Links segmented to={["tasks", "priority", "energy", "checklists", "projects"]} />
      {screen === "tasks" ? (
        <>
          <RemovedDrafts kind="task" />
          {look ? <TaskList tasks={tasks} select={setSelected} /> : <>
          <QuickAdd />
          <DayBrief select={setSelected} />
          {(["open", "completed", "cancelled"] as const).map((group) => {
            const list = tasks.filter((r) =>
              group === "open"
                ? open(r)
                : group === "completed"
                  ? r.status === "done"
                  : r.status === "cancelled"
            );
            const entries = draw(list, (task, remove) => (
              <TaskRow task={task} select={setSelected} removable={remove} />
            ), group);
            if (group === "cancelled" && !entries.length) return null;
            return (
              <section key={group}>
                <h2>
                  {group === "open"
                    ? "Open"
                    : group === "completed"
                      ? "Completed"
                      : "Cancelled"}{" "}
                  · {list.length}
                </h2>
                {entries.length ? entries : <Empty />}
              </section>
            );
          })}
          </>}
          {task && <TaskSheet key={task._id} task={task} drop={drop} close={() => setSelected("")} />}
        </>
      ) : screen === "checklists" ? (
        active.length ? (
          active.map((task, index) => <Steps key={task._id} task={task} primary={index === 0} />)
        ) : (
          <Empty />
        )
      ) : (
        <Calibration tasks={active} field={screen === "energy" ? "energy" : "priority"} />
      )}
    </>
  );
}
export function TaskRow({
  task,
  removable,
  select,
  bring,
}: {
  task: Task;
  removable?: React.ReactNode;
  select?: (id: string) => void;
  bring?: boolean;
}) {
  const { run, tick, go, day, uid, mock, cal, screen } = useFlow();
  return (
    <div className="row" data-task={task._id}>
      <label className="check">
        <input
          aria-label={task.title}
          type="checkbox"
          checked={task.status === "done"}
          onChange={() => run(() => tick(task))}
        />
      </label>
      <Button
        className="text grow"
        dir="auto"
        onClick={() => (select ? select(task._id) : go("tasks", task._id))}
      >
        {task.title}
      </Button>
      {screen === "tasks" && (task.doOn || task.dueAt != null) && (
        <small>{dateWords({ ...task, today: day, cal, open: open(task), compact: "list" })}</small>
      )}
      {task.flexibility === "fixed" && <small>Fixed</small>}
      {bring && (
        <Button
          onClick={() =>
            run(async () => {
              const { liveStore, saveTask } = await import("@/lib/projects/store");
              const { memoryStore } = await import("@/lib/projects/store");
              if (mock) memoryStore.task(task._id, { userId: uid, updatedAt: task.updatedAt, status: task.status });
              const live = liveStore(uid, mock);
              await saveTask(live, task._id, task.updatedAt, { doOn: day });
            })
          }
        >
          Bring to today
        </Button>
      )}
      {removable}
    </div>
  );
}
export const TaskDomains = createContext<ReturnType<typeof useDomains> | undefined>(undefined);

export function QuickAdd({ project, primary = !project, reload, list: asked = 0 }: {
  /** Each new number starts a list. */
  list?: number;
  project?: Note;
  primary?: boolean;
  reload?: () => Promise<void>;
}) {
  const { create, day, cal, uid, mock: preview, client, screen, run, reload: refresh, taskSaved, refreshAccount, prefs } = useFlow();
  const look = useNewLook();
  const mock = preview || isPractice(client);
  const domains = useContext(TaskDomains);
  const projectId = project?._id ?? null;
  // The planner owns the entire send, including its tab lifetime and discard guard.
  const empty = { id: "", doOn: "", time: "", picked: "", projectName: "", waiting: "", next: "", plan: "" };
  const text = usePlannerText("add:" + (projectId ?? "inbox"), "", "", empty);
  const { id, doOn: storedDay, projectName, picked } = text.fields;
  const planned = picked || id ? storedDay : storedDay || day;
  const input = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLTextAreaElement>(null);
  const expired = text.fields.expired === "yes";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef(false);
  const pending = useRef(false);
  const locked = busy || !!id;
  // Keep the receipt immutable. The next draft and submitted lines share
  // its account-bound tab record, so reload can resume without a second POST.
  const nextLine = text.fields.next ?? "";
  const draft = id ? nextLine : text.title.value;
  const waiting = text.fields.waiting || "";
  const [reviewing, review] = useState(false);
  const plan = useMemo(() => readRows(text.fields.plan), [text.fields.plan]);
  const gate = useHelpGate();
  const warning = gate.read(draft);
  const [help, setHelp] = useState<"typing" | "submit" | "closed">("typing");
  const showHelp = warning && help !== "closed";
  useLayoutEffect(() => {
    if (showHelp) (listBox.current ?? input.current)?.form?.querySelector('[role="alert"] p')
      ?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [showHelp]);
  const rowHelp = useReviewHelp(reviewing ? plan : [], draft);
  const fresh = useRef("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2600);
    return () => clearTimeout(timer);
  }, [saved]);

  const currentDomain = screen === "today" ? domains?.current?.id ?? "" : "";
  const queuedDomains = waiting ? waiting.split("\n").map((_, i) => text.fields.queuedDomains?.split("\n")[i] ?? "") : [];
  function start(raw: string, title: string, doOn: string, queue: string, days: string, retry = false, domainId = currentDomain, queued = queuedDomains, time = "") {
    fresh.current = uuid();
    text.write(raw, "", {
      id: fresh.current, doOn, time, sentTitle: title, projectName: project?.title ?? "",
      next: nextLine, waiting: queue, waitingDays: days, expired: retry ? "yes" : "",
      domainId, queuedDomains: queued.join("\n"),
    });
  }

  function submit() {
    if (warning) return setHelp("submit");
    // Freeze the parsed day at submit, including for tasks queued across midnight.
    const today = cal.date();
    const { title, doOn } = expired && !id && text.fields.sentTitle
      ? { title: text.fields.sentTitle, doOn: planned }
      : quickDay(draft, today, !id && (picked || storedDay) ? planned : undefined);
    if (!title) return setMessage("Enter a task title.");
    if (multiline) {
      if (id || waiting || nextLine) return setMessage("Finish the pending tasks before reviewing a list.");
      text.change({ plan: JSON.stringify(replan(draft, planned, plan)) });
      review(true);
      return;
    }
    if (draft.length > 500 || title.includes("\0") || !validDay(doOn) || doOn.startsWith("0000-"))
      return setMessage("Check the task title and day.");
    setMessage("");
    setSaved(false);
    gate.reset();
    const days = text.fields.waitingDays || "";
    if (id) text.change({
      next: "", queuedDomains: [...queuedDomains, currentDomain].join("\n"), waiting: waiting ? waiting + "\n" + draft : draft,
      waitingDays: waiting ? (days || waiting.split("\n").map(() => "").join("\n")) + "\n" + today : today,
    });
    else start(draft, title, doOn, waiting, days, expired, currentDomain, queuedDomains, text.fields.time ?? "");
    (look ? listBox : input).current?.focus();
  }

  /** The chosen time on that day. A time that the clock leaves out on that day is no time. */
  function momentOf(on: string, time?: string) {
    if (!time || !validDay(on)) return null;
    try { return cal.at(on, time); } catch { return null; }
  }

  function advance() {
    const [head, ...rest] = waiting.split("\n");
    const [date, ...days] = (text.fields.waitingDays || "").split("\n");
    if (head) {
      // Legacy queues already hold literal titles for today.
      const task = date && validDay(date) ? quickDay(head, date) : { title: head, doOn: day };
      start(head, task.title, task.doOn, rest.join("\n"), days.join("\n"), false, queuedDomains[0], queuedDomains.slice(1));
    } else text.write(nextLine, "", empty);
    setMessage("");
  }
  // An answer may arrive after many more keystrokes or Enter presses.
  const latest = useRef(advance);
  useLayoutEffect(() => { latest.current = advance; });

  async function deliver() {
    if (pending.current || !id) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    const send = { id, title: text.fields.sentTitle ?? text.title.value.trim(), doOn: planned, projectId, projectName, ...(momentOf(planned, text.fields.time) != null && { dueAt: momentOf(planned, text.fields.time) }) };
    const check = fresh.current !== id;
    fresh.current = "";
    const domainId = text.fields.domainId;
    let filing = "";
    try {
      const result = await settleQuickAdd({
        send,
        check,
        refreshAccount,
        look: (key) => readTask(liveStore(uid, mock), key),
        create: (input) => addTask({ ...input, projectName: input.projectName || null, mock, uid, create }),
      });
      if (!active.current) return;
      if (result.kind === "unknown") return setMessage(result.message);
      if (process.env.NEXT_PUBLIC_DOMAINS === "on" && domainId) {
        const domain = domains?.choices.domains.find((d) => d.id === domainId && !d.paused);
        const filed = domain && domains && await domains.save({
          ...domains.choices,
          assigned: { ...domains.choices.assigned, ["task:" + send.id]: domainId },
        });
        if (!active.current) return;
        if (filed) filing = "Filed in " + domain.name + ".";
        else {
          domains?.select("all");
          filing = "Task saved. Filing unconfirmed. Look in All domains before adding it again.";
        }
      }
    } catch (error) {
      // Only a denial from the account check reaches the workspace discard guard.
      if (active.current) run(async () => { throw error; });
      return;
    } finally {
      pending.current = false;
      setBusy(false);
    }
    // Commit the new receipt before a higher-priority input event can
    // write the previous ID back into the planner draft.
    flushSync(() => {
      latest.current();
      if (filing) setMessage(filing);
      setSaved(true);
    });
    // A workspace write disables its entire fieldset, including the next draft.
    taskSaved?.();
    refresh?.();
    void reload?.().catch(error => { if (active.current) run(async () => { throw error; }); });
  }

  const check = useEffectEvent(() => {
    if (id && !document.hidden) void deliver();
  });
  useEffect(() => {
    active.current = true;
    const resume = () => check();
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active.current = false;
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  useEffect(() => { if (id) check(); }, [id]);

  const [listMode, setListMode] = useState(false);
  const inserted = useRef<number | null>(null);
  const [tool, use] = useState<"dump" | "calm">();
  const held = (name: "dump" | "calm") => ({ shown: tool === name, show: (on: boolean) => use(on ? name : undefined) });
  useEffect(() => {
    if (!asked) return;
    setListMode(true);
    listBox.current?.focus();
  }, [asked]);
  const multiline = listMode || plan.length > 0 || /[\r\n]/.test(draft);
  useLayoutEffect(() => {
    const caret = inserted.current;
    if (caret === null || !multiline) return;
    inserted.current = null;
    listBox.current?.focus();
    listBox.current?.setSelectionRange(caret, caret);
  }, [multiline]);
  function updateText(value: string) {
    setSaved(false);
    gate.reset();
    setHelp("typing");
    setMessage("");
    if (id) return text.change({ next: value });
    text.writeTitle(value, { expired: "", ...(!value ? { plan: "" } : {}) });
  }
  function insert(input: HTMLInputElement, words: string) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    inserted.current = start + words.length;
    updateText(input.value.slice(0, start) + words + input.value.slice(end));
  }
  if (reviewing) return <section>
    <h2>Review tasks</h2>
    <TaskReview help={rowHelp} rows={plan} change={rows => {
      text.change({ plan: JSON.stringify(rows) });
    }} />
    <Button className="primary" disabled={rowHelp.blocked || !!invalidPlan(plan)}
      disabledReason={rowHelp.blocked ? "Check the task text before saving." : invalidPlan(plan)}
      onClick={() => run(async () => {
        await client.addPlan(uid, planItems(plan, cal).map(({ dueOn, ...row }) => ({
          ...row, doOn: dueOn, ...(projectId ? { projectId } : {}),
        })));
        text.clear();
        setListMode(false);
        review(false);
        await reload?.();
      })}>Accept and save</Button>
    <Button onClick={() => review(false)}>Back</Button>
  </section>;
  const changeDay = (next: string) => {
    setMessage("");
    const updated = plan.map(row => !row.earlier && row.day === planned ? { ...row, day: next } : row);
    text.change({ doOn: next, picked: "yes", plan: JSON.stringify(updated) });
  };
  const shortDay = planned === day ? "Today" : planned === shift(day, 1) ? "Tomorrow"
    : new Date(planned).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  if (look) {
    const line = screen !== "today";
    return <>
      <form className="look-message look-add" data-line={line || undefined} data-help={warning && showHelp ? "" : undefined} aria-busy={busy || undefined}
        // On a low phone the box is one line until somebody goes into the field. Then it stays open: a button that is
        // being pressed must not move away.
        onFocus={event => { if (event.target instanceof HTMLTextAreaElement) event.currentTarget.dataset.open = ""; }}
        onSubmit={event => {
          event.preventDefault();
          submit();
        }}>
        <AddBox box={listBox} line={line} value={draft} onChange={value => {
          if (/[\r\n]/.test(value)) setListMode(true);
          updateText(value);
        }} list={multiline} busy={busy} off={!draft.trim() || !!id && multiline} name={id ? "nextTask" : "task"}
          send={multiline ? "Review tasks" : id && draft ? "Queue task" : "Add task"} hint={line ? "Add a task" : "What’s on your mind?"}
          day={{ value: planned, words: shortDay, locale: prefs.locale === "he" ? "he-IL" : "en-GB", off: locked, onChange: changeDay }}
          time={multiline ? undefined : { value: text.fields.time ?? "", onChange: (time) => { setMessage(""); text.change({ time }); } }}
          notes={<>
            {warning && showHelp && <Help typing={help === "typing"} line={warning.line} hint={warning.hint} close={() => {
              gate.close(warning);
              setHelp("closed");
              listBox.current?.focus();
            }} />}
            {busy && <output className="sr-only">Saving {text.title.value}</output>}
            {(multiline || expired || !locked && (waiting || nextLine || text.notice) || !busy && (id || message) || waiting) && <div className="look-add-notes">
              {multiline && <p>One task on each line.{listMode && !draft.includes("\n") && <Quiet onClick={() => setListMode(false)}>Just one task</Quiet>}</p>}
              {expired && <output>We could not confirm that {text.title.value} was saved. Look in your list before you add it again.</output>}
              {!locked && (expired || waiting || nextLine ? <Quiet onClick={advance}>Discard draft</Quiet> : text.notice)}
              {!id && nextLine && <output dir="auto">Unfinished line: {nextLine}</output>}
              {!busy && (id || message) && <output dir="auto">{id ? <><bdi>{text.title.value}</bdi>. </> : null}{message || unconfirmedMessage}</output>}
              {waiting && <output dir="auto">Waiting to save: {waiting.split("\n").join(", ")}</output>}
              {id && !busy && <p>
                <Quiet onClick={() => void deliver()}>Check</Quiet>
                <Quiet onClick={advance}>Discard</Quiet>
                <span>The task may have been saved.{waiting && " Check or discard this task to continue saving the others."}</span>
              </p>}
            </div>}
          </>}>
          {!line && !mock && <>
            <Choice onClick={() => use("dump")}>Empty my head</Choice>
            <Choice onClick={() => use("calm")}>I’m overwhelmed</Choice>
          </>}
        </AddBox>
      </form>
      {!line && !mock && <><DumpReview hold={held("dump")} /><OneStep hold={held("calm")} /></>}
      {!taskSaved && saved && !id && !draft && <output className="sr-only">Saved</output>}
    </>;
  }
  return (
    <>
    {!project && !mock && <div className="line text-lg">
      <DumpReview />
      <TaskReminder />
      <OneStep />
      {screen === "today" && <DayPicks />}
    </div>}
    <form className="line quick-add" onSubmit={(event) => {
      event.preventDefault();
      submit();
    }}>
      <Spoken>
      {multiline ? (
        <Area label="Quick add" aria-label="Quick add" name={id ? "nextTask" : "task"} rows={3} required
          ref={listBox} value={draft} onChange={event => {
            setListMode(true);
            updateText(event.target.value);
          }} />
      ) : (
        <Field ref={input} label="Quick add" name={id ? "nextTask" : "task"} required placeholder="A small thing to do"
          value={draft} onChange={event => updateText(event.target.value)}
          onPaste={event => {
            const pasted = event.clipboardData.getData("text/plain");
            if (!/[\r\n]/.test(pasted)) return;
            event.preventDefault();
            insert(event.currentTarget, pasted.replace(/\r\n?/g, "\n"));
          }}
          onKeyDown={event => {
            if (event.key !== "Enter") return;
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (!event.shiftKey) return;
            event.preventDefault();
            insert(event.currentTarget, "\n");
          }} />
      )}
      </Spoken>
      {id && <Field label={busy ? "Saving" : "Unconfirmed task"} name="task" disabled value={text.title.value} />}
      {warning && showHelp && <Help typing={help === "typing"} line={warning.line} hint={warning.hint} close={() => {
        gate.close(warning);
        setHelp("closed");
        (multiline ? listBox : input).current?.focus();
      }} />}
      {project || screen === "today" ? (
        <DatePicker name="do" label="Day to work on it" value={planned} disabled={locked} onValueChange={changeDay}
          compactLabel={screen !== "today" ? undefined : planned === day ? "Today"
            : planned === shift(day, 1) ? "Tomorrow"
            : new Date(planned).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} />
      ) : (
        <Field name="do" type="date" label="Day to work on it" value={planned} disabled={locked}
          onChange={(event) => changeDay(event.target.value)} />
      )}
      {expired ? (
        <div className="line">
          <output>We could not confirm that {text.title.value} was saved. Look in your list before you add it again.</output>
          {!locked && <Button onClick={advance}>Discard draft</Button>}
        </div>
      ) : !locked && (waiting || nextLine ? <Button onClick={advance}>Discard draft</Button> : text.notice)}
      {!id && nextLine && <output>Unfinished line: {nextLine}</output>}
      {!busy && (id || message) && <output style={domains ? { flexBasis: "100%", order: 1, overflowWrap: "anywhere" } : undefined}>{message || unconfirmedMessage}</output>}
      {(!id || busy || draft) && (
        <Button className={primary ? "primary" : undefined} type="submit" disabled={busy && !draft || !!id && multiline}>
          {multiline ? "Review tasks" : id && draft ? "Queue task" : "Add task"}
        </Button>
      )}
      {!taskSaved && saved && !id && !draft && <output>Task · <span>Saved</span></output>}
      {waiting && <output>Waiting to save: {waiting.split("\n").join(", ")}</output>}
      {id && !busy && (
        <div className="line">
          <Button onClick={() => void deliver()}>Check</Button>
          <Button onClick={advance}>Discard</Button>
          <span>The task may have been saved.</span>
          {waiting && <span>Check or discard this task to continue saving the others.</span>}
        </div>
      )}
    </form>
    <div className="line quick-add-keys">
      <small>{multiline ? "Enter starts a new line." : "Enter adds a task. Shift + Enter starts a list."}</small>
      {!locked && !multiline && <Button className="link" onClick={() => {
        inserted.current = text.title.value.length;
        setListMode(true);
      }}>Start a list</Button>}
      {listMode && !draft.includes("\n") &&
        <Button className="link" onClick={() => setListMode(false)}>One task</Button>}
    </div>
    </>
  );
}
// Page bodies stay verbatim. A short task reference survives renames and separates identical titles.
function workPageTitle(kind: "Call" | "Email", task: Task) {
  return `${kind} · ${task.title.slice(0, 100)} · #${task._id.slice(-12)}`;
}

function WorkPage({kind, task}: {kind: "Call" | "Email"; task: Task}) {
  const { rows } = useFlow();
  const oldTitle = kind + " · " + task.title.slice(0, 100);
  const unique = !rows.tasks.some(other => other._id !== task._id && other.title.slice(0, 100) === task.title.slice(0, 100));
  const latest = rows.notes.filter(note =>
    (note.title.startsWith(kind + " · ") && note.title.endsWith(" · #" + task._id.slice(-12))) ||
    (unique && note.title === oldTitle)
  ).sort((a,b) => b.createdAt - a.createdAt)[0];
  return latest ? <To screen="page" id={latest._id}>Open {kind.toLowerCase()} in Pages</To> : null;
}

function TaskSheet({ task, close, drop }: { task: Task; close: () => void; drop: (id: string) => Promise<void> }) {
  const { mock, rows, cal, update, run } = useFlow();
  const projects = rows.notes.filter((n) => n.pageType === "project");
  const current = projects.find((p) => matches(task, p));
  const text = usePlannerText("task:" + task._id, task.title, task.description ?? "", {
    due: cal.dueDay(task) ?? "",
    duration: String(task.timeEstimate ?? ""),
    priority: task.priority,
    energy: task.energy ?? "",
    flex: task.flexibility ?? "",
    status: task.status,
    project: current?._id ?? task.projectId ?? "",
  });
  const titleField = useRef<HTMLInputElement>(null);
  const words = useRef<HTMLTextAreaElement>(null);
  const gate = useHelpGate();
  const look = useNewLook();
  const [rhythm, showRhythm] = useState(false);
  const warning = gate.read(text.description.value, [], text.title.value);
  const project = (
    <Select
      name="project"
      label="Project"
      items={{
        "": "None",
        ...(task.projectId && !current
          ? { [task.projectId]: task.projectName || "Previous project" }
          : {}),
        ...Object.fromEntries(projects.map((n) => [n._id, n.title])),
      }}
      {...text.field("project")}
    />
  );
  const priority = (
    <Select
      name="priority"
      label="Priority"
      items={levels}
      {...text.field("priority")}
    />
  );
  const energy = (
    <Select
      name="energy"
      label="Energy"
      items={{ "": "—", ...levels }}
      {...text.field("energy")}
    />
  );
  const due = (
    <PickField
      clear="No day"
      name="due"
      type="date"
      label="Must be done by"
      {...text.field("due")}
    />
  );
  const minutes = (
    <Field
      name="duration"
      type="number"
      min={1}
      label="Minutes"
      {...text.field("duration")}
    />
  );
  const flexibility = (
    <Select
      name="flex"
      label="Flexibility"
      {...text.field("flex")}
      items={{ "": "—", fixed: "Fixed", elastic: "Flexible" }}
    />
  );
  const status = (
    <Select
      name="status"
      label="Status"
      items={statuses}
      {...text.field("status")}
    />
  );
  const letters = <>
    <CallPage task={task} title={workPageTitle("Call", task)} />
    <WorkPage task={task} kind="Call" />
    <MailDraft task={task} title={workPageTitle("Email", task)} />
    <WorkPage task={task} kind="Email" />
  </>;
  const rest = <>
    {look && !mock && open(task) && <TaskReminder taskId={task._id} draftGate={gate} showingHelp={!!warning} />}
    {look && repeats && <Quiet onClick={() => showRhythm(true)}><Repeat2 aria-hidden="true" size={18} /><span>Tasks that come back</span></Quiet>}
    {!look && letters}
    {!look && <Button className="link" onClick={() => run(() => drop(task._id), close)}>Drop task</Button>}
    {!mock && <Agents task={task._id} />}
    <TaskOwner task={task} edited={text.title.value !== task.title || text.description.value !== (task.description ?? "")} />
    <Mentioned kind="task" id={task._id} />
    {(!look || connecting) && <SendTask kind="task" id={task._id} />}
    {!look && !mock && <BreakDown task={task} />}
    {look && <details className="task-more"><summary>More</summary><div className="stack">{letters}{!mock && <BreakDown task={task} />}</div></details>}
    {look && <Quiet danger onClick={() => run(() => drop(task._id), close)}><Trash2 aria-hidden="true" size={18} /><span>Remove this task</span></Quiet>}
  </>;
  if (look && rhythm) return <Sheet close={close} label="Tasks that come back">
    <div className="look-repeat"><RepeatDoor only={task._id} hold={{ shown: true, show: showRhythm }} /></div>
  </Sheet>;
  if (text.review) return <Sheet close={close} label="Task details">{text.review}</Sheet>;
  return (
    <Sheet close={close} label="Task details">
      {Repeat && <Suspense fallback={null}><Repeat task={task} /></Suspense>}
      {!look && !mock && open(task) && <TaskReminder taskId={task._id} draftGate={gate} showingHelp={!!warning} />}
      <Form
        after={() => {
          text.clear();
          // While words of danger stand in the task, the two numbers stay: the window is closed by hand.
          if (!(look && warning)) close();
        }}
        submit={(d) => {
          const status = value(d, "status") as Task["status"],
            due = value(d, "due"),
            projectId = value(d, "project") || null;
          return update("tasks", task._id, {
            title: value(d, "title"),
            description: value(d, "description") || null,
            status,
            completedAt: status === "done" ? (task.completedAt ?? Date.now()) : null,
            ...cal.dueChange(task, due),
            priority: value(d, "priority") as Level,
            energy: (value(d, "energy") as Level) || null,
            timeEstimate: Number(value(d, "duration")) || null,
            flexibility: (value(d, "flex") as Task["flexibility"]) || null,
            projectId,
            projectName:
              projects.find((p) => p._id === projectId)?.title ??
              (projectId === task.projectId ? task.projectName : null) ??
              null,
          });
        }}
      >
        {text.notice}
        <Field ref={titleField} required name="title" label="Title" {...text.title} />
        {Style && <Suspense fallback={null}>
          <Style field={titleField} {...text.title} />
        </Suspense>}
        {!look && project}
        <Area ref={words} name="description" label="Description" {...text.description} />
        <AtPicker box={words} />
        <AtRow text={text.description.value} />
        {warning && <Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} />}
        {look ? <>
          <div className="tiles">{due}{minutes}</div>
          <details className="task-more">
            <summary>Project, energy and more</summary>
            <div className="tiles">{project}{priority}{energy}{flexibility}{status}</div>
          </details>
        </> : <div className="tiles">{priority}{energy}{due}{minutes}{flexibility}{status}</div>}
      </Form>
      {look ? <div className="task-rest">{rest}</div> : rest}
    </Sheet>
  );
}
/** Outside agents can be connected. Until then nothing can be given to one, so nothing offers it. */
const connecting = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT === "1";
const sizes = { 1: "A few big steps", 2: "Big steps", 3: "Medium steps", 4: "Small steps", 5: "Tiny steps" };
type Broken = {
  steps: { text: string; minutesLow: number; minutesHigh: number }[];
  firstStep: string;
};
type Step = NonNullable<Task["checklist"]>[number];
const stepsOf = ({ payload }: Proposal) => (Array.isArray(payload.checklist) ? payload.checklist : []) as Step[];

/** The same proposal with the person's own steps. Empty steps are left out. */
export function editedSteps({ payload }: Proposal, steps: Step[]) {
  const checklist = steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text);
  return { ...payload, checklist };
}

/**
 * Steps that wait for a yes. ProposalCard's own Edit has no fields for steps, so this card has them.
 * After the decision it is a ProposalCard again, with Undo.
 */
export function StepsCard({ proposal, onChange }: { proposal: Proposal; onChange: (next: Proposal) => void }) {
  const { run } = useFlow();
  const [draft, edit] = useState<Step[]>();
  const add = useRef<HTMLButtonElement>(null);
  if (proposal.status !== "pending") return <ProposalCard proposal={proposal} area="capture" onChange={onChange} />;
  async function decide(op: "accept" | "reject", input: Record<string, unknown> = {}) {
    const out = await callFlow<{ proposal: Proposal }>("capture", `proposals.${op}`, { ...input, id: proposal.id });
    edit(undefined);
    onChange(out.proposal);
  }
  return (
    <section className="proposal-card" aria-label={proposal.title} data-component="StepsCard" data-status="pending">
      <div>
        <small>Steps for a task</small>
        <h3 dir="auto">{proposal.title}</h3>
        {proposal.why && <p className="quiet">{proposal.why}</p>}
      </div>
      {draft ? (
        <HelpFirst as="div" goal={draft.map((step) => step.text).join("\n")} hold={draft.some((step) => step.text.length > 500)}>
        <Form label="Save and accept" submit={() => decide("accept", { payload: editedSteps(proposal, draft) })}>
          {draft.map((step, i) => (
            <div className="line" key={step.id}>
              <Field
                label={`Step ${i + 1}`}
                required
                value={step.text}
                onChange={(e) => edit(draft.map((s) => (s.id === step.id ? { ...s, text: e.target.value } : s)))}
              />
              <TooLong text={step.text} limit={500} />
              <Button
                aria-label={`Remove step ${i + 1}`}
                disabled={draft.length === 1}
                onClick={() => {
                  edit(draft.filter((s) => s.id !== step.id));
                  add.current?.focus();
                }}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            ref={add}
            disabled={draft.length >= 100}
            onClick={() => edit([...draft, { id: uuid(), text: "", completed: false }])}
          >
            Add a step
          </Button>
          <Button onClick={() => edit(undefined)}>Cancel</Button>
        </Form>
        </HelpFirst>
      ) : (
        <ol>
          {stepsOf(proposal).map((step) => (
            <li key={step.id} dir="auto">
              {step.text}
            </li>
          ))}
        </ol>
      )}
      <output>Not saved yet. It waits for your yes.</output>
      {!draft && (
        <div className="line">
          <Button className="primary" onClick={() => run(() => decide("accept"))}>
            Accept
          </Button>
          <Button onClick={() => edit(stepsOf(proposal))}>Edit</Button>
          <Button onClick={() => run(() => decide("reject"))}>Reject</Button>
        </div>
      )}
    </section>
  );
}
export function StepAnswer({ text }: { text?: string }) {
  if (emergencyAnswer(text)) return <ReplyHelp text={text} />;
  return <output dir="auto">{text && <><strong>Start here:</strong> <AnswerText text={text} /></>}</output>;
}

export function BreakDown({ task }: { task: Task }) {
  const { run } = useFlow();
  const [level, setLevel] = useState("3");
  const [busy, setBusy] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [broken, show] = useState<Broken>();
  const { cards, change, load, failed } = useCards(false, task._id);
  // Not through run(): it would say "Saved", and this saves nothing.
  async function start() {
    setBusy(true);
    try {
      setModelFailed(false);
      const next = await callFlow<Broken>("capture", "break_down", { taskId: task._id, level: Number(level) });
      if (!next.firstStep?.trim() || !Array.isArray(next.steps)) throw Error("Missing steps");
      show(next);
      await load(true);
    } catch (error) {
      setModelFailed(true);
      run(() => Promise.reject(error));
    } finally {
      setBusy(false);
    }
  }
  // A finished task needs no new steps, but its cards stay, so Undo does too.
  if (!open(task) && !cards.length && !failed) return null;
  return (
    <div className="break-down stack">
      <h3>Break it down</h3>
      {open(task) && (
        <div className="line">
          <Select label="Size of the steps" items={sizes} value={level} disabled={busy} onChange={(e) => setLevel(e.target.value)} />
          <Button disabled={busy} onClick={start}>
            {busy ? "Thinking…" : "Show me steps"}
          </Button>
        </div>
      )}
      {modelFailed && <HelpDoor failure reveal />}
      <StepAnswer text={broken?.firstStep} />
      {broken && (
        <ol>
          {broken.steps.map((step, i) => (
            <li key={`${i} ${step.text}`} dir="auto">
              {step.text}{" "}
              <small>
                {step.minutesLow === step.minutesHigh ? step.minutesLow : `${step.minutesLow} to ${step.minutesHigh}`} min
              </small>
            </li>
          ))}
        </ol>
      )}
      {failed && (
        <p className="line">
          Couldn’t load the steps that wait for you. They are safe.
          <Button onClick={() => load(true)}>Try again</Button>
        </p>
      )}
      {cards.map((card) => (
        <StepsCard key={card.id} proposal={card} onChange={change} />
      ))}
    </div>
  );
}
function Calibration({ tasks, field }: { tasks: Task[]; field: "energy" | "priority" }) {
  const { run, update } = useFlow();
  const [filter, setFilter] = useState("");
  const shown = tasks.filter((task) => !filter || task[field] === filter);
  return (
    <>
      <Select
        label="Filter"
        items={{ "": "All", ...levels }}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {!shown.length && <Empty />}
      {shown.map((task) => (
        <div key={task._id} className="row">
          <span className="grow" dir="auto">
            {task.title}
          </span>
          {task.flexibility === "fixed" && <small>Fixed</small>}
          <Select
            label={field === "energy" ? "Energy" : "Priority"}
            items={field === "energy" ? { "": "—", ...levels } : levels}
            value={task[field] ?? ""}
            onChange={(e) =>
              run(() => update("tasks", task._id, { [field]: e.target.value || null }))
            }
          />
        </div>
      ))}
    </>
  );
}
function Steps({ task, primary }: { task: Task; primary: boolean }) {
  const { update, run } = useFlow();
  const steps = task.checklist ?? [];
  const draft = usePlannerText("step:" + task._id);
  const save = (checklist: Task["checklist"]) => update("tasks", task._id, { checklist });
  return (
    <section>
      <h2 dir="auto">{task.title}</h2>
      {steps.map((step) => (
        <div key={step.id} className="row">
          <label dir="auto">
            <input
              type="checkbox"
              checked={step.completed}
              onChange={() =>
                run(() =>
                  save(
                    steps.map((s) => (s.id === step.id ? { ...step, completed: !s.completed } : s))
                  )
                )
              }
            />
            {step.text}
          </label>
          <Button
            onClick={() => {
              if (confirm("Remove this step?"))
                run(() => save(steps.filter((s) => s.id !== step.id)));
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      <Form
        clear
        primary={primary}
        className="line"
        label="Add"
        after={draft.clear}
        submit={(d) => save([...steps, { id: uuid(), text: value(d, "step"), completed: false }])}
      >
        <Field name="step" required label="New step" {...draft.title} />
        {draft.notice}
      </Form>
    </section>
  );
}

export function OneStep({ hold }: { hold?: Held }) {
  const { rows, day, focus } = useFlow();
  const own = useState(false);
  const [shown, show] = hold ? [hold.shown, hold.show] : own;
  const preferred = rows.day_plans?.find(p => p.localDate === day)?.topTaskIds ?? [];
  const active = rows.tasks.filter(t => open(t) && (!t.doOn || t.doOn <= day)).sort(ordered);
  const task = active.find(t => t._id === focus?.taskId) ??
    preferred.flatMap(id => active.filter(t => t._id === id))[0] ?? active[0];
  const next = task?.checklist?.find(s => !s.completed)?.text;
  return <>
    {!hold && <Button className="link" onClick={() => show(true)}>I’m overwhelmed</Button>}
    {shown && <Sheet label="Just one step" close={() => show(false)}>
      <style>{`[data-slot="dialog-overlay"]:has(+ [role="dialog"] [data-one-step]) { background: var(--tp-ground); }`}</style>
      <p data-one-step="" className="text-xl" dir="auto"><AnswerText text={next || (task
        ? "Look at “" + task.title + "”. Pick one thing you need to begin."
        : "Take one slow breath.")} /></p>
      <HelpDoor />
    </Sheet>}
  </>;
}
