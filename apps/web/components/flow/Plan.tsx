import { type CSSProperties, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoodPick } from "@/components/today/MoodPick";
import { Struck } from "@/components/today/TaskLine";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type Proposal,
  type Details,
  type Level,
  type Row,
  uuid,
} from "@/lib/insforge/flow/contract";
import { dateWords, dayLists } from "@/lib/projects/board";
import { words, zoneLabel } from "@/lib/time/words";
import { calendar, minutes } from "@/lib/insforge/flow/dates";
import { callFlow, checkTime } from "@/lib/insforge/flow/operations";
import { ProposalCard } from "./ProposalCard";
import { usePlannerText } from "./Pages";
import { Button, Context, Field, Form, levels, Select, Sheet, To, useFlow, value } from "./ui";

// Match the Workspace clock before a preference has been saved, keeping the JSON contract intact.
export function callToday<T = Record<string, unknown>>(op: string, input: Record<string, unknown>, onTimeChoice?: (at: number) => void) {
  const send = (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-tempo-zone", Intl.DateTimeFormat().resolvedOptions().timeZone);
    return fetch(url, { ...init, headers });
  };
  return callFlow<T>("today", op, input, Object.assign(send, { preconnect: fetch.preconnect }), onTimeChoice);
}

type DayBlock = { taskId: string | null; firstStep: string | null; status: string };
type DayState = {
  /** The first steps of the screen's own clock could not be read. Then a task without one is not known to have none. */
  stepsUnread?: boolean;
  blocks: DayBlock[];
  tasks: { id: string; title: string }[];
  plan: { date: string; timezone: string; doneKeys: string[]; mood: number | null; mode: "normal" | "small"; undoUntil: number | null };
  load: { minutes: number; limit: number };
};
type Cards = { proposals: Proposal[] };

export function cardDeadline(p: Proposal, drafts?: ReadonlySet<string>) {
  if (p.status === "pending" && drafts?.has(p.id)) return Infinity;
  if (p.status === "pending") return Number(p.payload.startsAtMs);
  return p.status === "accepted" ? p.undoUntil ?? 0 : 0;
}

export function suggestionState(list: Proposal[], drafts: ReadonlySet<string>, now: number) {
  const cards = list.filter(p => cardDeadline(p, drafts) > now);
  const pending = cards.some(p => p.status === "pending");
  const expired = list.some(p => p.status === "pending" && cardDeadline(p) <= now);
  return { cards, pending, canSuggest: drafts.size === 0 && (!pending || expired) };
}

// Wall fields are compatibility fields for the shared editor and SQL validator.
export function localBlock(payload: Proposal["payload"], zone: string) {
  const cal = calendar(zone);
  const start = Number(payload.startsAtMs);
  return {
    ...payload, localDate: cal.date(start), startMinute: minutes(cal.time(start)),
    durationMinutes: (Number(payload.endsAtMs) - start) / 60000,
  };
}

export function dayPreview(payload: Proposal["payload"], planZone: string, displayZone: string) {
  const saved = localBlock(payload, planZone);
  const repair = saved.startMinute !== payload.startMinute || saved.localDate !== payload.localDate;
  return {
    // Only inconsistent legacy cards need wall fields restored from the saved instants.
    editorPayload: repair ? saved : payload,
    repair,
    durationMinutes: saved.durationMinutes,
    when: words(displayZone).range(Number(payload.startsAtMs), Number(payload.endsAtMs)),
  };
}

export function dayProposal(card: Proposal, planZone: string, preference: string, screen: string) {
  const zone = screen === "plan" ? planZone : preference;
  const preview = dayPreview(card.payload, planZone, zone);
  const { kind, taskId } = card.payload;
  const why = [zoneLabel(preview.when, zone, preference), preview.durationMinutes + " min", kind,
    taskId && "linked to a task", card.why].filter(Boolean).join(" · ");
  // The shared editor reads wall fields from the stored payload and converts
  // a changed start with its calendar. Both must use the saved plan's zone.
  return {
    proposal: { ...card, payload: preview.editorPayload, why: card.status === "rejected" ? card.why : why },
    cal: calendar(planZone),
    dayNote: planZone === preference ? undefined :
      `Your plan uses ${planZone} time and your setting is ${preference}. To move this to another day, accept it first, then move the block on your plan.`,
    repair: card.status === "pending" && preview.repair,
  };
}

