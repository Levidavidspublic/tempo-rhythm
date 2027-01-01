"use client";

import { useEffect, useRef, useState } from "react";
import { TooLong } from "../../flow/TooLong";
import type { SharedFlow } from "./Door";
import { decode, exampleHint, key, skip, stages, type Progress } from "@/lib/parts/welcome/progress";
import styles from "./welcome.module.css";

const choices = {
  voice: ["How should I ask?", "Gently", "Keep it short"],
  size: ["How big should the words be?", "Standard", "Larger"],
  motion: ["How should the page move?", "Allow motion", "Keep it still"],
  sound: ["Sound when you finish a step?", "Stay quiet", "One soft tone"],
} as const;

function chime() {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const level = audio.createGain();
    level.gain.setValueAtTime(0.055, audio.currentTime);
    level.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.32);
    tone.connect(level).connect(audio.destination);
    tone.onended = () => { void audio.close(); };
    tone.start();
    tone.stop(audio.currentTime + 0.35);
  } catch { /* A browser may disable audio. */ }
}

function Example() {
  const [checked, check] = useState<string[]>([]);
  return <>
    <h2 id="welcome-title">Example day</h2>
    <p>Try a tick. Nothing here goes in your plan.</p>
    {["Morning · Water the basil", "Noon · Pack a lunch", "Evening · Call Lee"].map(item =>
      <label key={item}><input type="checkbox" checked={checked.includes(item)}
        onChange={e => check(e.target.checked ? [...checked, item] : checked.filter(x => x !== item))} /> {item}</label>)}
  </>;
}

