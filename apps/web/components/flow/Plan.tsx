import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type Proposal,
  type Details,
  type Level,
  type Row,
  uuid,
} from "@/lib/insforge/flow/contract";
import { words, zoneLabel } from "@/lib/time/words";
import { calendar, minutes } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { ProposalCard } from "./ProposalCard";
import { usePlannerText } from "./Pages";
import { Button, Context, Field, Form, levels, Select, Sheet, To, useFlow, value } from "./ui";

// Match the Workspace clock before a preference has been saved, keeping the JSON contract intact.
export function callToday<T = Record<string, unknown>>(op: string, input: Record<string, unknown>) {
  const send = (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-tempo-zone", Intl.DateTimeFormat().resolvedOptions().timeZone);
    return fetch(url, { ...init, headers });
  };
  return callFlow<T>("today", op, input, Object.assign(send, { preconnect: fetch.preconnect }));
}

type DayState = {
  blocks: { taskId: string | null; firstStep: string | null; status: string }[];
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
    proposal: { ...card, payload: preview.editorPayload, why },
    cal: calendar(planZone),
    dayNote: planZone === preference ? undefined :
      `Your plan uses ${planZone} time and your setting is ${preference}. To move this to another day, accept it first, then move the block on your plan.`,
    repair: card.status === "pending" && preview.repair,
  };
}

function DayCard({ card, planZone, onEdit }: {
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
    return () => {
      observer.disconnect();
      if (current) onEdit(card.id, false);
    };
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
        <ProposalCard area="today" proposal={proposal} />
      </Context.Provider>
      {repair && (
        <Button className="primary" onClick={() => run(() => callToday("accept_repaired_block", {
          id: card.id,
        }))}>Accept</Button>
      )}
    </div>
  );
}