function DayCard({ card, planZone, onEdit, onRefused }: {
  onRefused: (card: Proposal) => void;
  card: Proposal;
  planZone: string;
  onEdit: (id: string, editing: boolean) => void;
}) {
  const flow = useFlow();
  const { cal: { timeZone: preference }, screen, run } = flow;
  const { proposal, cal, repair, dayNote } = useMemo(
    () => dayProposal(card, planZone, preference, screen),
    [card, planZone, preference, screen]
  );
  const root = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  const [notice, setNotice] = useState("");
  // ProposalCard owns the form and has no edit-mode or field customization props.
  // Keep its original day in FormData for Start and Minutes, without a date picker.
  useEffect(() => {
    const node = root.current;
    if (!node || card.status !== "pending") return;
    let current: HTMLFormElement | null = null;
    const sync = () => {
      const next = node.querySelector("form");
      const day = next?.querySelector<HTMLInputElement>('input[name="day"][type="date"]');
      if (dayNote && day) day.type = "hidden";
      if (current === next) return;
      current = next;
      setForm(next);
      setNotice("");
      onEdit(card.id, !!next);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(node, { childList: true, subtree: true, attributeFilter: ["type"] });
    // A session check pauses effects without closing the editor. Clearing the
    // draft here would expire a past-start card before its form can resume.
    return () => observer.disconnect();
  }, [card.id, card.status, dayNote, onEdit]);
  const style = planZone === preference ? undefined : {
    "--tp-start-zone": JSON.stringify(`(${planZone})`),
  } as CSSProperties;
  return (
    <div ref={root} className={repair ? "day-repair" : undefined} style={style}
      onSubmitCapture={(event) => {
        if (!form) return;
        const duration = Number(new FormData(form).get("minutes"));
        if (duration < 5 || duration > 720) {
          event.preventDefault();
          event.stopPropagation();
          setNotice("Choose 5 to 720 minutes, then try again.");
        } else {
          setNotice("");
        }
      }}
    >
      {form && createPortal(<>
        {dayNote && <p className="day-note">{dayNote}</p>}
        {notice && <p role="alert">{notice}</p>}
      </>, form)}
      <Context.Provider value={{ ...flow, cal }}>
        <ProposalCard area="today" proposal={proposal} onRefused={onRefused} />
      </Context.Provider>
      {repair && (
        <Button className="primary" onClick={() => run(async () => {
          const out = await callToday<{ proposal?: Proposal }>("accept_repaired_block", { id: card.id });
          if (out.proposal?.status === "rejected") onRefused(out.proposal);
          return out;
        })}>Accept</Button>
      )}
    </div>
  );
}

/** The saved first step of a task on this day. */
export const savedStep = (blocks: DayBlock[] | undefined, taskId: string) =>
  blocks?.find((b) => b.taskId === taskId && b.status !== "skipped" && b.firstStep)?.firstStep;

/** `chosen` hears that a feeling was picked. `editing`: another form is open on the screen, so a small day waits until it is closed. */
/** The person can say yes or no only to a card with a real id and a time. A row without them is not drawn. */
const canDecide = (p: Proposal) => typeof p.id === "string" && p.id.trim() !== "" &&
  Number(p.payload.endsAtMs) > Number(p.payload.startsAtMs);

async function readDay(date: string, today: string, zone: string) {
  const [day, { proposals }] = await Promise.all([
    callToday<DayState>("open_day", { date }).then(async (day) => {
      if (day.plan.timezone === zone) return day;
      // The plan keeps the clock it was made with. A block near midnight can be today on this screen and
      // another day on the plan. `range` reads the same day on the screen's clock, so its first step shows too.
      const here = await callToday<{ blocks: DayBlock[] }>("range", { from: date, to: date }).catch(() => null);
      return here ? { ...day, blocks: [...here.blocks, ...day.blocks] } : { ...day, stepsUnread: true };
    }),
    callToday<Cards>("proposals.list", { from: { area: "coach", id: "today:" + date } }),
  ]);
  const list = proposals.filter(p => p.status !== "pending" ||
    (canDecide(p) && date === today && calendar(zone).date(Number(p.payload.startsAtMs)) === today &&
      (!p.payload.taskId || day.tasks.some((task) => task.id === p.payload.taskId))));
  return { day, list };
}
const openDays = new Set<{ of: string; take: (next: Awaited<ReturnType<typeof readDay>>) => void }>();
/** Reads today again for whatever screen of it is open by then. Gives the cards that wait there for a yes. */
export async function refreshDay(uid: string, today: string, zone: string) {
  const key = [uid, today, zone].join();
  // One that opens after this has begun reads for itself, and later than this.
  const before = [...openDays].filter((one) => one.of === key);
  const next = await readDay(today, today, zone);
  for (const one of before) if (openDays.has(one)) one.take(next);
  return next.list.filter((p) => p.status === "pending" && cardDeadline(p) > Date.now());
}

export function useDay(date: string, hint?: { taskId: string; text: string }, editing = false, chosen?: () => void) {
  const { mock, rows, run, reload, day: today, cal, screen, uid } = useFlow();
  const zone = cal.timeZone;
  const [state, set] = useState<DayState>();
  const [list, setList] = useState<Proposal[]>([]);
  const [now, setNow] = useState(Date.now);
  const [drafts, setDrafts] = useState<ReadonlySet<string>>(() => new Set());
  const onEdit = useCallback((id: string, editing: boolean) => {
    setDrafts(previous => {
      if (previous.has(id) === editing) return previous;
      const next = new Set(previous);
      if (editing) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  // Only the Accept reply carries the refusal text. A list can omit the card or still show it pending.
  const [refusals, setRefusals] = useState<Proposal[]>([]);
  useEffect(() => {
    // Cancel is observed on the form. Retire other drafts only when their
    // proposal disappears or receives a decision, including a refusal.
    setDrafts(previous => {
      if (!previous.size) return previous;
      const keep = new Set(list.filter(p => previous.has(p.id) && p.status === "pending" &&
        !refusals.some(r => r.id === p.id)).map(p => p.id));
      return keep.size === previous.size ? previous : keep;
    });
  }, [list, refusals]);
  const refused = refusals.filter(p => p.from.id === "today:" + date);
  const remaining = list.filter(p => !refused.some(r => r.id === p.id));
  const { cards, pending, canSuggest } = suggestionState(remaining, drafts, now);
  const [full, noSpace] = useState(false);
  const [error, failed] = useState(false);
  useEffect(() => {
    // A new Workspace snapshot follows every write, including proposal decisions.
    if (mock || !rows.tasks) return;
    let active = true;
    const take = (next: Awaited<ReturnType<typeof readDay>>) => {
      active = false;
      set(next.day);
      failed(false);
      setNow(Date.now());
      setList(next.list);
    };
    readDay(date, today, zone).then(
      (next) => active && take(next),
      () => active && failed(true)
    );
    // A newer read of the same day takes the place of this one.
    const one = { of: [uid, date, zone].join(), take };
    openDays.add(one);
    return () => {
      active = false;
      openDays.delete(one);
    };
  }, [date, mock, rows.tasks, today, uid, zone]);
  useEffect(() => {
    // Track the original start even during editing so closing the form applies expiry immediately.
    const next = Math.min(...list.map(p => cardDeadline(p)).filter(deadline => deadline > now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(2147483647, Math.max(0, next - Date.now()))
    );
    return () => clearTimeout(timer);
  }, [list, now]);
  const undo = state?.plan.undoUntil;
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(
      () =>
        set(
          (prev) =>
            prev && {
              ...prev,
              plan: { ...prev.plan, undoUntil: null },
            }
        ),
      Math.max(0, undo - Date.now())
    );
    return () => clearTimeout(timer);
  }, [undo]);
  const [saving, setSaving] = useState<{ key: string; done: boolean }>();
  // Until the new day is read, the screen stays as it is. An open form is never closed by a small day.
  const isSmall = state?.plan.mode === "small";
  const busy = drafts.size > 0 || editing;
  const small = isSmall && !busy;
  const loading = !mock && !state && !error;
  function onStep(key: string, done: boolean) {
    const date = state?.plan.date;
    run(async () => {
      setSaving({ key, done });
      try {
        const { doneKeys } = await callToday<{ doneKeys: string[] }>("set_step", { date, key, done });
        set((prev) => prev && prev.plan.date === date ? { ...prev, plan: { ...prev.plan, doneKeys } } : prev);
      } finally {
        setSaving(undefined);
      }
    });
  }
  const feeling = (about?: ReactNode) => !mock && (<>
    {state?.stepsUnread && (
      <p role="alert">
        Some first steps didn’t load. <Button className="link" onClick={reload}>Load them again</Button>
      </p>
    )}
    <MoodPick
      about={about}
      mood={state?.plan.mood ?? null}
      editing={busy}
      warn={error || busy}
      note={
        busy
          ? isSmall
            ? "Your small day begins when you save or cancel your edits."
            : "Save or cancel your edits before choosing very low or low."
          : error
            ? "Couldn’t load your mood. Try again."
            : isSmall
              ? "Small day · Choose okay or higher for the full plan."
              : "Very low or low keeps it small. The other three show the full plan."
      }
      choose={(n) => {
        chosen?.();
        run(() => callToday("set_mood", { date, mood: n }));
      }}
    />
  </>);
  const proposals = !mock && today === date && (
    <section className="day-ideas">
      <h2>{screen === "today" ? "Ideas for your day" : "Three main things"}</h2>
      {state && (
        <small>
          {state.load.minutes} min planned, including breaks · Aim for {state.load.limit} min or
          less
        </small>
      )}
      {canSuggest && (
        <Button
          className={screen === "today" ? undefined : "primary"}
          onClick={() =>
            run(async () => {
              const result = await callToday<Cards>("suggest_day", { date });
              noSpace(!result.proposals.length);
            })
          }
        >
          Suggest my day
        </Button>
      )}
      {full && !pending && <p>There’s little room left. You can move a block to make space.</p>}
      {state && [...cards, ...refused].map((p) => (
        <DayCard key={p.id} card={p} planZone={state.plan.timezone} onEdit={onEdit}
          onRefused={card => setRefusals(old => [...old.filter(p => p.id !== card.id), card])} />
      ))}
    </section>
  );
  const steps = (first?: ReactNode) =>
    state && (
      <SmallSteps
        firstSteps={state.tasks.slice(0, 3).map((t) =>
          hint?.taskId === t.id ? hint.text : savedStep(state.blocks, t.id) ??
            (state.stepsUnread ? "its first step didn’t load" : undefined))}
        titles={state.tasks.map((t) => t.title)}
        taskIds={state.tasks.map((t) => t.id)}
        doneKeys={state.plan.doneKeys}
        saving={saving}
        onStep={onStep}
      >
        {first}
      </SmallSteps>
    );
  return {
    mood: feeling(), feeling, proposals, undo, state, loading, steps, isSmall,
    /** The cards on the screen now that wait for a yes. */
    waiting: state ? cards.filter((p) => p.status === "pending") : [],
    /** The first idea that waits for a yes. */
    idea: cards.find((p) => p.status === "pending"),
    // Before the day is known there is only its shape: never the full page for a moment.
    small: loading ? <DayShape /> : small && steps(),
  };
}

/** The shape of the page while the day is read. */
export function DayShape() {
  return (
    <div className="day-shape">
      <output className="sr-only">Loading your day…</output>
      <Skeleton className="h-14" />
      {[0, 1, 2].map((n) => (
        <Skeleton key={n} className="h-11" />
      ))}
    </div>
  );
}

type StepProps = {
  titles: string[];
  firstSteps?: (string | null | undefined)[];
  taskIds?: string[];
  doneKeys: string[];
  saving?: { key: string; done: boolean };
  onStep: (key: string, done: boolean) => void;
  /** What stands under the first one: its step, with Start. */
  children?: ReactNode;
};

/** One small thing. The other two are one press away. */
export function SmallSteps({ titles, firstSteps, taskIds, doneKeys, saving, onStep, children }: StepProps) {
  const defaults = ["Take a sip of water", "Rest your eyes for a moment", "Take one slow breath"];
  const [more, show] = useState(false);
  const [drawn, draw] = useState<string>();
  const id = useId();
  return (
    <section className="small-day">
      <h2>One small thing</h2>
      <ol className="small-steps">
        {defaults.map((step, i) => {
          const key = taskIds?.[i] ?? step;
          const done = saving?.key === key ? saving.done : doneKeys.includes(key);
          const words = (
            <span>
              <Struck done={done} draw={drawn === key}>
                {!titles[i] ? step : i === 0 && children ? <bdi>{titles[i]}</bdi> : (
                  <><bdi>{titles[i]}</bdi>: {firstSteps?.[i] || "two minutes to start"}</>
                )}
              </Struck>
              {saving?.key === key ? " · Saving…" : done && " · Done for today"}
            </span>
          );
          return (
            <li key={key} hidden={i > 0 && !more}>
              <div className="small-step">
                <div className="step-choice">
                  <Checkbox
                    aria-label={titles[i] || step}
                    id={id + i}
                    checked={done}
                    onCheckedChange={(next) => {
                      draw(next === true ? key : undefined);
                      onStep(key, next === true);
                    }}
                  />
                  {taskIds?.[i] ? (
                    <To className="text" screen="tasks" id={taskIds[i]} aria-label={"Open " + titles[i]}>
                      {words}
                    </To>
                  ) : <label htmlFor={id + i}>{words}</label>}
                </div>
              </div>
              {i === 0 && children}
            </li>
          );
        })}
      </ol>
      <p className="quiet">
        {more ? "Pick any one. " : ""}It’s fine to stop there.{" "}
        <Button className="link" aria-expanded={more} onClick={() => show(!more)}>
          {more ? "Show only the first" : "Pick another small thing"}
        </Button>
      </p>
    </section>
  );
}

type Block = Row<"time_blocks">;
/**
 * Where a block is now. `time` is its clock time there: as long as the form shows that, the block keeps its instant.
 * `typed` is what the person typed after the move was asked for. It stays in the form.
 */
type Place = { date: string; time: string; startsAtMs: number; endsAtMs: number; version: number; typed?: Typed };
type Typed = { time?: string; minutes?: string };
/**
 * Moves that were saved while the change after them was not. The screen can still hold the old row then, also after the
 * editor was closed, so the next try goes on from here. A newly read row has another version, and with it another key.
 */
const placed = new Map<string, Place>();
/** Typed since the last save was asked for, by the same key. It outlives a closed editor and goes with its draft. */
const typedSince = new Map<string, Typed>();
export function Plan({ day }: { day: string }) {
  const { rows, cal, create, update } = useFlow();
  const plan = rows.day_plans.find((p) => p.localDate === day);
  const intention = usePlannerText("plan:" + day, plan?.intention ?? "", "", {
    energy: plan?.energy ?? "medium",
    top: (plan?.topTaskIds ?? []).join(","),
  });
  const openTasks = rows.tasks.filter((r) => r.status === "todo" || r.status === "in_progress");
  const ids = intention.fields.top.split(",").filter((id) => openTasks.some((r) => r._id === id));
  if (intention.review) return intention.review;
  const { current, earlier, future } = dayLists(openTasks, day, cal);
  // A saved pick stays checked until the person removes it, even after a day change.
  const available = [...current, ...earlier.filter((r) => ids.includes(r._id)), ...future.filter((r) => ids.includes(r._id))];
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
        <Select name="energy" label="Energy" items={levels} {...intention.field("energy")} />
        <h3>Top three</h3>
        {available.map((r) => (
            <label key={r._id} htmlFor={`plan-pick-${r._id}`} dir="auto" className="plan-choice">
              <Checkbox
                id={`plan-pick-${r._id}`}
                aria-labelledby={`plan-title-${r._id}`}
                aria-describedby={r.doOn || r.dueAt != null ? `plan-due-${r._id}` : undefined}
                checked={ids.includes(r._id)}
                disabled={!ids.includes(r._id) && ids.length >= 3}
                onCheckedChange={(checked) =>
                  intention.change({
                    top: (checked === true
                      ? [...ids, r._id]
                      : ids.filter((id) => id !== r._id)
                    ).join(","),
                  })
                }
              />
              <span id={`plan-title-${r._id}`}>{r.title}</span>
              {(r.doOn || r.dueAt != null) && <small id={`plan-due-${r._id}`}> · {dateWords({ ...r, today: cal.date(), cal, compact: "list" })}</small>}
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
  const { client, uid, rows, cal, run, mock } = useFlow();
  const date = b?.localDate ?? day;
  const zone = rows.day_plans.find((plan) => plan.localDate === date)?.timezone ?? cal.timeZone;
  const [id] = useState(uuid);
  const text = usePlannerText("block:" + (b?._id ?? day), b?.title, "", {
    time: b ? calendar(zone).time(b.startsAtMs) : "09:00",
    minutes: String(b ? (b.endsAtMs - b.startsAtMs) / 60000 : 25),
    kind: b?.kind ?? "focus",
    link: b?.taskId ?? b?.habitId ?? "",
  }, () => {
    typedSince.delete(key);
    const moved = placed.get(key);
    if (moved) placed.set(key, { ...moved, typed: undefined });
  });
  const key = b ? [uid, b._id, b.updatedAt].join() : "";
  const waiting = placed.get(key);
  const place: Place | undefined = b ? waiting ?? {
    date, time: calendar(zone).time(b.startsAtMs), startsAtMs: b.startsAtMs, endsAtMs: b.endsAtMs, version: b.updatedAt,
  } : undefined;
  // The draft of the form is older than a saved move, so the form shows the saved place until the person types another.
  const shown = (name: keyof Typed, there: string) =>
    waiting && waiting.typed?.[name] !== text.fields[name] ? there : text.fields[name];
  const time = shown("time", place?.time ?? "");
  const length = shown("minutes", place ? String((place.endsAtMs - place.startsAtMs) / 60000) : "");
  function type(patch: Typed) {
    typedSince.set(key, { ...typedSince.get(key), ...patch });
    const moved = placed.get(key);
    if (moved) placed.set(key, { ...moved, typed: { ...moved.typed, ...patch } });
    text.change(patch);
  }
  async function move(from: Place, startsAtMs: number, endsAtMs: number) {
    const { item } = await callToday<{ item: { version: number; startsAtMs?: number; endsAtMs?: number } }>("move", {
      kind: "block", id: b?._id, version: from.version, startsAtMs, endsAtMs,
    });
    const start = item.startsAtMs ?? startsAtMs;
    const next = {
      date: calendar(zone).date(start), time: calendar(zone).time(start), startsAtMs: start,
      endsAtMs: item.endsAtMs ?? endsAtMs, version: item.version, typed: typedSince.get(key),
    };
    placed.set(key, next);
    return next;
  }
  const kind = text.fields.kind as Details["kind"];
  const { current, earlier, future } = dayLists(
    rows.tasks.filter((r) => r.status === "todo" || r.status === "in_progress"), date, cal
  );
  const finish = () => {
    text.clear();
    close();
  };
  if (text.review)
    return (
      <Sheet close={close} label="Time block">
        {text.review}
      </Sheet>
    );
  return (
    <Sheet close={close} label="Time block">
      <Form
        after={finish}
        submit={async (d) => {
          typedSince.delete(key);
          const time = value(d, "time"),
            durationMinutes = Number(value(d, "minutes")),
            // The same clock time can come twice in one night. An unchanged one keeps its instant.
            start = place && time === place.time && calendar(zone).date(place.startsAtMs) === place.date
              ? place.startsAtMs : calendar(zone).at(place?.date ?? date, time),
            link = value(d, "link");
          let startsAtMs = mock ? start : await checkTime("block:" + (b?._id ?? id), start, start + durationMinutes * 60000);
          const target = calendar(zone).date(startsAtMs);
          let version = place?.version;
          if (place && target !== place.date)
            ({ version, startsAtMs } = await move(place, startsAtMs, startsAtMs + durationMinutes * 60000));
          const fields = {
            title: value(d, "title"),
            startMinute: minutes(calendar(zone).time(startsAtMs)),
            durationMinutes,
            startsAtMs,
            endsAtMs: startsAtMs + durationMinutes * 60000,
            kind,
          };
          const written = await client.writeTimeBlock(
            uid,
            b
              ? { action: "edit", id: b._id, version: version!, ...fields }
              : {
                  action: "create",
                  localDate: target,
                  id,
                  ...fields,
                  ...(link && (kind === "task" ? { taskId: link } : { habitId: link })),
                }
          );
          placed.delete(key);
          return written;
        }}
      >
        {text.notice}
        {waiting && <output>This block is on {words(zone).day(waiting.date)} now.</output>}
        <Field label="Title" required name="title" {...text.title} />
        <Field name="time" type="time" label={`Start (${zone})`} required value={time} onChange={(e) => type({ time: e.target.value })} />
        <Field
          name="minutes"
          type="number"
          min={5}
          max={720}
          required
          label="Minutes"
          value={length}
          onChange={(e) => type({ minutes: e.target.value })}
        />
        <Select
          label="Kind"
          disabled={!!(b?.habitId || b?.taskId)}
          items={{
            focus: "Focus",
            task: "Task",
            habit: "Habit",
            break: "Break",
            other: "Other (set aside)",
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
                  : [...current, ...earlier, ...future].map((r) => [r._id, r.title])
              ),
            }}
          />
        )}
      </Form>
      {b && place && (
        <div className="line">
          {(["done", "skipped", "planned"] as const).map((status) => (
            <Button
              key={status}
              onClick={() =>
                run(
                  async () => {
                    // What was typed and not saved yet is not part of this, and stays.
                    typedSince.set(key, {
                      ...(time !== place.time && { time }),
                      ...(Number(length) !== (place.endsAtMs - place.startsAtMs) / 60000 && { minutes: length }),
                    });
                    let version = place.version;
                    if (status === "planned" && !mock) {
                      const at = await checkTime("block:" + b._id, place.startsAtMs, place.endsAtMs);
                      if (at !== place.startsAtMs)
                        ({ version } = await move(place, at, at + place.endsAtMs - place.startsAtMs));
                    }
                    const written = await client.writeTimeBlock(uid, { id: b._id, version, action: "status", status });
                    placed.delete(key);
                    return written;
                  },
                  close
                )
              }
            >
              {status === "done" ? "Finish" : status === "skipped" ? "Skip" : "Reopen"}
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
                      version: place.version,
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
