import { CalendarDays, CalendarRange, ListChecks, NotebookPen, PencilLine, Play, Timer } from "lucide-react";
import { secondTap } from "@/components/look/tap";
import { workDay } from "@/lib/quiet";
import { useQuiet } from "@/lib/quiet-store";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnswerText, Help, useHelpGate } from "@/components/coach-crisis/Help";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { coachWord } from "@/components/today/coach-word";
import { DayRule, useOneColumn, usePhone } from "@/components/today/DayRule";
import { AboutDay, BesideDate } from "@/components/today/MoodPick";
import { Hero, Lit, Menu, type MenuItem, Quiet, Rows } from "@/components/look";
import { useNewLook } from "@/components/look/mark";
import { PlanRow, shortDay, undoNext, useSteady } from "@/components/today/PlanRow";
import { DayPicks } from "./DayPicks";
import { portraitOf } from "./glass/portraits";
import { betaScreens, type Screen } from "./routes";
import type { RuleItem } from "@/components/today/rule";
import { Safe } from "@/components/today/Safe";
import { Fold, type Task, TaskLine } from "@/components/today/TaskLine";
import { useMessage } from "@/components/today/use-message";
import { Card } from "@/components/ui/card";
import { reason, type Row, validId } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { createFlow, fail, type StuckStep } from "../../../../packages/core";
import { PlanWithMe } from "@/lib/self/PlanWithMe";
import { saveTodayTask } from "@/lib/projects/store";
import { words } from "@/lib/time/words";
import { ADDED, open, todayLists } from "@/lib/today/order";
import { HabitStrip } from "../habits/Habits";
import { callToday, BlockEditor, DayShape, savedStep, useDay } from "./Plan";
import { Reminders } from "./Reach";
import { QuickAdd } from "./Tasks";
import { Button, Context, Links, levels, To, useFlow } from "./ui";
import { AgentNext } from "../parts/agent-next/Door";
import { Mascot } from "./Zen";

const StartDoor = process.env.NEXT_PUBLIC_TEMPO_PART_START === "1"
  ? lazy(async () => {
      const [{ StartDoor: Door }, { connectSettings }] = await Promise.all([
        import("../parts/start/Door"), import("@/lib/parts/start/ports"),
      ]);
      const Resume = lazy(() => import("../parts/start/Start"));
      const Skills = process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS === "1"
        ? lazy(() => import("../parts/skills/Skills")) : null;

      function Questions() {
        const { uid, prefs, reload, focus } = useFlow();
        const [saved, remember] = useState(false);
        const [open, resume] = useState(false);
        const [skills, showSkills] = useState(false);
        const [invited, invite] = useState(false);
        const [busy, wait] = useState(true);
        const [kept, keep] = useState(false);
        const entry = useRef<HTMLDivElement>(null);
        const door = useRef<HTMLDivElement>(null);
        const back = useRef<HTMLButtonElement>(null);
        useLayoutEffect(() => connectSettings(uid, prefs, remember), [uid, prefs]);
        useLayoutEffect(() => {
          function check() {
            const welcome = document.querySelector("[data-welcome] dialog[open], [data-welcome] aside");
            const help = document.querySelector('a[href="tel:101"], a[href="tel:1201"]');
            wait(!!welcome || (!!help && !entry.current?.contains(help)));
            invite(!!door.current?.firstElementChild);
            // Hide an invitation while help is open, and never take it away. An open dialog would block the page unseen.
            keep(!!door.current?.firstElementChild && !door.current.querySelector("dialog"));
          }
          check();
          const observer = new MutationObserver(check);
          observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "href"] });
          return () => observer.disconnect();
        }, []);
        useEffect(() => {
          if (!Skills) return;
          function launch(event: Event) {
            event.preventDefault();
            showSkills(true);
          }
          window.addEventListener("tempo:open-skills", launch);
          return () => window.removeEventListener("tempo:open-skills", launch);
        }, []);
        useEffect(() => {
          if (skills) back.current?.focus();
        }, [skills]);

        return (
          <div ref={entry} hidden={busy}>
            <div ref={door} hidden={skills}>{(kept || (!busy && !skills)) && <Door />}</div>
            {/* Pending sheets aren't automatic invitations. Leave a way back even on the same day. */}
            {saved && !invited && !skills && !focus && (
              <Button className="link" style={{ minHeight: 44 }} onClick={() => resume(true)}>
                Continue getting to know Tempo
              </Button>
            )}
            <Suspense fallback={<output>Opening…</output>}>
              {open && <Resume close={() => { resume(false); reload?.(); }} />}
              {skills && Skills && (
                <>
                  <Button ref={back} onClick={() => showSkills(false)}>Back to Today</Button>
                  <Skills />
                </>
              )}
            </Suspense>
          </div>
        );
      }
      return { default: Questions };
    }) : null;