export function Helpers({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? "h2" : "h3";
  const headingStyle = standalone ? { fontSize: "1.5em" } : undefined;
  return <>
    {standalone ? <h1 style={{ fontSize: "clamp(42px, 4vw, 58px)" }}>For helpers and researchers</h1> :
      <h2 id="welcome-title">For helpers and researchers</h2>}
    <Heading style={headingStyle}>What Tempo does</Heading>
    <p>Tempo helps you plan a day. Write down a task, pick a first step and tick it off. You choose what to do. You can use Tempo without AI.</p>
    <Heading style={headingStyle}>What it cannot do</Heading>
    <p>Tempo is not a treatment. It cannot diagnose you, give emergency care or tell a helper you need help.</p>
    <Heading style={headingStyle}>What Tempo keeps</Heading>
    <p>Your account stores your name, tasks, steps and ticks. It also stores your pages, calendar and habits. This guide gives helpers no access to your account.</p>
    <p>Your browser keeps display choices, guide settings, your place and links to the task and step. Clear site data to forget these.</p>
    <p>Practice data is temporary. The example day disappears when you close it.</p>
    <Heading style={headingStyle}>When you use AI</Heading>
    <p>With AI on, Coach sends your words and related tasks and pages to the AI provider. AI can make mistakes. This guide uses no AI.</p>
    <a className={standalone ? "print-cta" : undefined} href="/privacy" target="_blank" rel="noreferrer">Read the privacy policy (new tab)</a>
  </>;
}

type Panel = "guide" | "menu" | "example" | "helpers" | "tour" | "closed";

export default function Welcome({ requested, busy, flow }: {
  requested: boolean;
  busy: boolean;
  flow: SharedFlow;
}) {
  const { useFlow, usePlannerText, Help, useHelpGate, Button,
    addTask, liveStore, readTask, settleQuickAdd, isPractice, fail, uuid } = flow;
  const { uid, screen, rows, day, device, toggle, create, run, client, failure, go, mock, refreshAccount } = useFlow();
  const storage = key(uid);
  const [initial] = useState(() => {
    let damaged = false;
    try {
      const raw = typeof window === "undefined" ? null : localStorage.getItem(storage);
      const progress = decode(raw, () => { damaged = true; });
      return { progress, damaged };
    } catch { return { progress: decode(null), damaged: true }; }
  });
  const [progress, set] = useState(initial.progress);
  const { stage, direct, sound } = progress;
  const [panel, show] = useState<Panel>(requested ? "menu" :
    progress.paused || stage === "done" || screen !== "today" ? "closed" : "guide");
  const [previous, remember] = useState<Panel>("guide");
  const [temporary, warn] = useState(initial.damaged);
  const [index, point] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const task = rows.tasks?.find(t => t._id === progress.task);
  const step = task?.checklist?.find(s => s.id === progress.step);
  const title = usePlannerText("add:welcome", "", "", { id: "", doOn: "" });
  const action = usePlannerText("welcome-step", "", "", { id: "" });
  const draft = stage === "task" ? title : action;
  const gate = useHelpGate();
  const field = useRef<HTMLInputElement>(null);
  const warning = panel === "guide" && (stage === "task" || stage === "step")
    ? gate.read(draft.title.value, stage === "step" && task ? [task.title] : [], stage === "step" ? task?.title : undefined) : null;
  const urgent = warning && !warning.hint;
  const tour = useRef<HTMLElement>(null);
  const [target, describe] = useState("");
  const modal = panel !== "closed" && panel !== "tour";

  function save(change: Partial<Progress>) {
    const next = { ...progress, ...change };
    set(next);
    try { localStorage.setItem(storage, JSON.stringify(next)); }
    catch { warn(true); }
  }

  useEffect(() => {
    const node = dialog.current;
    if (!node || !modal) return;
    node.showModal();
    return () => node.close();
  }, [modal]);

  useEffect(() => {
    if (modal) {
      const heading = dialog.current?.querySelector("h2");
      // A new question starts at the top even if the previous page was scrolled.
      if (panel === "guide" && stage !== "done" && dialog.current) dialog.current.scrollTop = 0;
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      }
    }
  }, [modal, panel, stage]);

  useEffect(() => {
    if (panel !== "tour") return;
    const label = (button: HTMLButtonElement) =>
      button.getAttribute("aria-label") || button.textContent?.trim() || "";
    const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
      .filter(b => !b.closest("[data-welcome], [hidden], [inert]") && b.getClientRects().length);
    // Keep the tour short. Never suggest signing out, spending or deleting.
    const local = visible('#flow-content fieldset button:enabled:not([aria-current="page"], [data-selected="true"])').filter(button =>
      /^(add|new|open|show|view|start|today|plan|calendar|tasks|projects|checklists|brain dump|notes|how|more|edit|settings|search|filter|help)\b/i.test(label(button)));
    const buttons = [...local, ...visible(".tf header.topbar button:enabled:not(.exit)")].slice(0, 3);
    const button = buttons[index];
    if (!button) { describe(""); return; }
    describe(label(button));
    button.classList.add(styles.point);
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "center", behavior: "instant" });
    if (tour.current) {
      const dock = document.querySelector(".tf .dock")?.getBoundingClientRect();
      tour.current.style.insetBlockEnd = button.getBoundingClientRect().top < innerHeight / 2
        ? `${dock?.height ?? 0}px` : "auto";
      tour.current.style.insetBlockStart = button.getBoundingClientRect().top < innerHeight / 2 ? "auto" : "0";
    }
    const finish = () => show("closed");
    const endOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { finish(); launcher.current?.focus(); }
    };
    document.addEventListener("keydown", endOnEscape);
    button.addEventListener("click", finish);
    return () => {
      button.classList.remove(styles.point);
      button.removeEventListener("click", finish);
      document.removeEventListener("keydown", endOnEscape);
    };
  }, [panel, index]);

  function later() {
    if (busy) return;
    if (panel === "guide") save({ paused: true });
    show("closed");
    launcher.current?.focus();
  }

  function choose(second: boolean) {
    if (stage === "size" && device.largeText !== second) toggle("largeText");
    if (stage === "motion" && device.reducedMotion !== second) toggle("reducedMotion");
    save({ stage: skip(stage), ...(stage === "voice" && { direct: second }),
      ...(stage === "sound" && { sound: second }) });
  }

  type Steps = NonNullable<NonNullable<typeof task>["checklist"]>;
  async function changeSteps(change: (steps: Steps) => Steps) {
    const latest = (await client.list(uid, "tasks")).find(row => row._id === task?._id);
    if (!latest || latest.updatedAt !== task?.updatedAt) return fail("stale");
    // The persistent client checks the version on the UPDATE itself.
    const write: (...args: [...Parameters<typeof client.update<"tasks">>, number]) => Promise<string> =
      client.update;
    const steps = latest.checklist ?? [];
    const checklist = change(steps);
    if (checklist === steps) return latest._id;
    return write(uid, "tasks", latest._id, { checklist }, latest.updatedAt);
  }

  function submit() {
    const text = draft.title.value.trim();
    if (!text || draft.title.value.length > 500 || warning) return;
    const id = uuid();
    if (stage === "task") {
      const pending = title.fields.id;
      const send = { id: pending || id, title: text, doOn: title.fields.doOn || day, projectId: null };
      const practice = mock || isPractice(client);
      run(async () => {
        if (!pending) title.change({ id, doOn: day });
        const result = await settleQuickAdd({
          send, check: !!pending, refreshAccount,
          look: key => readTask(liveStore(uid, practice), key),
          create: input => addTask({ ...input, uid, mock: practice, create }),
        });
        if (result.kind !== "saved") fail("unavailable");
      }, () => {
        title.clear();
        save({ task: send.id, step: undefined, stage: "step" });
      });
    } else if (task) {
      const stepId = action.fields.id || id;
      run(() => {
        if (!action.fields.id) action.change({ id: stepId });
        return changeSteps(steps => {
          const existing = steps.find(s => s.id === stepId);
          if (existing && existing.text !== text) return fail("stale");
          return existing ? steps : [...steps, { id: stepId, text, completed: false }];
        });
      }, () => {
        action.clear();
        save({ step: stepId, stage: "try" });
      });
    }
  }

  function tick(completed: boolean) {
    if (!task || !step) return;
    run(() => changeSteps(steps => steps.map(s => s.id === step.id ? { ...s, completed } : s)), () => {
      if (completed && sound) chime();
      save({ stage: completed ? "done" : "try" });
    });
  }

  function extra(next: Panel) {
    remember(panel);
    show(next);
  }

  const choice = stage in choices ? choices[stage as keyof typeof choices] : undefined;
  const missing = (stage === "step" && !task) || (stage === "try" && !step);
  return <div data-welcome="" className={styles.wrap}>
    <Button ref={launcher} className="link welcome-link" onClick={() => show("menu")}>What can I do here?</Button>
    {panel === "tour" && <aside ref={tour} className={styles.tour} aria-label="Tour">
      <output>{target ? <>Try the outlined button · <bdi>{target}</bdi></> : "End of tour"}</output>
      {target && <Button onClick={() => point(index + 1)}>Next button</Button>}
      <Button onClick={later}>End tour</Button>
    </aside>}
    <dialog ref={dialog} data-help-sheet="" className={styles.page} aria-labelledby="welcome-title"
      aria-busy={busy}
      onKeyDown={e => { if (e.ctrlKey || e.metaKey) e.stopPropagation(); }}
      onCancel={e => { e.preventDefault(); if (!busy) later(); }}>
      <fieldset disabled={busy}>
      {panel === "menu" && <>
        <h2 id="welcome-title">What can I do here?</h2>
        <Button className="primary" onClick={() => { point(0); show("tour"); }}>Show me the buttons</Button>
        <Button onClick={() => {
          if (screen !== "today") { save({ paused: false, stage: stage === "done" ? "voice" : stage }); go("today"); }
          else { save({ paused: false }); show("guide"); }
        }}>My first steps</Button>
      </>}
      {panel === "example" && <Example />}
      {panel === "helpers" && <Helpers />}
      {panel === "guide" && <>
        <p>First steps · {stages.indexOf(stage) + 1} of {stages.length}</p>
        {choice ? <>
          <h2 id="welcome-title">{choice[0]}</h2>
          {stage === "voice" && <p>Choose the words for this guide.</p>}
          {stage === "size" && <p>Try reading this line at your own pace.</p>}
          {stage === "motion" && <p>Your device can also keep motion off.</p>}
          {stage === "sound" && <p>This applies to the guide only.</p>}
          {([false, true] as const).map(second => <Button key={String(second)}
            className={second === (stage === "motion") ? "primary" : ""}
            onClick={() => choose(second)}>{choice[second ? 2 : 1]}</Button>)}
        </> : missing ? <>
          <h2 id="welcome-title">I can’t find that item.</h2>
          <Button onClick={() => save({ stage: task ? "step" : "task" })}>Start again</Button>
        </> : stage === "task" || stage === "step" ? <>
          <h2 id="welcome-title">{stage === "task" ? direct ? "Name one task" : "What’s on your mind?" : "Make it smaller"}</h2>
          {stage === "step" && <><p dir="auto">{task?.title}</p><p>{exampleHint.prompt(!!direct)}</p></>}
          <form key={stage} onInput={gate.reset} onSubmit={e => { e.preventDefault(); submit(); }}>
            <label>{stage === "task" ? "One task for today" : "First step"}
              <input ref={field} autoComplete="off" dir="auto" name="goal" required pattern=".*\S.*" readOnly={busy || (stage === "task" && !!title.fields.id)} {...draft.title} />
            </label>
            {warning && <Help typing hint={warning.hint} close={warning.hint ? () => { gate.close(warning); field.current?.focus(); } : undefined} />}
            <TooLong text={draft.title.value} limit={500} />
            {draft.notice}
            {!urgent && <Button type="submit" className="primary">{stage === "task" ? title.fields.id ? "Check again" : "Save task" : "Save step"}</Button>}
          </form>
        </> : stage === "try" ? <>
          <h2 id="welcome-title">Try just this step</h2>
          <p dir="auto">{step?.text}</p>
          <Button className="primary" onClick={() => tick(true)}>I did it</Button>
        </> : <>
          <h2 id="welcome-title">{step?.completed ? "First step done" : "That’s enough for now"}</h2>
          {step?.completed && <><p dir="auto">{step.text}</p><Button onClick={() => tick(false)}>Undo</Button></>}
          <Button className="primary" onClick={later}>Back to Today</Button>
          <Button onClick={() => save({ stage: "voice", paused: false })}>Start again</Button>
        </>}
        {failure && <p role="alert">Couldn’t confirm the save. Close this guide and check Today before trying again.</p>}
        {temporary && <p role="alert">This browser can’t keep your place.</p>}
        {!urgent && <div>
          {choice && stage !== "voice" || stage === "task" ? <Button onClick={() => save({ stage: stages[stages.indexOf(stage) - 1] })}>Back</Button> : null}
          {stage !== "done" && <Button onClick={() => save({ stage: skip(stage) })}>Skip</Button>}
        </div>}
      </>}
      {panel === "guide" || panel === "menu" ? <>
        {!urgent && <><Button className="link" onClick={() => extra("example")}>Try an example day</Button>
        <Button className="link" onClick={() => extra("helpers")}>For helpers and researchers</Button></>}
        <Button onClick={later}>Later</Button>
      </> : <Button onClick={() => show(previous)}>{panel === "example" ? "Remove example" : "Back"}</Button>}
      </fieldset>
    </dialog>
  </div>;
}
