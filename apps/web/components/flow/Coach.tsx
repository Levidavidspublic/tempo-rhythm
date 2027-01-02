import type { DraftReason } from "../chat/CoachThread";
import { TaskReview, useReviewHelp, useReviewRecovery } from "./TaskReview";
import { earlierRows, invalidPlan, planItems, readRows, replan, type ReviewRow } from "./task-review";
import { ChevronDown } from "lucide-react";
import { restoredItems } from "../chat/checklist";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { type FormEvent, useCallback, useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { ReadAloudSetting } from "@/components/chat/ReadAloudButton";
import { type ChatCards, UniversalChat } from "@/components/chat/UniversalChat";
import type { Fact } from "@/lib/ai/coach-memory";
import { ASK_NAME, aboutMinutes, fallbackStep, type StuckStep, writeStuck } from "@/lib/ai/coach-stuck";
import { type Proposal, type Row, reason, uuid } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { doseSentence, medicineWords, namesMedicine } from "@/lib/ai/dose";
import { crisis, emergencyAnswer } from "@/lib/ai/crisis";
import { AnswerText, Help, HelpLines, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { useNowledge } from "./Nowledge";
import { Drafts, type SessionDrafts } from "./Pages";
import { ProposalCard } from "./ProposalCard";
import { SkillCoach } from "./Skills";
import { TooLong } from "./TooLong";
import { Button, Field, To, useFlow } from "./ui";
import { Mascot } from "./Zen";

export { crisis };

// A modal select disables every link outside its popup. Keep these choices in the form.
/** `none` is what it says while `value` is not one of the choices. It never names another choice then. */
function TaskChoice({ tasks, value, none, choose }: {
  tasks: Row<"tasks">[]; value: string; none: string; choose: (id: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const choices = [{ _id: "", title: "Something else" }, ...tasks];
  const selected = choices.find(task => task._id === value);
  function finish() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <fieldset onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === "Escape" && open) {
        event.stopPropagation();
        finish();
      }
    }}>
      <label htmlFor={id}>Which task?</label>
      <Button ref={trigger} id={id} role="combobox" style={{ width: "100%", justifyContent: "space-between" }} aria-expanded={open} aria-controls={id + "-list"}
        onClick={() => setOpen(!open)}
        onKeyDown={event => { if (event.key === "ArrowDown") setOpen(true); }}>
        {selected?.title ?? none}<ChevronDown aria-hidden size={16} />
      </Button>
      {open && <div id={id + "-list"} role="listbox" aria-label="Which task?" style={{ maxHeight: "12rem", overflowY: "auto" }}
        onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const item = event.target as HTMLElement;
          const next = event.key === "ArrowDown" ? item.nextElementSibling : item.previousElementSibling;
          if (next instanceof HTMLElement) next.focus();
        }}>
        {choices.map(task => (
          <Button key={task._id} role="option" style={{ width: "100%" }} aria-selected={task === selected}
            autoFocus={task === (selected ?? choices[0])} tabIndex={task === (selected ?? choices[0]) ? 0 : -1}
            onClick={() => { choose(task._id); finish(); }}>
            {task.title}
          </Button>
        ))}
      </div>}
    </fieldset>
  );
}