export function useDay(date: string, hint?: { taskId: string; text: string }) {
  const { mock, rows, run, day: today, cal } = useFlow();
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
  const { cards, pending, canSuggest } = suggestionState(list, drafts, now);
  const [full, noSpace] = useState(false);
  const [error, failed] = useState(false);
  useEffect(() => {
    // A new Workspace snapshot follows every write, including proposal decisions.
    if (mock || !rows.tasks) return;
    let active = true;
    Promise.all([
      callToday<DayState>("open_day", { date }),
      callToday<Cards>("proposals.list", { from: { area: "coach", id: "today:" + date } }),
    ])
      .then(([day, list]) => {
        if (!active) return;
        set(day);
        failed(false);
        setNow(Date.now());
        setList(list.proposals.filter(p => p.status !== "pending" ||
          (date === today && calendar(zone).date(Number(p.payload.startsAtMs)) === today)));
      })
      .catch(() => {
        if (active) failed(true);
      });
    return () => {
      active = false;
    };
  }, [date, mock, rows.tasks, today, zone]);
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
  const small = state?.plan.date === date && state.plan.mode === "small";
  function onStep(key: string, done: boolean) {
    run(async () => {
      setSaving({ key, done });
      try {
        const { doneKeys } = await callToday<{ doneKeys: string[] }>("set_step", { date, key, done });
        set((prev) => prev?.plan.date === date ? { ...prev, plan: { ...prev.plan, doneKeys } } : prev);
      } finally {
        setSaving(undefined);
      }
    });
  }
  const mood = !mock && (
    <section className="day-mood">
      <h2>How are you feeling?</h2>
      <div className="day-scale">
        {[1, 2, 3, 4, 5].map((n) => (
          <Button
            key={n}
            disabled={n <= 2 && drafts.size > 0}
            aria-label={"Mood " + n}
            aria-pressed={state?.plan.mood === n}
            onClick={() => run(() => callToday("set_mood", { date, mood: n }))}
          >
            {n}
          </Button>
        ))}
      </div>
      <small>
        {drafts.size > 0
          ? "Save or cancel your edits before choosing 1 or 2."
          : error
          ? "Couldn’t load your mood. Try again."
          : small
            ? "Small day · Choose 3 or higher for the full plan."
            : "1 or 2 keeps it small. 3 to 5 shows the full plan."}
      </small>
    </section>
  );
  const proposals = !mock && !small && today === date && (
    <section className="day-ideas">
      <h2>Three main things</h2>
      {state && (
        <small>
          {state.load.minutes} min planned, including breaks · Aim for {state.load.limit} min or
          less
        </small>
      )}
      {canSuggest && (
        <Button
          className="primary"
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
      {state && cards.map((p) => (
        <DayCard key={p.id} card={p} planZone={state.plan.timezone} onEdit={onEdit} />
      ))}
    </section>
  );
  return {
    mood, proposals, undo, state,
    small: small && (
      <SmallSteps
        firstSteps={state.tasks.slice(0, 3).map(t =>
          hint?.taskId === t.id ? hint.text : state.blocks.find(b => b.taskId === t.id && b.status !== "skipped" && b.firstStep)?.firstStep)}
        titles={state.tasks.map((t) => t.title)}
        taskIds={state.tasks.map((t) => t.id)}
        doneKeys={state.plan.doneKeys}
        saving={saving}
        onStep={onStep}
      />
    ),
  };
}

type StepProps = {
  titles: string[];
  firstSteps?: (string | null | undefined)[];
  taskIds?: string[];
  doneKeys: string[];
  saving?: { key: string; done: boolean };
  onStep: (key: string, done: boolean) => void;
};

export function SmallSteps({ titles, firstSteps, taskIds, doneKeys, saving, onStep }: StepProps) {
  const defaults = ["Take a sip of water", "Rest your eyes for a moment", "Take one slow breath"];
  return (
    <section className="hero">
      <h2>Three small things</h2>
      <p>Pick any one. It’s fine to stop there.</p>
      <ol className="small-steps">
        {defaults.map((step, i) => {
          const key = taskIds?.[i] ?? step;
          const done = doneKeys.includes(key);
          return (
            <li key={key}>
              <label>
                <input
                  type="checkbox"
                  checked={saving?.key === key ? saving.done : done}
                  onChange={(e) => onStep(key, e.target.checked)}
                />
                <span>
                  {titles[i] ? <><bdi>{titles[i]}</bdi>: {firstSteps?.[i] || "two minutes to start"}</> : step}
                  {saving?.key === key ? " · Saving…" : done && " · Done for today"}
                </span>
              </label>
              {taskIds?.[i] && (
                <To screen="tasks" id={taskIds[i]} aria-label={"Open " + titles[i]}>
                  Open task
                </To>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Block = Row<"time_blocks">;
export function Plan({ day }: { day: string }) {
  const { rows, cal, create, update } = useFlow();
  const dates = words(cal.timeZone);
  const plan = rows.day_plans.find((p) => p.localDate === day);
  const intention = usePlannerText("plan:" + day, plan?.intention ?? "", "", {
    energy: plan?.energy ?? "medium",
    top: (plan?.topTaskIds ?? []).join(","),
  });
  const selected = intention.fields.top.split(",").filter(Boolean);
  if (intention.review) return intention.review;
  const available = rows.tasks.filter((r) => r.dueAt == null || cal.date(r.dueAt) >= day);
  const ids = selected.filter((id) => available.some((task) => task._id === id));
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
        {available
          .filter((r) => r.status === "todo" || r.status === "in_progress" || ids.includes(r._id))
          .map((r) => (
            <label key={r._id} dir="auto">
              <input
                type="checkbox"
                aria-labelledby={`plan-title-${r._id}`}
                aria-describedby={r.dueAt != null ? `plan-due-${r._id}` : undefined}
                checked={ids.includes(r._id)}
                disabled={!ids.includes(r._id) && ids.length >= 3}
                onChange={(e) =>
                  intention.change({
                    top: (e.target.checked
                      ? [...ids, r._id]
                      : ids.filter((id) => id !== r._id)
                    ).join(","),
                  })
                }
              />
              <span id={`plan-title-${r._id}`}>{r.title}</span>
              {r.dueAt != null && <small id={`plan-due-${r._id}`}> · {dates.due(r.dueAt)}</small>}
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
    time: b ? calendar(zone).time(b.startsAtMs) : "09:00",
    minutes: String(b ? (b.endsAtMs - b.startsAtMs) / 60000 : 25),
    kind: b?.kind ?? "focus",
    link: b?.taskId ?? b?.habitId ?? "",
  });
  const kind = text.fields.kind as Details["kind"];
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
        <Field name="time" type="time" label={`Start (${zone})`} required {...text.field("time")} />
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
