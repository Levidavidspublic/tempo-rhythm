"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import {
  Fragment,
  memo,
  type PointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import { HelpFirst } from "@/components/flow/JobTeam";
import {
  type Description,
  draw,
  example,
  lesson,
  type Point,
  render,
  type Tutor,
} from "@/lib/parts/board/model";
import { blank, notebook, type Page } from "@/lib/parts/board/pages";
import { download } from "@/lib/parts/board/export";
import styles from "./board.module.css";

export { draw };
export type BoardHandle = { draw: (description: Description) => void };
type Props = { owner: string; tutor?: Tutor; ref?: Ref<BoardHandle>; practice?: boolean };
const tools = ["Draw", "Write", "Move", "Explain this spot", "Scroll"] as const;
type Tool = (typeof tools)[number];
type Spot = { x: number; y: number; r: number };
const clamp = (v: number) => Math.max(0, Math.min(2000, Math.round(v)));
const Mark = memo(function Mark({
  item,
  index,
  active,
  animate,
}: {
  item: Description;
  index: number;
  active: boolean;
  animate: boolean;
}) {
  const { name, strokes } = render(item);
  return (
    <g
      data-mark={index}
      transform={`translate(${item.x} ${item.y})`}
      className={animate ? styles.play : undefined}
    >
      <svg role="img" aria-label={name} overflow="visible" width="1" height="1">
        {active && <circle data-guide="" r="6" fill="currentColor" />}
        {strokes.map((s, i) => {
          const style = { animationDelay: (i * 780) / strokes.length + "ms" };
          return "path" in s ? (
            <path key={i} style={style} pathLength="1" d={s.path} />
          ) : (
            <text
              key={i}
              style={style}
              x={s.x}
              y={s.y}
              stroke="none"
              fill="currentColor"
              unicodeBidi="plaintext"
            >
              {s.text}
            </text>
          );
        })}
      </svg>
    </g>
  );
});