function StepHelp({ failure }: { failure: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button>Help is available</Button></DialogTrigger>
        {!open && <HelpLines />}
        <DialogContent hideCloseButton aria-describedby={undefined}>
          <DialogTitle className="sr-only">Help is available</DialogTitle>
          <Help close={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
      {failure && <output><small>If you need help now, help is available.</small></output>}
    </>
  );
}

/** Where the words for one task wait. Words for "Something else" have no task in their key. */
const draftKey = (key: string, task: string) => task ? key + ":" + task : key;
/** The task whose words were typed last, "" for "Something else". Undefined when no words wait. */
function lastTask(drafts: SessionDrafts | null, key: string) {
  const own = [...(drafts?.pages.keys() ?? [])].findLast(k => k === key || k.startsWith(key + ":"));
  return own?.slice(key.length + 1);
}

/** One step of two minutes or less, then the next. Open it on a task with go("coach", taskId). */
function useStuck(active: boolean, key: string, persist: (key: string, value: string) => void, open: () => void) {
  const { client, uid, id, screen, asked: request } = useFlow();
  /** The task that go("coach", task) asks for. On other screens `id` is theirs. */
  const asked = screen === "coach" || screen === "chat" ? id : "";
  const [listed, list] = useState<{ attempt: number; tasks: Row<"tasks">[] }>();
  const reads = useRef(0);
  /** Tasks the server did not find, each with the last read that had begun by then. Only a later read can bring one back. */
  const [missing, lose] = useState<{ id: string; read: number }[]>([]);
  const tasks = (listed?.tasks ?? []).filter(t => !missing.some(m => m.id === t._id));
  const [failedAttempt, setFailedAttempt] = useState<number>();
  const [attempt, retryTasks] = useState(0);
  const drafts = useContext(Drafts);
  const [taskId, pick] = useState(() => id || (lastTask(drafts, key) ?? ""));
  const task = tasks.find(t => t._id === taskId);
  const unread = failedAttempt === attempt;
  /** The server did not find it, or the list that was read for it does not have it. */
  const gone = !!taskId && !task && (listed?.attempt === attempt || missing.some(m => m.id === taskId));
  const loading = !!taskId && !task && !gone && !unread;
  const [early, setEarly] = useState(false);
  const words = (task: string) => drafts?.pages.get(draftKey(key, task))?.body ?? "";
  const [text, setText] = useState(() => words(taskId));
  const revision = useRef(0);
  function invalidate() {
    revision.current++;
    setBusy(false);
    setEarly(false);
    warn("");
  }
  function write(value: string, task = taskId) {
    invalidate();
    setText(value);
    if (!drafts) return;
    const own = draftKey(key, task);
    // Taken out first, so that the words typed last stand last.
    drafts.pages.delete(own);
    if (value) drafts.pages.set(own, {
      title: "", body: value, inline: "", base: { title: "", body: "" },
    });
    persist(own, value);
  }
  const [step, show] = useState<StuckStep & { question?: string }>();
  const [done, setDone] = useState<string[]>([]);
  const [tooBig, setTooBig] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, warn] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  /** Help that was open when the task changed. It stays until the person closes it, without the words that opened it. */
  const [held, hold] = useState<{ hint?: string }>();
  // The step and the words of the task before belong to that task. Its words wait under its key and come back with it.
  function change(next: string, picked = false) {
    if (next === taskId) return;
    gate.reset();
    close(false);
    pick(next);
    // Words typed before any task was picked are about the task the person picks now, unless it has words of its own.
    if (picked && !taskId && !words(next)) {
      drafts?.pages.delete(draftKey(key, ""));
      write(text, next);
      return;
    }
    if (help) hold({ hint });
    setText(words(next));
    restart();
  }
  // The coach stays mounted, so a later go("coach", other) has to change the task here.
  const follow = useEffectEvent((next: string) => {
    open();
    if (next === taskId && (task || !listed)) return;
    change(next);
    if (!tasks.some(t => t._id === next)) retryTasks(n => n + 1);
  });
  useLayoutEffect(() => {
    if (asked) follow(request?.id ?? asked);
  }, [asked, request]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const read = ++reads.current;
    client.list(uid, "tasks").then(
      (rows) => {
        if (!live) return;
        setFailedAttempt(undefined);
        lose(old => old.filter(m => m.read >= read));
        list({
          attempt,
          tasks: rows
            .filter((t) => t.status === "todo" || t.status === "in_progress")
            .sort(
              (a, b) =>
                Number(b.status === "in_progress") - Number(a.status === "in_progress") ||
                b.updatedAt - a.updatedAt
            ),
        });
      },
      () => { if (live) setFailedAttempt(attempt); }
    );
    return () => {
      live = false;
    };
  }, [active, client, uid, attempt]);
  // The step takes the place of the button that asked for it, so the focus goes to the step.
  useEffect(() => {
    if (active && step) heading.current?.focus();
  }, [active, step]);

  const title = task?.title ?? "";
  const gate = useHelpGate();
  const field = useRef<HTMLInputElement>(null);
  const worried = gate.read(text, [title], title);
  const [closed, close] = useState(false);
  async function ask(nextDone: string[], nextTooBig: string[]) {
    if (busy) return;
    if (worried) {
      close(false);
      if (worried.hint) return;
      show({ firstStep: doseSentence("emergency", text || title), minutes: 1, alone: true, askNext: "" });
      return;
    }
    if (text.length > 1000) return;
    // Only a task that the picker shows is sent.
    if (taskId && !task) {
      setEarly(true);
      return;
    }
    const submitted = revision.current;
    setBusy(true);
    warn("");
    try {
      const next = await callFlow<StuckStep>("coach", "stuck", {
        ...(taskId ? { taskId } : {}),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        // With no task and no words, saying "I'm stuck" is still enough to get a step.
        text: writeStuck({
          text: text.trim() || (taskId ? "" : "I’m stuck"),
          done: nextDone,
          tooBig: nextTooBig,
        }),
      });
      if (submitted !== revision.current) return;
      if (typeof next.firstStep !== "string" || !next.firstStep.trim()) throw Error("Missing step");
      setDone(nextDone);
      setTooBig(nextTooBig);
      show({ ...next, question: [title, text].filter(Boolean).join("\n") });
    } catch (e) {
      // This is about the task, so it counts also when the person has gone on.
      if (taskId && reason(e) === "missing") lose(old => [...old, { id: taskId, read: reads.current }]);
      else if (submitted === revision.current) warn("That didn’t work. Try again in a moment.");
    } finally {
      if (submitted === revision.current) setBusy(false);
    }
  }
  function restart() {
    show(undefined);
    setDone([]);
    setTooBig([]);
    invalidate();
  }
  const begin = (event: FormEvent) => {
    event.preventDefault();
    void ask([], []);
  };
  const emergency = emergencyAnswer(step?.firstStep);
  const naming = step?.askNext === ASK_NAME;
  const raised = !!emergency || (!!worried && !closed && (!step || naming));
  // Clear words of danger get no "something else" line, also when a hint stands beside them.
  const hint = (raised && !worried?.hint) || (held && !held.hint) ? undefined : worried?.hint ?? held?.hint;
  function closeHelp() {
    hold(undefined);
    requestAnimationFrame(() => field.current?.focus());
    // Help that was only held says nothing about this task, so its step stays.
    if (!raised) return;
    gate.close(worried);
    close(true);
    show(undefined);
  }
  const help = (raised || held) && <Help hint={hint} close={closeHelp} typing />;
  if (!active) return { panel: null, help };
  const editing = !step || naming;
  const contacts = (editing || held) && (help || <StepHelp failure={!!problem} />);
  const panel = (
    <>
    <section className="coach-stuck" aria-busy={busy}>
      {step && (
        <div className="coach-step">
          {!step.alone && <small>{done.length ? `Step ${done.length + 1}` : "First step"}</small>}
          <h2 ref={heading} tabIndex={-1} dir="auto">
            <AnswerText text={step.firstStep} />
          </h2>
          <ReplyHelp text={medicineWords(step.firstStep, step.question)} />
          {!step.alone && (
            <p className="quiet">
              {aboutMinutes(step.minutes)} {naming ? step.askNext : "Only this. The rest can wait."}
            </p>
          )}
        </div>
      )}
      {!step && <h2>Stuck on something?</h2>}
      {taskId && !task && !loading && (
        <div className="line">
          {gone && <p role="alert">That task is not in your list anymore.</p>}
          <Button onClick={() => {
            change("");
            requestAnimationFrame(() => field.current?.focus());
          }}>Go on without a task</Button>
        </div>
      )}
      {early && loading && <output>Your tasks are still loading.</output>}
      {!step || naming ? (
        <form onSubmit={begin}>
          {unread && <p role="alert">Couldn’t load tasks. <Button onClick={() => retryTasks(n => n + 1)}>Try again</Button></p>}
          {tasks.length > 0 && (
            <TaskChoice tasks={tasks} value={taskId} none={loading ? "Loading tasks…" : "Choose a task"}
              choose={id => change(id, true)} />
          )}
          <Field
            ref={field}
            label="What is in the way? (optional)"
            value={text}
            onChange={(e) => { gate.reset(); close(false); write(e.target.value); }}
          />
          <TooLong text={text} limit={1000} />
          <Button className="primary" type="submit" disabled={busy}>
            I’m stuck
          </Button>
        </form>
      ) : step.alone ? (
        <Button onClick={emergency ? closeHelp : restart}>Close</Button>
      ) : (
        <div className="line">
          <Button
            className="primary"
            disabled={busy}
            onClick={() => void ask([...done, step.firstStep], tooBig)}
          >
            Done, next step
          </Button>
          <Button disabled={busy} onClick={() => void ask(done, [...tooBig, step.firstStep])}>
            Make it smaller
          </Button>
          <Button disabled={busy} onClick={restart}>
            That’s enough for now
          </Button>
        </div>
      )}
      {busy && <output>Finding one small step…</output>}
      {problem && <p role="alert">{problem}</p>}
      {step && !step.alone && done.length > 0 && (
        <div>
          <h3>Done so far</h3>
          <ul>
            {done.map((s) => (
              <li key={s} dir="auto">
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    {!editing && <HelpDoor failure={!!problem || fallbackStep(step?.firstStep)} />}
    </>
  );
  return { panel, help: contacts };
}

export function Coach() {
  const { uid, mock } = useFlow();
  return (
    <LocaleProvider>
      <Conversation
        key={uid + String(mock)}
        storageKey={`tempo:coach:${mock ? "practice" : "live"}:${uid}`}
      />
    </LocaleProvider>
  );
}

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

function Conversation({ storageKey }: { storageKey: string }) {
  const { mock, id, rows, run, create, update, day, cal, client, uid } = useFlow();
  // Only /coach preloads this table. The other address uses the same account-scoped read.
  const [loadedId, setLoadedId] = useState<string | null>();
  const [loadError, setLoadError] = useState(false);
  const settings = rows.coach_settings?.[0];
  const settingsId = settings?._id ?? loadedId;
  const [dial, set] = useState(settings?.dial ?? 5);
  const drafts = useContext(Drafts);
  const [text, draft] = useState(() => drafts?.pages.get(storageKey)?.body ?? "");
  const [actionSaved, savedAction] = useState("");
  const [picked, setPicked] = useState(() => restoredItems(drafts?.pages.get(storageKey)?.fields?.items, text));
  const [proposal, review] = useState("");
  // Both drafts belong to this account's conversation, even when history or
  // messages replace the entire tools subtree.
  const stepKey = storageKey + ":step";
  const [{ panel, returnToStep }, navigate] = useState({
    panel: !mock && (id || lastTask(drafts, stepKey) !== undefined) ? "step" : "",
    returnToStep: false,
  });
  const [storageError, warn] = useState(false);
  function persist(key: string, value: string) {
    drafts?.flush();
    if (mock || !value) return;
    try {
      // A failed write can leave a valid but older tab backup in place.
      const saved = JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1") ?? "null");
      const pages = new Map<string, { body: string }>(JSON.parse(saved.data).pages);
      if (saved.owner !== uid || pages.get(key)?.body !== value) warn(true);
    } catch {
      warn(true);
    }
  }
  const { panel: stuck, help: stepWarning } = useStuck(panel === "step", stepKey, persist, () => {
    // As on the first opening with a task.
    if (!mock) navigate({ panel: "step", returnToStep: false });
  });
  const memory = useNowledge();
  const show = useCallback((name: string) => {
    navigate(current => {
      // Dictation and file selection close Add. Closing history opens the thread.
      if (!name) return {
        panel: current.panel === "add" && current.returnToStep ? "step" : "",
        returnToStep: false,
      };
      return {
        panel: name,
        returnToStep: name !== "step" && (current.panel === "step" || current.returnToStep),
      };
    });
  }, []);
  function showMessages() {
    navigate({ panel: "", returnToStep: false });
  }
  function back() {
    navigate(current => ({ panel: current.returnToStep ? "step" : "", returnToStep: false }));
  }
  function toggle(name: string) {
    if (panel === name) back();
    else show(name);
  }
  useEffect(() => {
    if (rows.coach_settings || loadedId !== undefined || panel !== "options") return;
    let live = true;
    setLoadError(false);
    client.list(uid, "coach_settings").then(
      (list) => {
        if (!live) return;
        setLoadedId(list[0]?._id ?? null);
        set(list[0]?.dial ?? 5);
      },
      () => live && setLoadError(true)
    );
    return () => {
      live = false;
    };
  }, [client, uid, panel, rows.coach_settings, loadedId]);
  const [ids, renew] = useState<string[]>([]);
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const focusDraft = useCallback((node: HTMLHeadingElement | null) => {
    draftHeading.current = node;
    node?.focus();
  }, []);
  const group = useId();
  const [plans, setPlans] = useState(() => {
    const fields = drafts?.pages.get(storageKey)?.fields;
    const one = readRows(fields?.one);
    const lines = readRows(fields?.lines);
    const unread = [one === null && fields?.one, lines === null && fields?.lines].filter(Boolean).join("\n");
    return {
      cleared: fields?.cleared === "yes", one: one ?? [], lines: lines ?? [],
      single: fields?.taskMode === "one" || (!fields?.taskMode && fields?.source === "message"),
      ...(unread ? { unread } : {}),
    };
  });
  const recovery = useReviewRecovery(storageKey, plans.unread);
  const oneTask = plans.single;
  const tasks = oneTask ? plans.one : plans.lines;
  const lines = text.split("\n").map(line => line.trim()).filter(Boolean);
  // The composer owns the exact original message, including the recheck on Accept.
  const rowHelp = useReviewHelp(proposal === "tasks"
    ? tasks.filter(row => row.sourceLine !== text || row.title !== text) : [], text);
  const issue = rowHelp.blocked ? "Check the task text before saving." : proposal === "tasks" ? invalidPlan(tasks) : "";
  function updateDraft(value: string, reason: DraftReason | "skill", items?: string[]) {
    if (reason === "message" && value === text && (plans.lines.length || plans.one.length)) return;
    savedAction("");
    setPicked(items);
    draft(value);
    review("");
    const empty = { lines: [], one: [], single: false, cleared: false };
    if (reason === "sent" || reason === "reset") return remember(value, empty);
    if (reason === "edited") {
      // A person can clear the field before choosing a message or checklist.
      // Hold edits for that choice only, until they start typing a new draft.
      if (!value) return remember(value, { ...plans, cleared: true });
      return remember(value, plans.cleared ? empty : plans);
    }
    remember(value, {
      ...empty, lines: earlierRows(day, plans.lines, plans.one),
      single: reason === "message" && namesMedicine(value),
    }, items);
  }
  function remember(value: string, next: typeof plans, items?: string[]) {
    setPlans({ ...next, unread: undefined });
    if (!drafts) return;
    if (value || next.lines.length || next.one.length) {
      drafts.pages.set(storageKey, {
        title: "", body: value, inline: "", base: { title: "", body: "" },
        fields: {
          ...(next.cleared ? { cleared: "yes" } : {}),
          taskMode: next.single ? "one" : "lines", one: JSON.stringify(next.one), lines: JSON.stringify(next.lines),
          ...(items ? { items: JSON.stringify(items) } : {}),
        },
      });
    } else drafts.pages.delete(storageKey);
    persist(storageKey, value);
  }
  function planTasks(single: boolean) {
    if (picked) {
      // A checklist item can itself contain a line break or a numbered title.
      if (plans.lines.every(row => row.earlier)) remember(text, {
        cleared: false, single: false, one: [], lines: [...picked.map((title): ReviewRow => ({
          id: uuid(), sourceLine: title, title, day, minutes: "", decision: "keep",
        })), ...plans.lines],
      }, picked);
      return;
    }
    const rows = single
      ? replan(text, day, plans.one, true, plans.lines)
      : replan(text, day, plans.lines, false, plans.one);
    // Keep only one editable copy, including when reopening older two-list drafts.
    remember(text, { cleared: false, single, lines: single ? [] : rows, one: single ? rows : [] });
  }
  function changeTasks(next: ReviewRow[]) {
    remember(text, { ...plans, [oneTask ? "one" : "lines"]: next }, picked);
  }
  const starters = (waiting: boolean) => (
    <div className="coach-start">
      {mock && !panel && recovery}
      <p>
        {mock
          ? "Live replies are off, but you can still draft and review an action here."
          : "Tell me what you’re stuck on. I’ll give you one small step."}
      </p>
      <div className="line">
        {!mock && <Button onClick={() => show("step")}>I’m stuck</Button>}
        <Button disabled={waiting} onClick={() => show("draft")}>Draft an action</Button>
        <Button onClick={() => show("ground")}>I feel overwhelmed</Button>
        {mock && <Button onClick={() => show("options")}>Coach intensity</Button>}
      </div>
      {waiting && <p>Wait for Coach to finish before drafting an action.</p>}
    </div>
  );
  const tools = (unread: boolean, stopForHelp: () => boolean) => panel && (
    <div className="stack coach-tools">
      <div className="line">
        <Button className="link" onClick={back}>
          {panel === "ground" ? "Return" : returnToStep ? "Back to step" : "Back to messages"}
        </Button>
        {unread && <span>New answer</span>}
      </div>
      {panel === "step" && stuck}
      {panel === "ground" && (
        <div>
          <Mascot pose="resting" />
          <h2>Feel the ground beneath your feet.</h2>
          <p>For ten seconds, name one thing you can see.</p>
        </div>
      )}
      {panel === "draft" && (
        <>
          <h2 tabIndex={-1} ref={focusDraft}>Draft an action</h2>
          {recovery}
          <p>Send is off while you draft an action. Write below, then choose what to save.</p>
          {!mock && !proposal && <SkillCoach text={text} apply={steps => updateDraft(steps, "skill")} />}
          {!proposal ? (
            <div className="line">
              {Object.entries({
                tasks: "Plan tasks",
                notes: "Note",
                templates: "Template",
              }).map(([key, label]) => (
                <Button
                  className={key === "tasks" ? "primary" : undefined}
                  key={key}
                  disabled={!text.trim()}
                  onClick={() => {
                    renew([uuid()]);
                    if (key === "tasks") planTasks(oneTask);
                    review(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          ) : (
            <section>
              <h2 tabIndex={-1} ref={focusHeading}>
                Review ·{" "}
                {proposal === "tasks" ? "Tasks" : proposal === "notes" ? "Note" : "Template"}
              </h2>
              {proposal === "tasks" ? (
                <>
                  {!picked && text.includes("\n") && (
                    <fieldset className="line">
                      <legend>Save as</legend>
                      <label>
                        <input type="radio" name={group} checked={oneTask} onChange={() => planTasks(true)} />
                        One task
                      </label>
                      <label>
                        <input type="radio" name={group} checked={!oneTask} onChange={() => planTasks(false)} />
                        One task per line ({lines.length})
                      </label>
                    </fieldset>
                  )}
                  {tasks.some(row => row.earlier) && <small>Earlier edits are below the current tasks.</small>}
                  <TaskReview help={rowHelp} rows={tasks} change={changeTasks} />
                </>
              ) : <p dir="auto" className="coach-review-text">{text}</p>}
              <Button
                className="primary"
                disabled={!!issue}
                disabledReason={issue}
                onClick={() => {
                  if (stopForHelp()) return;
                  run(
                    async () => {
                      if (proposal === "tasks")
                        return client.addPlan(
                          uid,
                          planItems(tasks, cal)
                        );
                      if (proposal === "notes")
                        return create(
                          "notes",
                          { title: lines[0], body: text, pageType: "plain" },
                          ids[0]
                        );
                      return create(
                        "templates",
                        { name: lines[0], body: text, periodType: "none" },
                        ids[0]
                      );
                    },
                    () => {
                      draft("");
                      review("");
                      setPicked(undefined);
                      remember("", { cleared: false, lines: [], one: [], single: false });
                      const count = tasks.filter(row => row.decision === "keep").length;
                      savedAction(picked && proposal === "tasks"
                        ? count === 1 ? "1 task saved." : count + " tasks saved."
                        : "Action saved.");
                      back();
                    }
                  );
                }}
              >
                Accept and save
              </Button>
              <Button onClick={() => {
                review("");
                draftHeading.current?.focus();
              }}>Cancel</Button>
            </section>
          )}
        </>
      )}
      {panel === "options" && (
        <>
          <div className="line">
            {!mock && <To screen="memory">What Tempo remembers</To>}
            <To screen="history" />
            <To screen="tracking" />
          </div>
          {!mock && <ReadAloudSetting />}
          <h2>Coach intensity</h2>
          {loadError ? (
            <p role="alert">Coach intensity didn’t load. Reopen Settings to try again.</p>
          ) : !rows.coach_settings && loadedId === undefined ? (
            <output>Loading coach intensity…</output>
          ) : (
            <>
              <Mascot pose={dial < 4 ? "leaning" : "steady"} />
              <Field
                label={`${"Coach intensity"} · ${dial}`}
                type="range"
                min={0}
                max={10}
                value={dial}
                onChange={(e) => set(Number(e.target.value))}
              />
              <div className="line">
                <Button onClick={() => set(Math.max(0, dial - 2))}>
                  Bad day · {dial} → {Math.max(0, dial - 2)}
                </Button>
                <Button
                  onClick={() =>
                    run(async () => {
                      if (settingsId) return update("coach_settings", settingsId, { dial });
                      const saved = await create("coach_settings", { dial });
                      if (!rows.coach_settings) setLoadedId(saved);
                    })
                  }
                >
                  Save dial
                </Button>
              </div>
            </>
          )}
          {!mock && memory}
        </>
      )}
    </div>
  );
  return (
    <UniversalChat
      embedded
      coach={{ storageKey, mock, text, write: updateDraft, panel, show, showMessages, toggle, tools, starters, storageError, actionSaved, stepHelp: stepWarning }}
      cards={(state) => <>{!panel && recovery}<Cards {...state} /></>}
    />
  );
}

/** The person asked to forget something. It is their fact, so it goes only after their yes. */
function ForgetCard({ fact, before }: { fact: Fact; before?: string }) {
  const [confirmed, confirm] = useState("");
  const { run, remove } = useFlow();
  const [state, set] = useState<"ask" | "gone" | "kept">("ask");
  return (
    <section
      className="proposal-card"
      aria-label={`Forget: ${fact.content}`}
      data-component="ForgetCard"
      data-status={state}
    >
      <div>
        <small>Forget a memory</small>
        <h3 dir="auto">{fact.content}</h3>
      </div>
      <output>
        {state === "ask"
          ? "Still remembered. It waits for your yes."
          : state === "gone"
            ? "Forgotten. I won’t use it again. You can undo this for five minutes."
            : "Kept. Nothing changed."}
      </output>
      {state === "ask" && before && <small>From before your last message</small>}
      {state === "ask" && (
        <div className="line">
          <Button
            className="primary"
            onClick={() => before && before !== confirmed ? confirm(before) :
              run(
                () => remove("memories", fact.id),
                () => set("gone")
              )
            }
          >
            {before && before === confirmed ? "Confirm forget" : "Forget it"}
          </Button>
          <Button onClick={() => set("kept")}>Keep it</Button>
        </div>
      )}
    </section>
  );
}

/** The cards to show when a chat is opened again: those that wait, and those that can still be undone. */
export const openCards = (all: readonly Proposal[], now: number) =>
  all.filter(
    (p) =>
      p.status === "pending" ||
      (p.status === "accepted" && p.undoUntil !== null && p.undoUntil > now)
  );

/** What the coach wants to keep or forget in this chat, each waiting for a yes. */
function Cards({ opened, made, lastTurn, lastMessage, savedMessageAt, decided }: ChatCards) {
  const [waiting, setWaiting] = useState<Proposal[]>([]);
  const [failedAttempt, setFailedAttempt] = useState<number>();
  const [attempt, retry] = useState(0);
  const failed = failedAttempt === attempt;
  useEffect(() => {
    setWaiting([]);
    setFailedAttempt(undefined);
    if (!opened) return;
    let live = true;
    callFlow<{ proposals: Proposal[] }>("coach", "proposals.list", {
      from: { area: "coach", id: opened },
    }).then(
      (out) => live && setWaiting(openCards(out.proposals, Date.now())),
      () => live && setFailedAttempt(attempt)
    );
    return () => {
      live = false;
    };
  }, [opened, attempt]);
  // One answer may produce several siblings. Preserve decisions (including Undo)
  // across replies, but never offer an older pending batch alongside a new one.
  const batch = made.findLast(m => m.proposals?.length || m.forget.length);
  const proposals = new Map<string, Proposal>();
  for (const p of waiting) {
    if (!batch || p.status !== "pending") proposals.set(p.id, p);
  }
  for (const reply of made) {
    for (const p of reply.proposals ?? []) {
      if (reply === batch || p.status !== "pending") proposals.set(p.id, p);
    }
  }
  const old = lastTurn?.role === "user" || (batch && batch.id !== lastTurn?.id);
  function changed(proposal: Proposal) {
    setWaiting(all => all.map(p => p.id === proposal.id ? proposal : p));
    decided(proposal);
  }
  return (
    <div className="stack" aria-live="polite">
      {[...proposals.values()].map((p) => (
        <div key={p.id} className="coach-proposal">
          {p.kind === "memory" && <h2>Remember this?</h2>}
          <ProposalCard proposal={p} area="coach" onChange={changed}
            before={old || (!batch && (made.length || !savedMessageAt || p.createdAt < savedMessageAt))
              ? lastMessage ?? "earlier" : undefined} />
        </div>
      ))}
      {batch?.forget.map((f) => (
        <ForgetCard key={batch.id + f.id} fact={f} before={old ? lastMessage : undefined} />
      ))}
      {(failed || made.at(-1)?.proposals === null) && (
        <p role="alert">
          {failed
            ? "The cards of this chat didn’t load."
            : "I couldn’t make the card to keep that. Nothing is saved. Tell me again in a moment."}
        </p>
      )}
      {failed && <Button onClick={() => retry(n => n + 1)}>Try loading cards again</Button>}
    </div>
  );
}

/** Both Workspace addresses share the same screen and account draft. */
export const Chat = Coach;