const PlayEvents = process.env.NEXT_PUBLIC_TEMPO_PART_PLAY === "1"
  ? lazy(() => import("../parts/play/Events")) : null;
const GoalCard = process.env.NEXT_PUBLIC_TEMPO_PART_GOALBOARD === "1"
  ? lazy(() => import("../parts/goalboard/TodayCard")) : null;
const HobbyCard = process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY === "1"
  ? lazy(() => import("../parts/hobby/TodayCard")) : null;

function Greeting() {
  const { account, uid, prefs } = useFlow();
  const name = account.profile?.name?.trim();
  const personal = name && name !== uid && !name.includes("@") && !validId(name.toLowerCase());
  const he = prefs.locale === "he";
  // The title of the page already says it in the new look.
  if (useNewLook()) return null;
  return (
    <p className="quiet" dir={he ? "rtl" : "ltr"} style={{ overflowWrap: "anywhere" }}>
      {he ? "שלום" : "Hello"}{personal && <>{he ? " " : ", "}<bdi>{name}</bdi></>}.
    </p>
  );
}

type Step = Pick<StuckStep, "firstStep" | "minutes">;

function todayApi(send = fetch) {
  return createFlow(send, Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export async function moveTodayItem(
  api: Pick<ReturnType<typeof createFlow>, "move">,
  rows: { _id: string; updatedAt: number; startsAtMs?: number | null; endsAtMs?: number | null }[],
  item: RuleItem,
  startsAtMs: number
) {
  const row = rows.find(r => r._id === item.id);
  if (!row || row.startsAtMs === null || (item.kind === "event" && row.startsAtMs === undefined)) return fail("stale");
  const duration = row.startsAtMs === undefined ? item.end - item.start
    : row.endsAtMs == null ? 1800000 : row.endsAtMs - row.startsAtMs;
  return api.move({
    kind: item.kind, id: item.id, version: row.updatedAt,
    startsAtMs, endsAtMs: startsAtMs + duration,
  });
}

export async function askForStep(taskId: string, send = fetch): Promise<Step> {
  const { firstStep, minutes } = await todayApi(send).stuck({ taskId });
  if (typeof firstStep !== "string" || !firstStep.trim() || ![1, 2].includes(minutes))
    throw new Error("Missing step");
  return { firstStep, minutes };
}

/** The one open thing: its small step, Start and "I'm stuck". */
function FirstStep({ taskId, title, saved, remember, finish }: {
  /** Ticks the task. The new look has it on the card. */
  finish?: () => void;
  title: string;
  taskId: string;
  saved?: string | null;
  remember: (text: string) => void;
}) {
  const { focus, setFocus, go, run, mock, uid } = useFlow();
  const look = useNewLook();
  const [step, show] = useState<Step>();
  const gate = useHelpGate();
  const warning = gate.read(title);
  const stuck = useRef<HTMLButtonElement>(null);
  const [help, setHelp] = useState(false);
  const [dismissed, dismiss] = useState<string>();
  const [asking, wait] = useState(false);
  const { firstStep, minutes } = step ?? {
    firstStep: (emergencyAnswer(saved) ? null : saved) || "Open it and look at it. You can stop after that.",
    minutes: 2,
  };
  async function ask() {
    if (warning) return setHelp(true);
    wait(true);
    try {
      const reply = await askForStep(taskId);
      if (!emergencyAnswer(reply.firstStep)) remember(reply.firstStep);
      show(reply);
    } catch (error) {
      // Preserve the Workspace session and access error handling.
      if (["session", "approval", "forbidden"].includes(reason(error))) {
        run(async () => { throw error; });
      } else {
        show({ firstStep: saved || "Write down one thing you need to begin.", minutes: 2 });
      }
    } finally {
      wait(false);
    }
  }
  const answer = step?.firstStep ?? (dismissed !== saved ? saved : null);
  if (help || emergencyAnswer(answer)) {
    return (
      <Card className="day-start gap-3 px-4 py-3.5">
        {!help && <p dir="auto"><AnswerText text={answer} /></p>}
        <Help line={help ? warning?.line : answer} hint={help ? warning?.hint : undefined} close={() => {
          if (help) gate.close(warning);
          if (!help) {
            dismiss(saved ?? undefined);
            show(undefined);
          }
          setHelp(false);
          requestAnimationFrame(() => stuck.current?.focus());
        }} />
      </Card>
    );
  }
  function begin() {
    if (!focus) setFocus({ taskId, label: firstStep, startedAt: Date.now(), pausedAt: null, pausedMs: 0 });
    go("tracking");
  }
  if (look) return (
    <Hero className="today-hero" data-task={taskId || undefined} aria-label="Your next thing" data-long={title.length > 34 || undefined} face={portraitOf(uid, mock)}
      note={focus ? "Your timer is running" : minutes === 1 ? "One small thing, one minute" : "One small thing, two minutes"}
      title={<button type="button" onClick={() => go("tasks", taskId)}><bdi>{title}</bdi></button>}
      say={<span aria-live="polite"><AnswerText text={firstStep} /></span>}>
      <Lit onClick={begin}>
        {!focus && <Play aria-hidden="true" size={17} fill="currentColor" />}
        {focus ? "Open current timer" : "Start"}
      </Lit>
      {!mock && <Quiet ref={stuck} busy={asking} onClick={ask}>{asking ? "Finding a step…" : "I'm stuck"}</Quiet>}
      {finish && <Quiet onClick={(event) => { if (!secondTap(event)) finish(); }} aria-label={"Done: " + title}>Done</Quiet>}
    </Hero>
  );
  return (
    <Card className="day-start gap-3 px-4 py-3.5" aria-live="polite">
      <div className="grow">
        <p><b>One small step:</b> <bdi><AnswerText text={firstStep} /></bdi></p>
        <small>{minutes === 1 ? "1 minute" : "2 minutes"}. That’s all for now.</small>
      </div>
      <div className="line">
        <Button className="primary" onClick={() => {
          if (!focus) setFocus({ taskId, label: firstStep, startedAt: Date.now(), pausedAt: null, pausedMs: 0 });
          go("tracking");
        }}>
          {!focus && <Play aria-hidden="true" size={18} fill="currentColor" />}
          {focus ? "Open current timer" : "Start"}
        </Button>
        {!mock && (
          <Button ref={stuck} className="link" disabled={asking} onClick={ask}>{asking ? "Finding a step…" : "I'm stuck"}</Button>
        )}
      </div>
    </Card>
  );
}

function CoachSays({ children, resting }: { children: string; resting: boolean }) {
  return (
    <div className="coach-says">
      <Mascot pose={resting ? "resting" : "steady"} />
      <p>{children}</p>
    </div>
  );
}

// "Show the full day" holds while the app is open. The mood that made the day small is not changed.
let shownFull = "";

export function Today() {
  const flow = useFlow();
  const { settings } = useQuiet(flow);
  const day = settings.edge === "00:00" ? flow.day : workDay(flow.cal, Date.now(), settings.edge);

  // PageTitle lives outside the screen provider, beside the mood portal.
  // Keep its visible date and machine-readable date together before paint.
  useLayoutEffect(() => {
    const title = document.querySelector<HTMLTimeElement>(".page-head time.display");
    if (!title || title.dateTime === day) return;
    title.dateTime = day;
    title.textContent = new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC", weekday: "long", day: "numeric", month: "long",
    }).format(new Date(day));
  });

  return <Context.Provider value={{ ...flow, day }}><TodayContent /></Context.Provider>;
}