export function Board(props: Props) {
  return <Sheet key={props.owner} {...props} />;
}
function Sheet({ owner, tutor = example, practice, ref }: Props) {
  const book = useRef<ReturnType<typeof notebook> | null>(null);
  const [page, setPage] = useState<Page>(blank);
  const live = useRef(page);
  const [current, setCurrent] = useState("1");
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, tell] = useState("");
  const [tool, choose] = useState<Tool>("Draw");
  const [selected, select] = useState(-1);
  const [spot, circle] = useState<Spot>();
  const [place, position] = useState<Point>([24, 24]);
  const [cursor, locate] = useState<Point>([120, 140]);
  const [playing, play] = useState(false);
  const [voice, speak] = useState(false);
  type BoardWarning = Warning & { reply?: Warning; replyOnly?: boolean };
  const [warning, setWarning] = useState<BoardWarning | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  function warn(next: BoardWarning) {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setWarning(next);
  }
  useLayoutEffect(() => {
    if (!warning) {
      returnTo.current?.focus();
      returnTo.current = null;
    }
  }, [warning]);
  const replyGate = useHelpGate();
  const gate = useHelpGate();
  type Change = { page: Page; placed?: string; restored?: boolean };
  const past = useRef<Change[]>([]);
  const future = useRef<Change[]>([]);
  const markPicker = useRef<HTMLSelectElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const ink = useRef<SVGPathElement>(null);
  const drag = useRef<{ id: number; points: Point[]; index: number; spot?: Spot } | null>(null);
  const timer = useRef<number>(0);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const [animated, setAnimated] = useState<Description>();
  // Keep the original text size when a wide table or a moved mark needs more paper.
  useLayoutEffect(() => {
    const surface = svg.current;
    if (!surface) return;
    if (!page.items.length) {
      surface.style.minWidth = "";
      surface.style.height = "";
      return;
    }
    const rect = surface.querySelector<SVGGElement>("[data-content]")?.getBBox();
    if (!rect) return;
    surface.style.minWidth = Math.ceil(rect.x + rect.width + 14) + "px";
    surface.style.height = Math.max(440, Math.ceil(rect.y + rect.height + 14)) + "px";
  }, [page.items]);
  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    if (utterance.current) {
      utterance.current.onend = null;
      utterance.current.onerror = null;
      utterance.current.onstart = null;
      window.speechSynthesis.cancel();
      utterance.current = null;
    }
    setAnimated(undefined);
    play(false);
  }, []);
  useEffect(() => {
    try {
      const b = notebook(practice ? sessionStorage : localStorage, owner);
      const data = b.read();
      book.current = b;
      setCurrent(b.current());
      live.current = data;
      setPage(data);
      choose(data.note ? "Write" : data.question ? "Explain this spot" : "Draw");
      setSaved(true);
      setReady(true);
    } catch {
      tell("Could not open this page. Allow storage and try again.");
    }
    return stop;
  }, [owner, practice, stop]);
  useEffect(() => {
    if (!ready || saved) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [ready, saved]);
  function save(data: Page, copy = false) {
    try {
      const id = book.current?.save(data, copy);
      if (!id) return false;
      setCurrent(id);
      setSaved(true);
      return true;
    } catch {
      setSaved(false);
      return false;
    }
  }
  function update(data: Page, history = true, placed?: string) {
    gate.reset();
    replyGate.reset();
    if (history) {
      past.current = [...past.current.slice(-99), { page: live.current, placed }];
      future.current = [];
    }
    live.current = data;
    setPage(data);
    save(data);
    tell("");
  }
  function step(back: boolean) {
    stop();
    const [from, to] = back ? [past, future] : [future, past];
    const change = from.current.pop();
    if (!change) return;
    const { page: data, placed } = change;
    const now = live.current;
    to.current.push({ page: now, placed, restored: back && !!placed && !now.note });
    let note = now.note;
    if (placed && back && !note) note = placed;
    if (!back && change.restored && note === placed) note = "";
    update({ ...data, note, question: now.question }, false);
    select(-1);
    circle(undefined);
  }
  function add(item: Description, tutorMark = false) {
    const data = live.current;
    update({ ...data, items: [...data.items, item] });
    if (tutorMark) {
      setAnimated(item);
      tell(item.say || render(item).name);
    }
  }
  function safe(item: Description) {
    const w = gate.read(render(item).name, [], item.say);
    if (w) {
      stop();
      warn(w);
      return false;
    }
    return true;
  }
  useImperativeHandle(ref, () => ({
    draw(description) {
      if (!ready || warning) throw new Error("Board unavailable");
      const concern = gate.read(live.current.note, [], live.current.question);
      if (concern) {
        stop();
        warn(concern);
        return;
      }
      const item = draw(description);
      stop();
      if (safe(item)) add(item, true);
    },
  }));
  function start(i = 0) {
    const item = lesson[i];
    if (!item) {
      stop();
      return;
    }
    if (!safe(item)) return;
    play(true);
    const next = () => start(i + 1);
    const local =
      voice &&
      window.speechSynthesis?.getVoices().find((v) => v.localService && v.lang.startsWith("en"));
    if (local) {
      const u = new SpeechSynthesisUtterance(item.say);
      utterance.current = u;
      u.voice = local;
      let shown = false;
      u.onstart = () => {
        shown = true;
        add(item, true);
      };
      u.onend = u.onerror = () => {
        if (!shown) add(item, true);
        timer.current = window.setTimeout(next, shown ? 300 : 1800);
      };
      window.speechSynthesis.speak(u);
    } else {
      add(item, true);
      timer.current = window.setTimeout(next, 2100);
    }
  }
  function move(index: number, dx: number, dy: number) {
    const mark = page.items[index];
    if (!mark) return;
    const x = clamp(mark.x + dx), y = clamp(mark.y + dy);
    if (x === mark.x && y === mark.y) return;
    const items = page.items.slice();
    items[index] = { ...mark, x, y };
    update({ ...page, items });
  }
  function at(e: PointerEvent<SVGSVGElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return [clamp(e.clientX - rect.left), clamp(e.clientY - rect.top)];
  }
  function begin(e: PointerEvent<SVGSVGElement>) {
    if (tool === "Scroll" || warning || urgent || !e.isPrimary || e.button !== 0 || drag.current) return;
    stop();
    const p = at(e);
    const mark = (e.target as Element).closest("g[data-mark]");
    const index = mark ? Number(mark.getAttribute("data-mark")) : selected;
    if (tool === "Move") select(index);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, points: [p], index, spot };
  }
  function trace(e: PointerEvent<SVGSVGElement>) {
    const track = drag.current;
    if (!track || track.id !== e.pointerId) return;
    const [x, y] = at(e),
      [[a, b]] = track.points;
    if (tool === "Draw") {
      if (track.points.length < 8192) {
        track.points.push([x, y]);
        ink.current?.setAttribute("d", "M" + track.points.join(" L"));
      }
    } else if (tool === "Explain this spot")
      circle({ x: a, y: b, r: Math.max(18, Math.hypot(x - a, y - b)) });
    else if (tool === "Move" && track.index >= 0) {
      const item = page.items[track.index];
      svg.current
        ?.querySelector(`[data-mark="${track.index}"]`)
        ?.setAttribute("transform", `translate(${clamp(item.x + x - a)} ${clamp(item.y + y - b)})`);
    }
  }
  function cancel(e: PointerEvent<SVGSVGElement>) {
    const track = drag.current;
    if (!track || track.id !== e.pointerId) return;
    drag.current = null;
    ink.current?.removeAttribute("d");
    circle(track.spot);
    const mark = page.items[track.index];
    if (mark) svg.current?.querySelector(`[data-mark="${track.index}"]`)
      ?.setAttribute("transform", `translate(${mark.x} ${mark.y})`);
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    const track = drag.current;
    if (!track || track.id !== e.pointerId) return;
    cancel(e);
    const [x, y] = at(e),
      [[a, b]] = track.points;
    if (tool === "Write") position([x, y]);
    if (tool === "Move" && track.index >= 0) move(track.index, x - a, y - b);
    if (tool === "Explain this spot") {
      gate.reset();
      replyGate.reset();
      circle({ x: a, y: b, r: Math.max(36, Math.hypot(x - a, y - b)) });
    }
    if (tool === "Draw") {
      const points = track.points;
      if (points.length < 8192) points.push([x, y]);
      const left = Math.min(...points.map((p) => p[0]));
      const top = Math.min(...points.map((p) => p[1]));
      add({ kind: "line", x: left, y: top, points: points.map(([x, y]) => [x - left, y - top]) });
    }
  }
  function switchTool(t: Tool) {
    stop();
    gate.reset();
    replyGate.reset();
    choose(t);
    select(-1);
    circle(undefined);
    tell("");
  }
  function open(id?: string) {
    stop();
    const b = book.current;
    if (!saved || !b) return false;
    try {
      if (!id) {
        if (!save(live.current) || !save(blank(), true)) return false;
      }
      const data = b.read(id);
      setCurrent(b.current());
      live.current = data;
      setPage(data);
      past.current = [];
      future.current = [];
      switchTool(data.note ? "Write" : data.question ? "Explain this spot" : "Draw");
      return true;
    } catch {
      tell("Could not open that page.");
      return false;
    }
  }
  const explaining = tool === "Explain this spot";
  const writing = tool === "Write";
  const draft = writing ? page.note : page.question;
  // An urgent question needs help even before the person has circled a spot.
  const typing = (writing || explaining) && draft ? gate.read(draft) : null;
  const urgent = typing && !typing.hint;
  // Ask checks the question and circled marks together in its submit handler.
  // Running HelpFirst on the question alone would require a second Close.
  const DraftGate = writing ? HelpFirst : Fragment;
  const editor = useRef<HTMLFormElement>(null);
  const revealHelp = useCallback(() => {
    editor.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  const helpTool = urgent && !warning ? tool : null;
  useLayoutEffect(() => {
    if (helpTool) revealHelp();
  }, [helpTool, revealHelp]);
  const item = page.items[selected];
  const b = book.current;
  const [cx, cy] = cursor;
  return (
    <section aria-label="Drawing board" className={styles.board}>
      <header>
        <h2>The board</h2>
        <span>
          {saved
            ? practice
              ? "Saved for this tab"
              : "Saved on this device"
            : ready
              ? "Not saved. Keep this tab open."
              : message}
        </span>
      </header>
      {!saved && ready && (
        <button type="button" onClick={() => save(page)}>
          Try saving again
        </button>
      )}
      {warning && (
        <Help
          hint={warning.hint}
          close={() => {
            if (!warning.replyOnly) gate.close(warning);
            if (warning.reply) replyGate.close(warning.reply);
            setWarning(null);
          }}
        />
      )}
      {ready && (
        <fieldset
          disabled={!!warning}
          onSubmitCapture={(event) => {
            if (urgent) {
              event.preventDefault();
              event.stopPropagation();
              revealHelp();
            }
          }}
        >
          <div className={styles.row}>
            {tools.map((t) => (
              <button type="button" key={t} aria-pressed={t === tool} onClick={() => switchTool(t)}>
                {t}
              </button>
            ))}
            <button type="button" disabled={!past.current.length} onClick={() => step(true)}>
              Undo
            </button>
            <button type="button" disabled={!future.current.length} onClick={() => step(false)}>
              Redo
            </button>
          </div>
          {(writing || explaining) && (
            <DraftGate>
              <form
                ref={editor}
                className={styles.row}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  if (writing) {
                    const mark = draw({ kind: "text", x: place[0], y: place[1], text: draft });
                    update({ ...page, note: "", items: [...page.items, mark] }, true, draft);
                    position([place[0], clamp(place[1] + render(mark).strokes.length * 26 + 4)]);
                  } else if (spot) {
                    const marks = page.items.filter((d, i) => {
                      const box = svg.current
                        ?.querySelector<SVGGElement>(`[data-mark="${i}"]`)
                        ?.getBBox();
                      if (!box) return false;
                      const x = spot.x - d.x - box.x,
                        y = spot.y - d.y - box.y;
                      return (
                        Math.hypot(
                          Math.max(-x, 0, x - box.width),
                          Math.max(-y, 0, y - box.height)
                        ) <= spot.r
                      );
                    });
                    const w = gate.read(draft, [], marks.map((m) => render(m).name).join(" "));
                    // Only the built-in example can be checked locally alongside the question.
                    // Never send a flagged question to a supplied tutor.
                    if (w && (!w.hint || tutor !== example)) {
                      stop();
                      warn(w);
                      return;
                    }
                    const answer = tutor.explain(draft, structuredClone(marks));
                    const reply = replyGate.read(answer);
                    if (w || reply) {
                      stop();
                      if (reply && (!reply.hint || !w)) warn({ ...reply, reply, replyOnly: true });
                      else if (w) warn({ ...w, reply: reply ?? undefined });
                    } else tell(answer);
                  }
                }}
              >
                <WritingInput
                  name="goal"
                  dir="auto"
                  aria-label={writing ? "Your words" : "Your question"}
                  maxLength={240}
                  placeholder={writing ? "Your words" : "Your question"}
                  value={draft}
                  onChange={(e) => {
                    stop();
                    if (writing) for (const change of future.current) change.restored = false;
                    update({ ...page, [writing ? "note" : "question"]: e.target.value }, false);
                  }}
                />
                <button type="submit" disabled={!draft.trim() || (explaining && !spot)}>
                  {writing ? "Add words" : "Ask"}
                </button>
              </form>
              {helpTool && <Help typing />}
            </DraftGate>
          )}
          {tool === "Move" && (
            <div className={styles.row}>
              <select
                ref={markPicker}
                aria-label="Choose a mark"
                value={selected}
                onChange={(e) => select(Number(e.target.value))}
              >
                <option value="-1">Choose a mark</option>
                {page.items.map((m, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {render(m).name}
                  </option>
                ))}
              </select>
              {item && (
                <>
                  {(["Left", "Up", "Down", "Right"] as const).map((label, i) => (
                    <button
                      type="button"
                      key={label}
                      onClick={() => move(selected, [-10, 0, 0, 10][i], [0, -10, 10, 0][i])}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      update({ ...page, items: page.items.filter((_, i) => i !== selected) });
                      select(-1);
                      markPicker.current?.focus();
                    }}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
          <p dir="auto">
            {writing
              ? "Tap where your words go."
              : explaining
                ? "Drag from the middle of the spot to circle it."
                : tool === "Move"
                  ? "Pick a mark to move or delete it."
                  : tool === "Scroll"
                    ? "Swipe to see more of the page."
                    : "Draw here, or try a lesson below."}
          </p>
          <output dir="auto">{message}</output>
          <button
            type="button"
            className={styles.keyboard}
            aria-label="Keyboard pen. Move with arrow keys. Press Enter to mark a spot. Press Space to draw a line."
            onKeyDown={(e) => {
              if (e.key.startsWith("Arrow")) {
                e.preventDefault();
                const dx = e.key === "ArrowLeft" ? -10 : e.key === "ArrowRight" ? 10 : 0;
                const dy = e.key === "ArrowUp" ? -10 : e.key === "ArrowDown" ? 10 : 0;
                if (tool === "Move" && item) move(selected, dx, dy);
                else locate([clamp(cx + dx), clamp(cy + dy)]);
              } else if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (explaining) {
                  gate.reset();
                  replyGate.reset();
                  circle({ x: cx, y: cy, r: 48 });
                }
                if (writing) position(cursor);
                if (tool === "Draw") {
                  add({
                    kind: "line",
                    x: cx,
                    y: cy,
                    points: [
                      [0, 0],
                      [10, 0],
                    ],
                  });
                  locate([clamp(cx + 10), cy]);
                }
              }
            }}
          >
            Keyboard pen · {cx}, {cy}
          </button>
          <div className={styles.paper} data-scroll={tool === "Scroll"} dir="ltr">
            <svg
              ref={svg}
              aria-label="Board marks"
              onPointerDown={begin}
              onPointerMove={trace}
              onPointerUp={finish}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
              width="100%"
              height="440"
              fontFamily="Georgia, serif"
              fontSize="22"
              color="midnightblue"
              stroke="currentColor"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <g data-content="">
                {page.items.map((d, i) => (
                  <Mark
                    key={i}
                    item={d}
                    index={i}
                    active={i === selected}
                    animate={animated === d}
                  />
                ))}
              </g>
              <path data-guide="" ref={ink} />
              {spot && (
                <circle data-guide="" cx={spot.x} cy={spot.y} r={spot.r} strokeDasharray="6 6" />
              )}
              {writing && <path data-guide="" d={`M${place[0]} ${place[1]}v24`} />}
              <circle data-guide="" className={styles.cursor} cx={cx} cy={cy} r="7" />
            </svg>
          </div>
          <div className={styles.row}>
            <button
              type="button"
              onClick={() => {
                if (playing) stop();
                else {
                  const w = gate.read(page.note, [], page.question);
                  if (w) {
                    stop();
                    warn(w);
                    return;
                  }
                  if (page.items.length && !open()) return;
                  start();
                }
              }}
            >
              {playing ? "Stop lesson" : "Show one half"}
            </button>
            <label style={{ fontSize: "inherit" }}>
              <input type="checkbox" checked={voice} onChange={(e) => speak(e.target.checked)} />{" "}
              Read aloud if available
            </label>
          </div>
          <div className={styles.row}>
            <select
              disabled={!saved}
              aria-label="Open page"
              value={current}
              onChange={(e) => open(e.target.value)}
            >
              {Array.from(new Set([...(b?.list() || []), current])).map((id) => (
                <option key={id} value={id}>
                  Page {id}
                </option>
              ))}
            </select>
            <button type="button" disabled={!saved} onClick={() => open()}>
              New page
            </button>
            <button
              type="button"
              onClick={() => {
                if (save(page, true)) tell("Saved a copy.");
              }}
            >
              Save a copy
            </button>
            {(["png", "pdf"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() =>
                  svg.current &&
                  void download(svg.current, f).catch(() => tell("Could not export. Try again."))
                }
              >
                {f === "pdf" ? "PDF" : "Picture"}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </section>
  );
}
