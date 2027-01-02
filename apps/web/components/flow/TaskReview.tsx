import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { medicineWords } from "@/lib/ai/dose";
import { useVoice } from "@/lib/guide/voice";
import { HelpFirst } from "./HelpFirst";
import { usePlannerText } from "./Pages";
import { Area, Button, Field } from "./ui";
import { joinRow, readParts, type ReviewRow, splitRow } from "./task-review";

// A fresh review can replace its input. Keep unreadable edits in a separate tab draft.
export function useReviewRecovery(scope: string, unread?: string) {
  const copy = usePlannerText("review:" + scope);
  const kept = copy.description.value;
  useLayoutEffect(() => {
    if (unread && kept !== unread && !kept.endsWith("\n" + unread))
      copy.write("", kept ? kept + "\n" + unread : unread);
  }, [copy, kept, unread]);
  if (!kept) return null;
  // The surrounding review may be broken even when individual titles are intact.
  const titles: string[] = [];
  for (const match of kept.matchAll(/"title"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
    try {
      titles.push(JSON.parse(match[1]));
    } catch { /* Keep looking for readable titles. */ }
  }
  const incomplete = kept.split("\n").some(line => {
    try {
      const rows = JSON.parse(line);
      return !Array.isArray(rows) || rows.some(row => typeof row?.title !== "string");
    } catch {
      return true;
    }
  });
  const words = [titles.join("\n"), incomplete && kept.replace(/\\n/g, "\n")].filter(Boolean).join("\n\n") || kept;
  return <HelpFirst goal={words}>
    <p role="alert">We couldn’t restore some task edits. You can copy them here.
      {incomplete && " Some could not be read, so the stored text is included."}
    </p>
    <Area label="Earlier task edits" readOnly value={words} onFocus={event => event.currentTarget.select()} />
    {!unread && <Button onClick={copy.clear}>Discard earlier edits</Button>}
  </HelpFirst>;
}

type Position = { row: number; part: number; all: boolean; paused: boolean };

function useReader(rows: ReviewRow[]) {
  const { say, stop, canSpeak } = useVoice(() => {});
  const [position, move] = useState<Position>();
  const [silent, mute] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  function end() {
    stop();
    move(undefined);
  }
  function start(row: number, all: boolean, quiet = false) {
    mute(quiet || !canSpeak);
    move({ row, all, part: 0, paused: false });
  }
  useEffect(() => {
    if (!position) return;
    const cancel = () => { stop(); move(undefined); };
    const outside = (e: Event) => {
      if (!controls.current?.contains(e.target as Node)) cancel();
    };
    document.addEventListener("input", cancel, true);
    document.addEventListener("compositionstart", cancel, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("visibilitychange", cancel);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("input", cancel, true);
      document.removeEventListener("compositionstart", cancel, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("visibilitychange", cancel);
      window.removeEventListener("pagehide", cancel);
    };
  }, [position, stop]);

  useEffect(() => {
    if (!position || position.paused) return;
    const { row, part, all } = position;
    const title = rows[row]?.title ?? "";
    const parts = readParts(title);
    const current = parts[part];
    const last = part + 1 >= parts.length;
    const advance = () => move(!last ? { ...position, part: part + 1 } :
      all && row + 1 < rows.length ? { ...position, row: row + 1, part: 0 } : undefined);
    let timer: ReturnType<typeof setTimeout>;
    if (silent || !current?.words.trim()) {
      timer = setTimeout(advance, current?.number ? 2200 : Math.max(450, (current?.words.length ?? 0) * 55));
    } else {
      // Some browsers expose speech synthesis without an installed voice or
      // an error event. Keep the visual check moving if speech never responds.
      timer = setTimeout(() => { stop(); mute(true); }, Math.max(10000, current.words.length * 150));
      void say(current.words, "", {
        follow: last && medicineWords(title) !== title,
        done: spoken => spoken ? advance() : mute(true),
      });
    }
    return () => { clearTimeout(timer); stop(); };
  }, [position, rows, say, stop, silent]);
  return { position, start, end, controls, silent, move };
}

// Keep the save decision synchronous with the text rendered by all three callers.
export function useReviewHelp(rows: ReviewRow[], checkedSource?: string) {
  const gate = useHelpGate();
  const [last, typed] = useState("");
  /** What each row's help said when the person closed it. Other words in that row open it again. */
  const [closed, dismiss] = useState<Record<string, string>>({});
  const warnings = rows.map(row => {
    const warning = gate.read(row.title);
    // A possible concern already dismissed in the source field needs only one Close.
    const checked = warning?.hint && row.title === row.sourceLine && checkedSource?.split("\n").includes(row.title);
    return { row, warning: checked ? null : warning };
  });
  const isClosed = (w: typeof warnings[number]) => closed[w.row.id] === w.warning?.key;
  const showing = warnings.filter(w => w.warning && !isClosed(w));
  const current = showing.find(w => w.row.id === last)
    ?? showing.find(w => !w.warning?.hint)
    ?? showing[0];
  return {
    // Closing a hint answers it. Clear words of danger hold the review back, closed or not.
    blocked: warnings.some(w => w.warning && !(w.warning.hint && isClosed(w))),
    id: current?.row.id,
    hint: current?.warning?.hint,
    close() {
      const key = current?.warning?.key;
      if (current && key) dismiss(old => ({ ...old, [current.row.id]: key }));
    },
    /** These rows got other words. What was closed for their old words is void, also if those words come back. */
    changed(...ids: string[]) {
      dismiss(old => Object.fromEntries(Object.entries(old).filter(([id]) => !ids.includes(id))));
    },
    typing(id: string) {
      this.changed(id);
      typed(id);
    },
  };
}

function RowHelp({ help }: { help: ReturnType<typeof useReviewHelp> }) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    panel.current?.querySelector("p")?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, []);
  return <div ref={panel}><Help typing hint={help.hint} close={help.close} /></div>;
}