function TodayContent() {
  const { rows, day, cal, run, mock, focus, uid, go, client, tick } = useFlow();
  const dates = words(cal.timeZone);
  const [opened] = useState(Date.now);
  const [hint, remember] = useState<{ day: string; taskId: string; text: string }>();
  const [block, edit] = useState<Row<"time_blocks"> | null>(null);
  const [, redraw] = useState(0);
  const { feeling, proposals, small, undo, state, loading, steps, isSmall, idea, waiting: undecided } =
    useDay(day, hint?.day === day ? hint : undefined, block !== null, () => { shownFull = ""; });
  const [skipped, setSkipped] = useState(0);
  const [struck, strike] = useState<string[]>([]);
  const [message, showMessage] = useState(false);
  const [extra, showExtra] = useState(false);
  const [change, setChange] = useState<{ id: string; day: string; message: string; bring: boolean }>();
  const [gone, letGo] = useState(false);
  const look = useNewLook();
  const steady = useSteady(rows.tasks);
  const [choosing, choose] = useState(false);
  const column = useOneColumn();
  const phone = usePhone();

  const plan = rows.day_plans.find((r) => r.localDate === day);
  const top = plan?.topTaskIds ?? [];
  const kept = useRef<{ day: string; ids: string[] }>({ day, ids: [] });
  const lists = todayLists({
    tasks: look ? steady.seen : rows.tasks, top, day, cal, opened,
    focus: focus && !focus.stopped ? focus.taskId : null,
    kept: kept.current.day === day ? kept.current.ids : [],
  });
  const { active, current, earlier, finished, working, three, fresh, rest } = !look ? lists : {
    active: lists.active.filter((task) => steady.real([task]).every(open)),
    current: lists.current,
    earlier: steady.real(lists.earlier),
    finished: rows.tasks.filter((t) => t.status === "done" && t.completedAt != null && cal.date(t.completedAt) === day),
    working: lists.working && steady.real([lists.working]).find(open),
    three: steady.real(lists.three), fresh: steady.real(lists.fresh), rest: steady.real(lists.rest),
  };
  const moved = change?.day === day && active.find((t) => t._id === change.id);
  function schedule(task: Task, doOn: string | null) {
    // Even a matching day needs the version check. Another tab may have moved it.
    setChange(undefined);
    run(() => saveTodayTask(client, uid, mock, task, { doOn }), () => {
      const on = cal.dueDay(task);
      const due = on && new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC", day: "numeric", month: "long",
      }).format(new Date(on));
      setChange({
        id: task._id, day, bring: !!doOn && doOn > day,
        message: !doOn && due ? "Still due " + due : doOn ? "Planned for " + dates.day(doOn) : "No date",
      });
    });
  }
  const ids = three.map((t) => t._id).join();
  useEffect(() => {
    // The first look at the day also waits for the server, so the places are kept from the first full page.
    kept.current = { day, ids: ids ? ids.split(",") : [] };
  }, [day, ids]);
  // In the new look the card goes on to the next one when the three are done.
  const next = working ?? three.find(open) ?? (look ? [...fresh, ...rest].find(open) : undefined);

  const asked = isSmall && shownFull === uid + day;
  const full = !isSmall || asked;
  const from = cal.startOfDay(day);
  const to = cal.startOfDay(shift(day, 1));
  const items: RuleItem[] = [
    ...rows.time_blocks.map((b): RuleItem => ({
      id: b._id, title: b.title, start: b.startsAtMs, end: b.endsAtMs, kind: "block",
      status: b.status, rest: b.kind === "break", taskId: b.taskId,
    })),
    ...rows.calendar_events.flatMap((e): RuleItem[] =>
      e.startsAtMs == null ? [] : [{
        id: e._id, title: e.title, start: e.startsAtMs, end: e.endsAtMs ?? e.startsAtMs + 1800000, kind: "event",
      }]),
  ].filter((i) => i.start < to && i.end > from);
  const allDay = rows.calendar_events.filter((e) => e.startsAtMs == null && cal.intersects(e, day));

  const first = state?.tasks[0];
  const target = first && rows.tasks.find((t) => t._id === first.id);
  const step = (task: Pick<Task, "_id" | "title" | "checklist">, small = false) => (
    <FirstStep key={day + task._id} taskId={task._id} title={task.title}
      finish={!small && rows.tasks.some((t) => t._id === task._id) ? () => {
        const saved = rows.tasks.find((t) => t._id === task._id);
        if (!saved) return;
        steady.onTick(task._id);
        undoNext(task._id);
        run(() => tick(saved));
      } : undefined}
      remember={(text) => remember({ day, taskId: task._id, text })}
      saved={(hint?.day === day && hint.taskId === task._id && hint.text) || savedStep(state?.blocks, task._id) ||
        task.checklist?.find((s) => !s.completed)?.text} />
  );
  const isNext = full || !small ? next : (target ?? undefined);
  const timed = focus && !focus.stopped ? rows.tasks.find((t) => t._id === focus.taskId) : undefined;
  const running = focus && !focus.stopped && (!timed || open(timed)) ? (timed?.title ?? focus.label ?? undefined) : undefined;
  const word = coachWord({
    short: phone, running, now: Date.now(), time: dates.time, small: !!small && !full, mood: state?.plan.mood ?? null,
    done: three.length > 0 && !three.some(open) ? finished.length : 0,
    next: isNext && {
      id: isNext._id, title: isNext.title, priority: isNext.priority, status: isNext.status,
      picked: top.includes(isNext._id), dueAt: isNext.dueAt, minutes: isNext.timeEstimate,
      timed: !isNext.dueOn && isNext.dueAt != null && isNext.dueAt > from && isNext.dueAt < to,
    },
    items,
    ...(idea && { idea: {
      title: idea.title, taskId: typeof idea.payload.taskId === "string" ? idea.payload.taskId : undefined,
      start: Number(idea.payload.startsAtMs), why: idea.why,
    } }),
  });
  const known = [
    // The card says what to do. Why this comes first stands with the rest that is known about the day.
    look && isNext && word,
    plan?.intention && <>Intention: <bdi>{plan.intention}</bdi></>,
    plan?.energy && `Energy today: ${levels[plan.energy].toLowerCase()}`,
    isNext && (isNext.energy || isNext.projectName) && (
      <><bdi>{isNext.title}</bdi>: {[isNext.energy && `energy ${levels[isNext.energy].toLowerCase()}`, isNext.projectName].filter(Boolean).join(", ")}</>
    ),
  ].filter(Boolean);
  const about = known.length > 0 && (
    <div className="day-about quiet">
      {known.map((words, i) => <p key={i} dir="auto">{words}</p>)}
    </div>
  );
  const mood = <BesideDate>{mock ? about && <AboutDay>{about}</AboutDay> : feeling(about)}</BesideDate>;
  const line = (task: Task) => (
    <TaskLine key={task._id} task={task} draw={struck.includes(task._id)}
      finished={() => strike((old) => [...old, task._id])}>
      {task === next && (
        <>
          <div className="coach-says"><p>{word}</p></div>
          {step(task)}
          {task.description && <p dir="auto" className="quiet today-facts">{task.description}</p>}
        </>
      )}
    </TaskLine>
  );

  // On a small day, what came in is said in words. The rest of the day waits behind one press.
  const quiet = !mock && !!small && !full;
  const waiting = useMessage();
  const opens = waiting.coach || waiting.reminder;
  useEffect(() => {
    if (!opens) showMessage(false);
  }, [opens]);
  const arrived = current.filter((t) => t.createdAt > opened - ADDED && t._id !== first?.id);

  if (loading)
    return (
      <div className="today-main">
        {mood}
        <DayShape />
      </div>
    );
  if (quiet)
    return (
      <div className="today-main today-small">
        {StartDoor ? <>{mood}<Greeting /></> : mood}
        <CoachSays resting={!first}>{word}</CoachSays>
        {steps(first && step(target ?? { _id: first.id, title: first.title }, true))}
        {AgentNext && <Safe what="your agents"><Suspense fallback={null}><AgentNext place="today" small /></Suspense></Safe>}
        {(opens || arrived.length > 0) && (
          <div className="line today-waiting">
            {opens && (
              <Button className="link" aria-expanded={message} onClick={() => showMessage(!message)}>
                {waiting.coach ? "The coach left you a message" : "A reminder is waiting"}
              </Button>
            )}
            {arrived.length > 0 && (
              <Button className="link" aria-expanded={extra} onClick={() => showExtra(!extra)}>
                {arrived.length === 1 ? "1 more thing is waiting" : `${arrived.length} more things are waiting`}
              </Button>
            )}
          </div>
        )}
        <div ref={waiting.ref} className="today-message" hidden={!message || !opens}><Safe what="the messages"><Reminders /></Safe></div>
        {extra && <ul className="today-list">{arrived.map((t) => <TaskLine key={t._id} task={t} />)}</ul>}
        <p className="quiet today-whole">
          Everything else is still here.{" "}
          <Button className="link" onClick={() => {
            shownFull = uid + day;
            redraw((n) => n + 1);
          }}>Show the full day</Button>
        </p>
      </div>
    );
  const others = (
    <>
      <Safe what="the messages"><Reminders /></Safe>
      {!mock && <Safe what="planning with you"><PlanWithMe day={day} cards={undecided} /></Safe>}
      {proposals}
      <section>
        <h2>Habits</h2>
        <Safe what="your habits"><HabitStrip /></Safe>
        <To screen="habits" className="link" />
      </section>
      {StartDoor && !mock && (
        <Safe what="your questions" key={uid}>
          <Suspense fallback={null}><StartDoor /></Suspense>
        </Safe>
      )}
      {HobbyCard && !mock && (
        <Safe what="your new hobby" key={"hobby" + uid}><Suspense fallback={null}><HobbyCard /></Suspense></Safe>
      )}
      {PlayEvents && !mock && state?.plan.date === day && !isSmall && (state.plan.mood ?? 3) > 2 && (
        <Safe what="your journey" key={uid + day}>
          <Suspense fallback={null}><PlayEvents /></Suspense>
        </Safe>
      )}
    </>
  );
  if (look) {
    const to = (screen: Screen, label: string, icon: React.ReactNode): MenuItem[] =>
      mock || betaScreens.has(screen) ? [{ label, icon, onSelect: () => go(screen) }] : [];
    const row = (task: Task, more: { note?: string; letGo?: boolean } = {}) =>
      <PlanRow key={task._id} task={task} onTick={steady.onTick} letGo {...more} />;
    const plan = [...three, ...fresh].filter((t) => t !== next);
    const folded = rest.filter((t) => t !== next);
    const later = rows.tasks.filter(open).length - active.filter((t) => current.some((c) => c._id === t._id) || earlier.includes(t)).length;
    const clock = (ms: number) => (ms % 3600000 ? dates.time(ms) : dates.hour(ms));
    const ahead = items.filter((i) => i.status !== "done" && i.status !== "skipped" && i.end > Date.now()).sort((a, b) => a.start - b.start)[0];
    return (
      <>
        <div className="today-main today-new">
          {mood}
          {asked && (
            <p className="quiet">
              This is your full day.{" "}
              <Quiet onClick={() => {
                shownFull = "";
                redraw((n) => n + 1);
              }}>Back to the small day</Quiet>
            </p>
          )}
          {next ? <>
            {step(next)}
            {cal.dueDay(next) && <p className="today-facts" data-due="">{shortDay(next, day, cal)}</p>}
            {next.description && !emergencyAnswer(next.description) && <p dir="auto" className="today-facts">{next.description}</p>}
          </> : (
            <Hero className="today-hero" small aria-label="Your next thing" face={portraitOf(uid, mock)}
              note={finished.length ? finished.length === 1 ? "One thing done today" : `${finished.length} things done today` : "Nothing is waiting for you now"}
              title={finished.length ? "That is enough for today" : active.length ? "Nothing planned for today" : "A quiet page"}
              say={later + earlier.length > 0 ? later + earlier.length === 1 ? "1 more thing is in your tasks. It can stay there."
                : `${later + earlier.length} more things are in your tasks. They can stay there.` : "If something comes up, write it down below."}>
              {active.length > 0 && <Lit onClick={() => go("tasks")}>See your tasks</Lit>}
            </Hero>
          )}
          <section className="today-plan" aria-label="Your plan">
            {active.length + plan.length > 0 && (
              <div className="today-plan-head">
                <h2 className="look-title">{plan.length ? next ? "Later, if you like" : "Today" : "Your plan"}</h2>
                <Menu label="More for your plan" items={[
                  ...(mock ? [] : [{ label: "Choose today’s tasks", icon: <ListChecks />, onSelect: () => choose(true) }]),
                  ...to("plan", "Edit schedule", <PencilLine />),
                  ...to("tasks", "All tasks", <CalendarRange />),
                ]} />
              </div>
            )}
            {plan.length > 0 && <Rows>{plan.map((task) => row(task, { note: fresh.includes(task) && open(task) ? "just added" : undefined }))}</Rows>}
            {(folded.length > 0 || earlier.length > 0) && (
              <div className="today-folds">
                {folded.length > 0 && <Fold label={`${folded.length} more`}><Rows>{folded.map((task) => row(task))}</Rows></Fold>}
                {earlier.length > 0 && (
                  <Fold label="Left over from before" className="day-later">
                    <Rows>{earlier.map((task) => row(task))}</Rows>
                    {!mock && !undo && earlier.some((task) => task.doOn) && (
                      <div className="today-start-fresh">
                        <p>Start fresh clears past planned days{process.env.NEXT_PUBLIC_DOMAINS === "on" ? " for the tasks shown here" : ""}. Deadlines stay. You can undo for five minutes.</p>
                        <Quiet onClick={() => run(() => todayApi().startFresh(day, process.env.NEXT_PUBLIC_DOMAINS === "on" ? earlier.map((task) => task._id) : undefined), () => setSkipped(0))}>Start fresh</Quiet>
                      </div>
                    )}
                  </Fold>
                )}
              </div>
            )}
            {skipped > 0 && <output>{skipped === 1 ? "Couldn’t restore 1 task because it changed." : `Couldn’t restore ${skipped} tasks because they changed.`}</output>}
            {undo && <Quiet onClick={() => run(async () => {
              const result = await todayApi().undoFresh(day, undo);
              setSkipped(result.skipped);
            })}>Undo start fresh</Quiet>}
          </section>
          <QuickAdd primary={false} />
          {choosing && <DayPicks hold={{ shown: true, show: choose }} />}
        </div>
        <section className="today-day" aria-label="Your day">
          <div className="today-day-head">
            <h2 className="look-title">Your day</h2>
            <span>{!ahead ? items.length ? "Free now" : "" : ahead.start > Date.now() ? `Free until ${clock(ahead.start)}` : `Until ${clock(ahead.end)}`}</span>
            <Menu label="More for your day" items={[
              ...to("plan", "Edit schedule", <PencilLine />), ...to("calendar", "Calendar", <CalendarDays />), ...to("tracking", "Timer", <Timer />),
              ...to("daily", "Daily note", <NotebookPen />), ...to("weekly", "Weekly page", <CalendarRange />), ...to("dump", "Brain dump", <ListChecks />),
            ]} />
          </div>
          {allDay.map((e) => (
            <Button key={e._id} className="text today-allday" onClick={() => go("calendar")}>
              <small>All day</small> <bdi>{e.title}</bdi>
            </Button>
          ))}
          {!items.length && !allDay.length && <p className="quiet">No plans yet.</p>}
          <DayRule key={day} day={day} cal={cal} items={items}
            open={(item) => item.kind === "event" ? go("calendar") : edit(rows.time_blocks.find((b) => b._id === item.id) ?? null)}
            move={mock ? undefined : (item, startsAtMs) =>
              moveTodayItem({ move: input => callToday("move", { ...input }) }, [...rows.time_blocks, ...rows.calendar_events], item, startsAtMs)} />
        </section>
        <div className="today-rest">
          {AgentNext && <Safe what="your agents"><Suspense fallback={null}><AgentNext place="today" /></Suspense></Safe>}
          {GoalCard && <Suspense><GoalCard small={!!small} /></Suspense>}
          {others}
        </div>
        {block && <BlockEditor day={day} block={block} close={() => edit(null)} />}
      </>
    );
  }
  return (
    <>
      <div className="today-main">
        {StartDoor ? <>{mood}<Greeting /></> : mood}
        {!next && <CoachSays resting>{word}</CoachSays>}
        {asked && (
          <p className="quiet">
            This is your full day.{" "}
            <Button className="link" onClick={() => {
              shownFull = "";
              redraw((n) => n + 1);
            }}>Back to the small day</Button>
          </p>
        )}
        <section className="today-three">
          <h2 className={next ? "sr-only" : undefined}>Three things today</h2>
          {three.length > 0 && <ul className="today-list">{three.map(line)}</ul>}
          {fresh.length > 0 && (
            <ul className="today-list today-fresh">
              {fresh.map((t) => <TaskLine key={t._id} task={t} note="just added" />)}
            </ul>
          )}
        </section>
        {AgentNext && <Safe what="your agents"><Suspense fallback={null}><AgentNext place="today" /></Suspense></Safe>}
        {GoalCard && <Suspense><GoalCard small={!!small} /></Suspense>}
        {(rest.length > 0 || earlier.length > 0) && (
          <div className="today-folds">
            {rest.length > 0 && (
              <Fold label={`${rest.length} more`}>
                <ul className="today-list">{rest.map((t) => <TaskLine key={t._id} task={t} />)}</ul>
              </Fold>
            )}
            {!!earlier.length && (
              <Fold label="Left over from before" className="day-later">
                <ul className="today-list">
                  {earlier.map((task) => (
                    <TaskLine key={task._id} task={task}>
                      <div className="line">
                        <Button className="link" onClick={() => schedule(task, day)}>Bring to today</Button>
                        <Button className="link" onClick={() => schedule(task, shift(day, 1))}>Tomorrow</Button>
                        <Button className="link" onClick={() => schedule(task, null)}>No date</Button>
                        <Button className="link" onClick={() => run(() => saveTodayTask(client, uid, mock, task, { status: "cancelled" }), () => letGo(true))}>Let it go</Button>
                      </div>
                    </TaskLine>
                  ))}
                </ul>
                {!mock && !undo && earlier.some((task) => task.doOn) && (
                  <>
                    <p className="quiet">Start fresh clears past planned days{process.env.NEXT_PUBLIC_DOMAINS === "on" ? " for the tasks shown here" : ""}. Deadlines stay. You can undo for five minutes.</p>
                    <Button onClick={() => run(() => todayApi().startFresh(day, process.env.NEXT_PUBLIC_DOMAINS === "on" ? earlier.map((task) => task._id) : undefined), () => setSkipped(0))}>
                      Start fresh
                    </Button>
                  </>
                )}
              </Fold>
            )}
          </div>
        )}
        {change && moved && (
          <output className="quiet">
            {change.message}
            {change.bring && !earlier.includes(moved) && (
              <Button className="link" onClick={() => schedule(moved, day)}>Bring to today</Button>
            )}
          </output>
        )}
        {gone && <output className="quiet">Let go. You can find it under Cancelled in Tasks.</output>}
        {skipped > 0 && (
          <output>
            {skipped === 1
              ? "Couldn’t restore 1 task because it changed."
              : `Couldn’t restore ${skipped} tasks because they changed.`}
          </output>
        )}
        {undo && (
          <Button
            onClick={() =>
              run(async () => {
                const result = await todayApi().undoFresh(day, undo);
                setSkipped(result.skipped);
              })
            }
          >
            Undo start fresh
          </Button>
        )}
        <QuickAdd primary={!next} />
        {!column && <Links to={["dump", "tracking"]} />}
      </div>
      <section className="today-day" aria-label="Your day">
        <div className="today-day-head">
          <h2>Your day</h2>
          <To screen="plan" className="link">Edit schedule</To>
        </div>
        {allDay.map((e) => (
          <Button key={e._id} className="text today-allday" onClick={() => go("calendar")}>
            <small>All day</small> <bdi>{e.title}</bdi>
          </Button>
        ))}
        {!items.length && !allDay.length && <p className="quiet">No plans yet.</p>}
        <DayRule
          key={day}
          day={day}
          cal={cal}
          items={items}
          open={(item) =>
            item.kind === "event" ? go("calendar") : edit(rows.time_blocks.find((b) => b._id === item.id) ?? null)}
          move={mock ? undefined : (item, startsAtMs) =>
            moveTodayItem({ move: input => callToday("move", { ...input }) }, [...rows.time_blocks, ...rows.calendar_events], item, startsAtMs)}
        />
        <Links to={column ? ["dump", "tracking", "calendar", "daily", "weekly"] : ["calendar", "daily", "weekly"]} />
      </section>
      <div className="today-rest">
        {others}
      </div>
      {block && <BlockEditor day={day} block={block} close={() => edit(null)} />}
    </>
  );
}
