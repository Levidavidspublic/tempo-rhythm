"use client";

import { Play } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { usePlannerText } from "@/components/flow/Pages";
import { Area, Button, Field, useFlow } from "@/components/flow/ui";
import { Card } from "@/components/ui/card";
import { Progress as Bar } from "@/components/ui/progress";
import {
  type BoardLine,
  CHANGED,
  type Board as Goal,
  type GoalOp,
  type Item,
  type LogDay,
  MAX_COUNT,
  PAGE,
  type Part,
  type Progress,
  type UndoOffer,
} from "@/lib/parts/goalboard/types";
import {
  type Ask,
  ask,
  chooseToday,
  dayWords,
  type FailCode,
  failed,
  failWords,
  many,
  partOn,
  progressWords,
  rememberBoard,
  rememberBoards,
  todayGoal,
  useLinks,
  useTypedPercent,
} from "./client";
import "./goalboard.css";
import Make, { Pages, Tick, tooLong, useCurrentScreen, useDanger } from "./Make";

type Without = (without: ReadonlySet<string>) => ReactNode;
const nobody: ReadonlySet<string> = new Set();

/**
 * Stands around the Goals screen. `children` draws the ordinary goals and gets the ids of the goals
 * that have a dashboard: those are left out there, and so is their typed percent.
 */
export default function Goalboard({ children }: { children: Without }) {
  const { mock } = useFlow();
  if (!partOn() || mock) return children(nobody);
  return <Screens>{children}</Screens>;
}

function Screens({ children }: { children: Without }) {
  const { screen, id, uid } = useFlow();
  const links = useLinks(uid);
  const without = new Set(links.keys());
  if (screen === "progress") return <Overview>{() => children(without)}</Overview>;
  if (id) return <Opened key={uid + id} id={id} ordinary={() => children(without)} />;
  return <List key={uid}>{() => children(without)}</List>;
}

/** Goal progress has no list of dashboards of its own, so it asks which goals have one. */
function Overview({ children }: { children: () => ReactNode }) {
  useTypedPercent(useFlow().uid, false);
  return children();
}

/** The number, and a bar only when both sides of it are known. */
export function Numbers({ progress, label }: { progress: Progress; label: string }) {
  const { done, total } = progress;
  return (
    <div className="goal-numbers">
      <p>{progressWords(progress)}</p>
      {done !== null && total !== null && total > 0 && (
        <Bar aria-label={label} value={done} max={total} />
      )}
    </div>
  );
}

function Trouble({ code, again }: { code: FailCode; again: () => void }) {
  return (
    <div className="goal-row" role="alert">
      <p>{code === "offline" ? "Goals need a connection." : failWords(code)}</p>
      <Button onClick={again}>Try again</Button>
    </div>
  );
}