export function TaskReview({ rows, help, change, capture = false }: {
  rows: ReviewRow[];
  help: ReturnType<typeof useReviewHelp>;
  change: (rows: ReviewRow[]) => void;
  capture?: boolean;
}) {
  const reader = useReader(rows);
  const { position, move } = reader;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!position || position.paused) return;
    const active = list.current?.querySelector('[aria-current="step"]');
    const words = active?.querySelector("mark") ?? active?.querySelector(".coach-review-text");
    words?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [position]);
  const [editing, edit] = useState("");
  const caret = useRef({ id: "", offset: 0 });
  const [hint, explain] = useState("");
  function replace(next: ReviewRow[]) {
    reader.end();
    explain("");
    change(next);
  }
  return <>
    {!help.blocked && <div ref={reader.controls} className="line review-controls" data-active={!!position}>
      {!position ? <>
        <Button onClick={() => reader.start(0, true)}>Read all, one at a time</Button>
        <Button onClick={() => reader.start(0, true, true)}>Highlight without sound</Button>
      </> : <>
        <Button onClick={() => move({ ...position, paused: !position.paused })}>
          {position.paused ? "Resume" : "Pause"}
        </Button>
        {position.row + 1 < rows.length && <Button onClick={() => reader.start(position.row + 1, true, reader.silent)}>Next</Button>}
        <Button onClick={reader.end}>Stop</Button>
        <output>Row {position.row + 1} of {rows.length}{reader.silent ? " · Highlight only" : ""}</output>
      </>}
    </div>}
    <ol ref={list} className="coach-task-review">
      {rows.map((r, i) => {
        const keep = r.decision === "keep";
        const update = (patch: Partial<ReviewRow>) => replace(rows.map(x => x === r ? { ...x, ...patch } : x));
        const toggle = () => update({ decision: keep ? "drop" : "keep" });
        const active = position?.row === i;
        return <li key={r.id} aria-current={active ? "step" : undefined}>
          <div className="line">
            <label><input type="checkbox" checked={keep} onChange={toggle} /> Keep row {i + 1}</label>
            {!help.blocked && <Button onClick={() => reader.start(i, false)}>Listen</Button>}
            {capture && <Button onClick={toggle}>{keep ? "Drop" : "Restore"}</Button>}
          </div>
          {r.earlier && <div className="line">
            <small>Earlier version{keep ? "" : ". Tick to save it."}</small>
            <Button onClick={() => {
              const neighbor = list.current?.children[i + 1] ?? list.current?.children[i - 1];
              neighbor?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
              replace(rows.filter(row => row !== r));
            }}>Remove</Button>
          </div>}
          {(!capture || active) && <p dir="auto" className="coach-review-text">
            {active ? readParts(r.title).map(({ part, number }, j) =>
              number && position.part === j ? <mark key={j}>{part}</mark> : part) : r.title}
          </p>}
          {r.title !== r.sourceLine && <ReplyHelp text={r.title} quoted />}
          {(capture || editing === r.id) && <Area label={capture ? String(i + 1) : "Task"} aria-label={capture ? String(i + 1) : "Task"} rows={2}
            value={r.title} onSelect={e => { caret.current = { id: r.id, offset: e.currentTarget.selectionStart }; }}
            onChange={e => { help.typing(r.id); update({ title: e.target.value }); }} />}
          {help.id === r.id && <RowHelp help={help} />}
          <div className="line">
            <Field label="Day" type="date" value={r.day} onChange={e => update({ day: e.target.value })} />
            <Field label="Minutes" type="number" min={1} max={1440} value={r.minutes}
              onChange={e => update({ minutes: e.target.value })} />
          </div>
          <div className="line">
            {!capture && <Button onClick={() => { edit(editing === r.id ? "" : r.id); }}>
              {editing === r.id ? "Done editing" : "Edit"}
            </Button>}
            <Button onClick={() => {
              const next = splitRow(rows, i, caret.current.id === r.id ? caret.current.offset : 0);
              if (next === rows) {
                edit(r.id);
                explain(r.id);
              } else {
                help.changed(r.id);
                replace(next);
              }
            }}>Split</Button>
            {i + 1 < rows.length && !rows[i + 1].earlier && <Button onClick={() => {
              help.changed(r.id, rows[i + 1].id);
              replace(joinRow(rows, i));
            }}>Join next</Button>}
          </div>
          {hint === r.id && <small>Place the cursor between words, then choose Split.</small>}
          {!help.blocked && r.title.length > 500 && <small>This is too long for one task ({r.title.length} of 500 characters).</small>}
        </li>;
      })}
    </ol>
  </>;
}
