import { HelpDoor } from "../../coach-crisis/HelpDoor";
import { BoardColumns, useReadingDetails } from "./Details";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, type View } from "../../flow/ui";
import { callFlow } from "../../../lib/insforge/flow/operations";
import { reason } from "../../../lib/insforge/flow/contract";
import { exampleJobs, type Job, type Jobs, type Mode, modes, readMode, screensByMode } from "../../../lib/parts/modes/display";
import { useNewLook } from "../../look/mark";
import { useLookSlot } from "../../look/PersonMenu";
import "./modes.css";

const jobs: Jobs = () => callFlow("jobs", "list");
const names = { simple: "Simple", standard: "Standard", advanced: "Advanced" };

function Running({ read }: { read: Jobs }) {
  const [list, set] = useState<Job[]>();
  const [error, fail] = useState("");

  useEffect(() => {
    if (error) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { runs } = await read();
        if (!active) return;
        set(runs.filter(job => job.status === "running"));
        timer = setTimeout(refresh, 30000);
      } catch (e) {
        if (active) fail(["session", "approval", "forbidden"].includes(reason(e))
          ? "Jobs are not available for this account." : "Couldn’t load jobs.");
      }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [read, error]);
  if (error) return <p role="alert">{error} <Button onClick={() => {
    fail(""); set(undefined);
  }}>Try again</Button></p>;
  if (!list) return <output>Checking jobs…</output>;
  return list.length ? <ul>{list.map(job => <li key={job.id}><bdi>{job.goal}</bdi></li>)}</ul> : <p>No jobs running.</p>;
}

type Props = {
  view: View;
  coach: () => void;
  more: () => void;
  find: () => void;
  narrow: boolean;
  locked: boolean;
};

function Tools({ view: { go, mock, screen }, find, more }: Props) {
  const [columns, set] = useState({ places: true, jobs: true });
  return <div className="mode-tools">
    <Button onClick={find}>Find a command</Button>
    <details open>
      <summary>Keys</summary>
      <p>Ctrl or ⌘ K · Find</p>
      <p>Esc · Close search</p>
      <p>Tab · Next control</p>
    </details>
    <details>
      <summary>Columns</summary>
      {(["places", "jobs"] as const).map(key => <label key={key}>
        <input type="checkbox" checked={columns[key]} onChange={() => set({ ...columns, [key]: !columns[key] })} />
        {key === "places" ? "Places" : "Running jobs"}
      </label>)}
      {["board", "project", "projects"].includes(screen) && <BoardColumns />}
    </details>
    <div className="mode-columns">
      {columns.places && <nav aria-label="Places">
        <Button onClick={() => go("rooms")}>Rooms</Button>
        <Button onClick={() => go("today")}>Today</Button>
        <Button onClick={() => go("chat")}>Coach</Button>
        <Button onClick={() => go("tasks")}>Tasks</Button>
        <Button onClick={() => go("notes")}>Pages</Button>
        <Button onClick={() => go("agentMap")}>Agents</Button>
        <Button onClick={more}>All places</Button>
      </nav>}
      {columns.jobs && <details open>
        <summary>Running jobs</summary>
        <Running read={mock ? exampleJobs : jobs} />
        <Button onClick={() => go("jobs")}>Open jobs</Button>
      </details>}
    </div>
  </div>;
}

// A typing surface without its own door gets the same shared help dialog.
function FieldHelp() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    function focus(event: FocusEvent) {
      const field = event.target;
      if (!(field instanceof HTMLElement) || field.closest('[role="dialog"], .mode-help')) return;
      if (!field.matches('textarea, input:not([type]), input[type="text"], input[type="search"], [contenteditable="true"]')) return;
      const group = field.closest<HTMLElement>("form, fieldset");
      if (!group?.closest(".tf") || group.querySelector('button[aria-label="Help is available"]:not(.mode-help *)')) {
        setHost(null);
        return;
      }
      setHost(group);
    }
    document.addEventListener("focusin", focus);
    return () => document.removeEventListener("focusin", focus);
  }, []);
  return host && createPortal(<div className="mode-help"><HelpDoor /></div>, host);
}

export default function Modes(props: Props) {
  const { view, narrow, locked, coach } = props;
  const { screen, prefs, run, preferences, go } = view;
  const mode = readMode(prefs.tempoMode);
  const [previous, remember] = useState<{ from: Mode; to: Mode }>();
  const [opened, expand] = useState("");
  const place = screen + "/" + view.id;
  const expanded = opened === place;
  const [rail, mount] = useState<Element | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    mount(bar.current?.closest(".tf")?.querySelector(".rail") ?? null);
  }, []);
  function change(next: Mode, undo = false) {
    if (locked || next === mode) return;
    run(() => preferences({ tempoMode: next }), () => { expand(""); remember(undo ? undefined : { from: mode, to: next }); });
  }
  useReadingDetails(mode === "advanced");
  const compact = mode === "simple" && !expanded;
  // Without the new look the strip stands on every page, as before.
  const fresh = useNewLook();
  const today = screen === "today";
  const showBand = !fresh || today;
  // In the new look the view is chosen in the menu behind the person, on every page.
  const menu = useLookSlot("modes");
  const hasControls = (showBand && !menu) || expanded || compact || (mode === "advanced" && narrow);
  const views = <>
    <fieldset className={fresh ? "mode-switch water-glass" : "mode-switch"} aria-label="View">
      {modes.map(key => <button key={key} type="button" aria-pressed={key === mode}
        aria-disabled={locked} onClick={() => change(key)}>{names[key]}</button>)}
    </fieldset>
    {previous?.to === mode && <button type="button" className="mode-undo" aria-label="Undo view" disabled={locked}
      onClick={() => change(previous.from, true)}>↶</button>}
  </>;
  const hardDay = mode === "standard" && (fresh || today) &&
    <Button className="link mode-suggest" disabled={locked} onClick={() => change("simple")}>Hard day? Try Simple</Button>;
  return <div ref={bar} className="mode-bar" data-mode={mode}
    data-focus={expanded ? "workspace" : screensByMode[screen][mode]}
    data-bar={hasControls ? undefined : "hidden"}>
    {((showBand && !menu) || expanded) && <div className="mode-line">
      {showBand && !menu && views}
      {expanded && <Button onClick={() => expand("")}>Show less</Button>}
      {showBand && !menu && hardDay}
    </div>}
    {menu && createPortal(<><h2>View</h2><div className="mode-line">{views}</div>{hardDay}</>, menu)}
    {compact && <nav className={fresh ? "water-glass" : undefined} aria-label="Main">
      <Button onClick={() => go("today")}>Now</Button>
      <Button onClick={coach}>Coach</Button>
      <Button onClick={() => expand(place)}>Show me more</Button>
    </nav>}
    {compact && today && <div className="mode-empty">
      <p>Start with one thing on your mind.</p>
      <Button className="primary" onClick={() => go("dump")}>Write it down</Button>
      <Button className="link" onClick={coach}>I'm stuck</Button>
    </div>}
    <FieldHelp />
    {mode === "advanced" && (narrow ?
      <details className="mode-drawer"><summary>Tools</summary><Tools {...props} /></details>
      : rail && createPortal(<Tools {...props} />, rail))}
  </div>;
}