function List({ children }: { children: () => ReactNode }) {
  const { uid, go, reload } = useFlow();
  const [boards, setBoards] = useState<BoardLine[]>();
  const [trouble, setTrouble] = useState<FailCode>();
  const [making, make] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // Another person can sign in while an answer is on its way. It may not move that person's screen.
  const here = useCurrentScreen();
  const load = useCallback(() => {
    let live = true;
    setTrouble(undefined);
    ask(uid, "list", {}).then(
      (answer) => {
        if (!live || !here()) return;
        rememberBoards(uid, answer.boards);
        setBoards(answer.boards);
      },
      (error) => live && here() && setTrouble(failed(error).code)
    );
    return () => {
      live = false;
    };
  }, [here, uid]);
  useEffect(() => load(), [load]);
  if (making)
    return (
      <Make
        close={() => {
          make(false);
          requestAnimationFrame(() => here() && opener.current?.focus());
        }}
        made={(board) => {
          if (!here()) return;
          rememberBoard(uid, board);
          reload?.();
          go("goal", board.id);
        }}
      />
    );
  return (
    <>
      <section className="goalboard" aria-label="Dashboards">
        <h2>Dashboards</h2>
        {trouble ? (
          <Trouble code={trouble} again={load} />
        ) : !boards ? (
          <output>Loading…</output>
        ) : boards.length ? (
          <ul className="goal-list">
            {boards.map((board) => (
              <li key={board.id}>
                <Button className="text goal-open" onClick={() => go("goal", board.id)}>
                  <span>
                    <strong dir="auto">{board.title}</strong>
                    <small>
                      {progressWords(board.progress)}
                      {board.private && ". Private"}
                    </small>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p>See how far you are with a course, a launch or a life area.</p>
        )}
        <Button ref={opener} onClick={() => make(true)}>
          New dashboard
        </Button>
      </section>
      {children()}
    </>
  );
}

type Open = {
  part: string;
  at: (string | undefined)[];
  items?: Item[];
  more?: string | null;
  trouble?: FailCode;
};

function Opened({ id, ordinary }: { id: string; ordinary: () => ReactNode }) {
  const { uid, rows, go, reload } = useFlow();
  const [board, setBoard] = useState<Goal>();
  const [plain, setPlain] = useState(false);
  const [trouble, setTrouble] = useState<FailCode>();
  const [gone, setGone] = useState<UndoOffer | null>();
  const [open, setOpen] = useState<Open>();
  const [message, say] = useState("");
  const [problem, tell] = useState("");
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(nobody);
  const [form, setForm] = useState<"edit" | "add">();
  const [onToday, setOnToday] = useState(() => todayGoal(uid));
  const current = useCurrentScreen();
  // The newest state for work that waits in line. One thing is sent at a time, so a revision is never old by our own hand.
  const now = useRef<{ board?: Goal; open?: Open }>({});
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const heading = useRef<HTMLHeadingElement>(null);

  const showBoard = useCallback(
    (next: Goal) => {
      if (!current()) return;
      now.current.board = next;
      rememberBoard(uid, next);
      setBoard(next);
    },
    [current, uid]
  );
  const showOpen = useCallback((next?: Open) => {
    if (!current()) return;
    now.current.open = next;
    setOpen(next);
  }, [current]);
  const showItem = useCallback(
    (item: Item) => {
      const { open } = now.current;
      if (open?.items?.some((one) => one.id === item.id))
        showOpen({ ...open, items: open.items.map((one) => (one.id === item.id ? item : one)) });
    },
    [showOpen]
  );
  const inLine = useCallback(<T,>(work: () => Promise<T>) => {
    const next = line.current.then(work);
    line.current = next.catch(() => {});
    return next;
  }, []);

  /** Read the page of the open part again, or another page of it. */
  const read = useCallback(
    async (want: Open) => {
      const { board } = now.current;
      if (!board || !current()) return;
      try {
        const answer = await ask(uid, "items", {
          board: board.id,
          part: want.part,
          after: want.at.at(-1),
        });
        if (current() && now.current.open?.part === want.part)
          showOpen({
            ...want,
            items: answer.items.slice(0, PAGE),
            more: answer.more,
            trouble: undefined,
          });
      } catch (error) {
        if (current() && now.current.open?.part === want.part)
          showOpen({ ...now.current.open, trouble: failed(error).code });
      }
    },
    [current, showOpen, uid]
  );

  const load = useCallback(
    () =>
      inLine(async () => {
        if (!current()) return;
        try {
          let answer: { board: Goal };
          try {
            answer = await ask(uid, "open", { board: id });
          } catch (error) {
            if (failed(error).code !== "missing" || !current()) throw error;
            // The address can hold the goal's own id: from search, an old link or another screen.
            const { boards }: { boards: BoardLine[] } = await ask(uid, "list", {});
            if (!current()) return;
            rememberBoards(uid, boards);
            const own = boards.find((one) => one.goal === id);
            if (!own) return setPlain(true);
            answer = await ask(uid, "open", { board: own.id });
          }
          if (!current()) return;
          showBoard(answer.board);
          setTrouble(undefined);
          if (now.current.open) await read(now.current.open);
        } catch (error) {
          if (current()) setTrouble(failed(error).code);
        }
      }),
    [current, id, inLine, read, showBoard, uid]
  );
  useEffect(() => {
    void load();
    const again = () => {
      if (document.visibilityState === "visible" && now.current.board) void load();
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [load]);

  /** False: it was not saved, and the screen says why. */
  async function act<Op extends GoalOp>(
    op: Op,
    input: (board: Goal) => Ask<Op>,
    { item, done, active }: { item?: string; done?: string; active?: () => boolean } = {}
  ) {
    if (item && waiting.has(item)) return false;
    if (item) setWaiting((old) => new Set(old).add(item));
    say("");
    tell("");
    try {
      return await inLine(async () => {
        const before = now.current.board;
        // It may have waited in line while another person signed in.
        if (!before || !current() || (active && !active())) return false;
        const answer = await ask(uid, op, input(before));
        if (!current()) return false;
        if ("help" in answer) return answer;
        if ("board" in answer) showBoard(answer.board);
        if ("item" in answer) showItem(answer.item);
        if ("gone" in answer) setGone(answer.undo);
        if (done) say(done);
        return answer;
      });
    } catch (error) {
      if (!current()) return false;
      const { code, board, item: newest } = failed(error);
      if (board) showBoard(board);
      if (newest) showItem(newest);
      tell(code === "stale" ? `${CHANGED}.` : failWords(code));
      if ((code === "stale" && !board) || code === "missing") void load();
      return false;
    } finally {
      if (item && current())
        setWaiting((old) => {
          const next = new Set(old);
          next.delete(item);
          return next;
        });
    }
  }
  /** The item as it is when its turn comes, so two quick changes of one item don't collide. */
  const rev = (item: Item) =>
    now.current.open?.items?.find((one) => one.id === item.id)?.rev ??
    (now.current.board?.next?.id === item.id ? now.current.board.next.rev : item.rev);

  async function undo(offer: UndoOffer, board: string) {
    const answer = await act("undo", () => ({ board, undo: offer.id }), { done: "Taken back." });
    if (!current() || !answer || !("gone" in answer || "board" in answer)) return;
    if (offer.what === "make" || offer.what === "remove" || offer.what === "edit") reload?.();
    if ("board" in answer) {
      setGone(undefined);
      const { open } = now.current;
      if (open && answer.board.parts.some((part) => part.id === open.part))
        await inLine(() => read(open));
      else showOpen(undefined);
      if (current()) heading.current?.focus();
    } else go("goals");
  }

  if (plain) return ordinary();
  if (gone !== undefined && board)
    return (
      <section className="goalboard" aria-label="Goal">
        <output>This goal is gone from your goals.</output>
        {problem && <p role="alert">{problem}</p>}
        <div className="goal-row">
          {gone && (
            <Button className="primary" onClick={() => undo(gone, board.id)}>
              Undo
            </Button>
          )}
          <Button onClick={() => go("goals")}>Back to goals</Button>
        </div>
      </section>
    );
  if (!board)
    return trouble ? (
      <>
        <section className="goalboard" aria-label="Goal">
          <Trouble code={trouble} again={load} />
        </section>
        {rows.goals.some((goal) => goal._id === id) && ordinary()}
      </>
    ) : (
      <output>Loading…</output>
    );
  if (form === "add")
    return (
      <Make
        board={board}
        close={() => setForm(undefined)}
        made={(next) => {
          if (!current()) return;
          showBoard(next);
          setForm(undefined);
          say("Added.");
        }}
      />
    );

  const { next } = board;
  const today = onToday === board.id;
  return (
    <div className="goalboard goal-board">
      <div className="goal-main">
        <section aria-labelledby="goal-title" className="goal-head">
          <h2 id="goal-title" dir="auto" ref={heading} tabIndex={-1}>
            {board.title}
          </h2>
          {board.doneMeans && (
            <p className="goal-means">
              Done means: <bdi>{board.doneMeans}</bdi>
            </p>
          )}
          <Numbers progress={board.progress} label={board.title} />
          {board.progress.done === null && (
            <Button onClick={() => act("begin", (b) => ({ board: b.id, rev: b.rev }))}>
              Nothing done yet
            </Button>
          )}
          {board.date && <p>Date: {dayWords(board.date)}</p>}
          {board.private && (
            <p className="quiet">
              Private. It stays out of Today, search, the coach and the export.
            </p>
          )}
        </section>
        <div aria-live="polite" className="goal-said">
          {message}
        </div>
        {problem && <p role="alert">{problem}</p>}
        {trouble && <Trouble code={trouble} again={load} />}
        {board.undo && (
          <Button
            aria-label={`Undo: ${undoWords[board.undo.what]}`}
            onClick={() => board.undo && undo(board.undo, board.id)}
          >
            Undo
          </Button>
        )}
        {next && !next.medicine && (
          <NextStep
            item={next}
            hidden={board.private}
            part={board.parts.find((p) => p.id === next.part)}
          />
        )}
        <Days days={board.days} />
        {form === "edit" ? (
          <Edit
            board={board}
            close={() => setForm(undefined)}
            save={async (patch, dismissed) => {
              const moved = patch.date !== undefined && patch.date !== board.date;
              const answer = await act(
                "edit",
                (b) => ({ board: b.id, rev: b.rev, ...patch, ...(dismissed && { dismissed }) }),
                { done: moved && patch.date ? `New date: ${dayWords(patch.date)}` : "Saved." }
              );
              if (current() && answer && "board" in answer) reload?.();
              return answer;
            }}
          />
        ) : (
          <div className="goal-row">
            <Button onClick={() => setForm("edit")}>Edit</Button>
            <Button onClick={() => setForm("add")}>Add a list</Button>
            {!board.private && (
              <Button
                aria-pressed={today}
                onClick={() => {
                  const kept = chooseToday(uid, today ? null : board.id);
                  if (kept) setOnToday(today ? null : board.id);
                  say(
                    !kept
                      ? "This browser can’t remember that."
                      : today
                        ? "It is off Today now."
                        : "It is on Today now, on this device."
                  );
                }}
              >
                Show on Today
              </Button>
            )}
            <Button
              className="remove"
              onClick={async () => {
                const answer = await act("remove", (b) => ({ board: b.id, rev: b.rev }));
                if (current() && answer) reload?.();
              }}
            >
              Remove goal
            </Button>
          </div>
        )}
        <div dir="ltr">
          <HelpDoor />
        </div>
      </div>
      <section className="goal-parts" aria-labelledby="goal-parts">
        <h2 id="goal-parts">Parts</h2>
        <ul className="goal-list">
          {board.parts.map((part) => {
            const here = open?.part === part.id ? open : undefined;
            const from = here ? (here.at.length - 1) * PAGE : 0;
            const turn = (at: Open["at"]) => {
              const want = { part: part.id, at };
              void inLine(() => read(want)).then(() => {
                if (current()) document.getElementById(`part-${part.id}`)?.focus();
              });
            };
            return (
              <li key={part.id}>
                <Button
                  id={`part-${part.id}`}
                  className="text goal-open"
                  aria-expanded={!!here}
                  onClick={(event) => {
                    if (here) return showOpen(undefined);
                    const button = event.currentTarget;
                    const want: Open = { part: part.id, at: [undefined] };
                    showOpen(want);
                    void inLine(() => read(want));
                    // Another part closed above this one. Keep the pressed line in sight.
                    requestAnimationFrame(() =>
                      current() && button.scrollIntoView({ block: "nearest", behavior: "instant" })
                    );
                  }}
                >
                  <span>
                    <strong dir="auto">{part.title}</strong>
                    <small>{progressWords(part.progress)}</small>
                  </span>
                </Button>
                {here && (
                  <div className="goal-inside">
                    {here.trouble && (
                      <Trouble code={here.trouble} again={() => void inLine(() => read(here))} />
                    )}
                    {!here.items && !here.trouble && <output>Loading…</output>}
                    {here.items && (
                      <ul className="goal-list" aria-label={part.title}>
                        {here.items.map((item) => (
                          <Row
                            key={item.id}
                            item={item}
                            busy={waiting.has(item.id)}
                            tick={async (on, step) => {
                              const answer = await act(
                                on ? "tick" : "untick",
                                (b) => ({
                                  board: b.id,
                                  item: item.id,
                                  rev: rev(item),
                                  ...(step !== undefined && { step }),
                                }),
                                { item: item.id }
                              );
                              // The task moved along with it.
                              if (current() && answer && item.kind === "task") reload?.();
                              return answer;
                            }}
                            rename={(title, dismissed, active) =>
                              act(
                                "item",
                                (b) => ({
                                  board: b.id,
                                  item: item.id,
                                  rev: rev(item),
                                  title,
                                  ...(dismissed && { dismissed }),
                                }),
                                { item: item.id, active }
                              )
                            }
                            count={(have, total, active) =>
                              act(
                                "count",
                                (b) => ({
                                  board: b.id,
                                  item: item.id,
                                  rev: rev(item),
                                  have,
                                  total,
                                }),
                                { item: item.id, active }
                              )
                            }
                          />
                        ))}
                      </ul>
                    )}
                    {here.items && (
                      <Pages
                        from={from}
                        shown={here.items.length}
                        all={part.items}
                        back={here.at.length > 1 ? () => turn(here.at.slice(0, -1)) : undefined}
                        next={
                          here.more ? () => turn([...here.at, here.more ?? undefined]) : undefined
                        }
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="quiet">
          Every finished thing counts the same, so a bigger part moves the number more.
        </p>
      </section>
    </div>
  );
}

const undoWords: Record<UndoOffer["what"], string> = {
  make: "making this goal",
  add: "adding a list",
  begin: "“Nothing done yet”",
  tick: "a tick",
  untick: "a tick taken away",
  count: "a new count",
  item: "a changed item",
  edit: "a changed goal",
  remove: "removing this goal",
};

/** The same timer as Start on Today. Of a private goal it only ever says "Private step". */
export function StartStep({ item, hidden }: { item: Item; hidden: boolean }) {
  const { focus, setFocus, go } = useFlow();
  return (
    <Button
      className="primary"
      onClick={() => {
        if (!focus)
          setFocus({
            taskId: !hidden && item.kind === "task" ? item.task : null,
            label: hidden ? "Private step" : item.title.slice(0, 120),
            startedAt: Date.now(),
            pausedAt: null,
            pausedMs: 0,
          });
        go("tracking");
      }}
    >
      {!focus && <Play aria-hidden="true" size={18} fill="currentColor" />}
      {focus ? "Open current timer" : "Start"}
    </Button>
  );
}

function NextStep({ item, hidden, part }: { item: Item; hidden: boolean; part?: Part }) {
  const step = item.kind === "steps" ? item.steps.find((one) => !one.done) : undefined;
  return (
    <Card className="goal-next gap-3 px-4 py-3.5">
      <h3>Next step</h3>
      <p>
        <strong dir="auto">{item.title}</strong>
        {step && <span dir="auto">{step.title}</span>}
        {part && <small dir="auto">{part.title}</small>}
      </p>
      <div className="goal-row">
        <StartStep item={item} hidden={hidden} />
      </div>
      {hidden && <small>The timer only says “Private step”.</small>}
    </Card>
  );
}

function Days({ days }: { days: LogDay[] }) {
  const today = days.at(-1)?.finished ?? 0;
  const words = (n: number) => (n ? `${n} finished` : "Quiet day");
  return (
    <section className="goal-days" aria-labelledby="goal-days">
      <h3 id="goal-days">The last 14 days</h3>
      <ol>
        {days.map(({ day, finished }) => (
          <li key={day} data-filled={finished > 0} title={`${dayWords(day)}: ${words(finished)}`}>
            <span className="sr-only">
              {dayWords(day)}: {words(finished)}
            </span>
          </li>
        ))}
      </ol>
      <p>{today ? `${today} finished today` : "Quiet day"}</p>
    </section>
  );
}

type Saved = Promise<false | { help: true; sure: boolean } | object>;
const asked = (answer: Awaited<Saved>): answer is { help: true; sure: boolean } =>
  !!answer && "help" in answer;

function Edit({
  board,
  close,
  save,
}: {
  board: Goal;
  close: () => void;
  save: (
    patch: { title?: string; doneMeans?: string; date?: string | null },
    dismissed: boolean
  ) => Saved;
}) {
  const draft = usePlannerText(`goalboard:edit:${board.id}`, board.title, board.doneMeans, {
    date: board.date ?? "",
  });
  const danger = useDanger();
  const current = useCurrentScreen();
  const [problem, tell] = useState("");
  const [busy, wait] = useState(false);
  // Help stays above the two texts when an answer brings another version.
  if (draft.review)
    return (
      <>
        {danger.panel}
        {draft.review}
      </>
    );
  return (
    <form
      noValidate
      aria-label="Edit goal"
      onSubmit={async (event) => {
        event.preventDefault();
        const title = draft.title.value.trim();
        const doneMeans = draft.description.value.trim();
        const date = draft.fields.date || null;
        if (danger.stops({ title, means: doneMeans }) || busy) return;
        const wrong = title ? tooLong(title, doneMeans) : "Give it a name first.";
        if (wrong) return tell(wrong);
        const patch = {
          ...(title !== board.title && { title }),
          ...(doneMeans !== board.doneMeans && { doneMeans }),
          ...(date !== board.date && { date }),
        };
        if (Object.keys(patch).length) {
          wait(true);
          const answer = await save(patch, danger.dismissed);
          if (!current()) return;
          wait(false);
          if (!answer || danger.showing()) return;
          if (asked(answer)) return danger.answer(answer.sure);
        }
        draft.clear();
        close();
      }}
    >
      {danger.panel}
      <h3>Edit goal</h3>
      {draft.notice}
      <Field
        label="Name"
        value={draft.title.value}
        onChange={(event) => {
          danger.typed("title");
          tell("");
          draft.title.onChange(event);
        }}
      />
      <Area
        label="Done means"
        rows={3}
        value={draft.description.value}
        onChange={(event) => {
          danger.typed("means");
          tell("");
          draft.description.onChange(event);
        }}
      />
      <Field
        label="Date, if there is one"
        type="date"
        value={draft.fields.date}
        onChange={(event) => draft.change({ date: event.target.value })}
      />
      {problem && <p role="alert">{problem}</p>}
      <div className="goal-row">
        <Button type="submit" className="primary">
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button onClick={close}>Close</Button>
      </div>
    </form>
  );
}

type RowProps = {
  item: Item;
  busy: boolean;
  tick: (on: boolean, step?: number) => Saved;
  rename: (title: string, dismissed: boolean, active: () => boolean) => Saved;
  count: (have: number | null, total: number | null, active?: () => boolean) => Saved;
};
function Row({ item, busy, tick, rename, count }: RowProps) {
  const { go } = useFlow();
  const [changing, change] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const counted =
    item.kind === "count"
      ? item.have === null
        ? item.total === null
          ? "Not known yet"
          : `${many(item.total, "thing")}, where you are: not known yet`
        : item.total === null
          ? `${item.have} finished, total not known yet`
          : `${item.have} of ${item.total}`
      : "";
  return (
    <li>
      <div className="goal-part-line">
        {item.kind === "tick" || item.kind === "task" ? (
          <Tick
            checked={item.finished}
            busy={busy}
            onChange={(on) => void tick(on)}
            about={item.kind === "task" ? "Also a task in Tasks" : undefined}
          >
            {item.title}
          </Tick>
        ) : (
          <span className="goal-item" aria-busy={busy || undefined}>
            <span dir="auto">{item.title}</span>
            {item.kind === "count" && <small>{counted}</small>}
          </span>
        )}
        {item.kind === "task" && (
          <Button aria-label={`Open task: ${item.title}`} onClick={() => go("tasks", item.task)}>
            Open task
          </Button>
        )}
        {item.kind === "count" && (item.total === null || (item.have ?? 0) < item.total) && (
          <Button
            aria-label={`One more: ${item.title}`}
            onClick={() => void count((item.have ?? 0) + 1, item.total)}
          >
            One more
          </Button>
        )}
        <Button
          ref={opener}
          className="quiet-button"
          aria-expanded={changing}
          aria-label={`Change: ${item.title}`}
          onClick={() => change(!changing)}
        >
          Change
        </Button>
      </div>
      {item.kind === "steps" && !item.medicine && (
        <ul className="goal-list goal-steps">
          {item.steps.map((step, i) => (
            <li key={i}>
              <Tick checked={step.done} busy={busy} onChange={(on) => void tick(on, i)}>
                {step.title}
              </Tick>
            </li>
          ))}
        </ul>
      )}
      {changing && (
        <Change
          item={item}
          rename={rename}
          count={count}
          close={() => {
            change(false);
            opener.current?.focus();
          }}
        />
      )}
    </li>
  );
}

/** "" is not known, and stays not known. */
const amount = (text: string) => (text.trim() === "" ? null : Number(text));
/** The smallest total is 1: a count of nothing is no thing to finish. */
const valid = (n: number | null, least: number) =>
  n === null || (Number.isInteger(n) && n >= least && n <= MAX_COUNT);

function Change({
  item,
  rename,
  count,
  close,
}: Pick<RowProps, "item" | "rename" | "count"> & { close: () => void }) {
  const counts = item.kind === "count" ? item : undefined;
  const draft = usePlannerText(`goalboard:item:${item.id}`, item.title, "", {
    have: counts?.have?.toString() ?? "",
    total: counts?.total?.toString() ?? "",
  });
  const danger = useDanger();
  const current = useCurrentScreen();
  const [problem, tell] = useState("");
  const [busy, wait] = useState(false);
  // Help stays above the two texts when an answer brings another version.
  if (draft.review)
    return (
      <>
        {danger.panel}
        {draft.review}
      </>
    );
  return (
    <form
      noValidate
      aria-label={`Change: ${item.title}`}
      onSubmit={async (event) => {
        event.preventDefault();
        const title = draft.title.value.trim();
        if (danger.stops({ title }) || busy) return;
        const have = amount(draft.fields.have);
        const total = amount(draft.fields.total);
        const wrong = title ? tooLong(title) : "Give it a name first.";
        if (wrong) return tell(wrong);
        if (!valid(have, 0) || !valid(total, 1))
          return tell(`Use whole numbers up to ${MAX_COUNT}, or leave it empty.`);
        if (have !== null && total !== null && have > total)
          return tell("Finished can’t be more than the total.");
        wait(true);
        const answers = [
          title !== item.title && (() => rename(title, danger.dismissed, current)),
          counts && (have !== counts.have || total !== counts.total) && (() => count(have, total, current)),
        ];
        for (const send of answers) {
          if (!send) continue;
          // Closed after the first of two: the second is not sent, and stays in the draft.
          if (!current()) return;
          const answer = await send();
          if (!current()) return;
          if (!answer || asked(answer) || danger.showing()) {
            wait(false);
            if (asked(answer) && !danger.showing()) danger.answer(answer.sure);
            return;
          }
        }
        wait(false);
        draft.clear();
        close();
      }}
    >
      {danger.panel}
      {draft.notice}
      <Field
        label="Name"
        value={draft.title.value}
        onChange={(event) => {
          danger.typed("title");
          tell("");
          draft.title.onChange(event);
        }}
      />
      {counts && (
        <div className="goal-row">
          <Field
            label="Finished"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_COUNT}
            {...draft.field("have")}
          />
          <Field
            label="Total, if you know it"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_COUNT}
            {...draft.field("total")}
          />
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="goal-row">
        <Button type="submit" className="primary">
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button onClick={close}>Close</Button>
      </div>
    </form>
  );
}
