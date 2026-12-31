"use client";

import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useEffect, useRef, useState } from "react";
import { AnswerText, Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Drafts } from "@/components/flow/Pages";
import { Button } from "@/components/flow/ui";
import { leaveMedicine, saysMedicine } from "@/lib/ai/dose";
import { conversationRoute, emergencyAnswer } from "@/lib/ai/crisis";
import { runtime, type Runtime } from "@/lib/parts/local/runtime";
import type { Program } from "@/lib/parts/local/device";
import "./local.css";

function reveal(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "nearest", behavior: "instant" });
}

const draftKey = "tempo:local:question";
type Job = "download" | "delete" | "answer" | "speech";
export default function Local({ device = runtime }: { device?: Runtime }) {
  const [gpu, setGpu] = useState<boolean>();
  const [bytes, setBytes] = useState<number>();
  const [progress, show] = useState(0);
  const [message, tell] = useState("");
  const [job, busy] = useState<Job>();
  const [slow, wait] = useState(false);
  const [confirm, confirmDelete] = useState(false);
  const [paused, pause] = useState(false);
  const [program, choose] = useState<Program | "">("");
  const drafts = useContext(Drafts);
  const draft = drafts?.pages.get(draftKey);
  const [model, name] = useState(draft?.fields?.model ?? "");
  const [offline, trust] = useState(false);
  const [words, edit] = useState(draft?.body ?? "");
  const [undo, keep] = useState(draft?.fields?.undo ?? "");
  const [answer, reply] = useState("");
  const [help, warn] = useState(false);
  const gate = useHelpGate();
  const modelGate = useHelpGate();
  const modelField = useRef<HTMLInputElement>(null);
  const [fixed, guidance] = useState("");
  const active = useRef<AbortController | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ready = bytes === device.total;
  const size = Math.ceil(device.total / 1e6) + " MB";
  const pocket = device.pocket();
  const shell = device.desktop();

  useEffect(() => {
    let here = true;
    device.graphics().catch(() => false).then(ok => { if (here) setGpu(ok); });
    device.saved().catch(() => -1).then(n => { if (here) setBytes(n); });
    return () => {
      here = false;
      active.current?.abort();
      active.current = null;
    };
  }, [device]);

  function stop() {
    active.current?.abort();
    tell("Stopped. Your question is still here.");
    wait(false);
  }

  async function run(kind: Job) {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    busy(kind);
    tell("");
    wait(false);
    warn(false);
    const timer = kind === "answer" ? setTimeout(() => {
      if (!signal.aborted) wait(true);
    }, 12000) : undefined;
    try {
      if (kind === "download") {
        pause(false);
        show(bytes ?? 0);
        await device.download(signal, show);
      } else if (kind === "delete") {
        await device.remove();
        pause(false);
        confirmDelete(false);
        tell("Files deleted from this browser.");
      } else if (kind === "answer") {
        reply("");
        guidance("");
        const route = conversationRoute(words, []);
        if (route.own !== undefined) {
          guidance(route.own);
          return;
        }
        const text = await device.ask(program, model, route.ask, signal);
        if (signal.aborted) return;
        if (gate.read(text, [words]) || emergencyAnswer(text)) warn(true);
        else if (saysMedicine(text, words)) guidance(leaveMedicine(words));
        else reply(text);
      } else if (pocket) {
        await pocket.speak(answer, signal, () => { if (!signal.aborted) tell("Reading aloud…"); });
        if (!signal.aborted) tell("");
      }
    } catch {
      if (!signal.aborted) tell(kind === "download" ? "Download stopped. Check your connection and free space."
        : kind === "delete" ? "Could not delete the files. Check browser permissions."
        : kind === "speech" ? "Pocket TTS could not read this reply."
        : program ? "Check the app, its permissions and the model name. Your question is still here."
        : "This browser could not answer. Try the desktop app. Your question is still here.");
    } finally {
      clearTimeout(timer);
      if (kind !== "speech") {
        const n = await device.saved().catch(() => -1);
        if (active.current === controller) setBytes(n);
      }
      if (active.current === controller) {
        active.current = null;
        busy(undefined);
        if (kind === "download" && signal.aborted) {
          pause(true);
          tell("Paused. Finished files are saved. The current file starts again when you resume.");
        }
      }
    }
  }

  function remember(body: string, previous: string, installed: string) {
    if (!drafts) return;
    if (body || previous || installed) drafts.pages.set(draftKey, {
      title: "", body, inline: "", base: { title: "", body: "" },
      fields: { undo: previous, model: installed },
    });
    else drafts.pages.delete(draftKey);
    drafts.flush();
  }

  function change(text: string, previous = undo) {
    remember(text, previous, model);
    keep(previous);
    if (job === "speech" || job === "answer") stop();
    gate.reset();
    guidance("");
    edit(text);
    reply("");
    warn(false);
    tell("");
    wait(false);
  }

  const modelWarning = program ? modelGate.read(model) : null;
  const warning = gate.read(words);
  // One gate per draft handles both typing and submit, so Close applies once.
  const danger = !!warning || !!modelWarning;
  const atModel = modelWarning && (!warning || (warning.hint && !modelWarning.hint));
  const current = atModel ? modelWarning : warning;
  const support = (current || help) && <div ref={reveal}>
    <Help typing hint={current?.hint} close={current?.hint ? () => {
      (atModel ? modelGate : gate).close(current);
      (atModel ? modelField : field).current?.focus();
    } : undefined} />
  </div>;
  const invalidModel = program && (/cloud/i.test(model) || saysMedicine(model));
  const canAsk = program ? !modelWarning && offline && model.trim() && !invalidModel : ready && gpu;
  return <section className="local-ai" aria-labelledby="local-title">
    <h2 id="local-title">AI on my computer</h2>
    {program ? <>
      <p>Tempo sends words only to the app on this computer. The app can store or share them.</p>
      <label>Local app
        <select value={program} disabled={!!job} onChange={e => {
          choose(e.target.value as Program); trust(false);
        }}><option>Ollama</option><option>LM Studio</option></select>
      </label>
      {atModel && support}
      <label>Installed model name<WritingInput ref={modelField} autoComplete="off" disabled={!!job} value={model}
        onChange={e => { modelGate.reset(); name(e.target.value); trust(false);
          remember(words, undo, e.target.value); }} /></label>
      {invalidModel && !danger && <p>Enter only the name of an installed offline model.</p>}
      <label className="local-row"><input type="checkbox" checked={offline} disabled={!!job}
        onChange={e => trust(e.target.checked)} />I checked that this app runs offline.</label>
    </> : <>
      <p>Your words stay on this computer. This tab keeps your draft, without a chat history.</p>
      {gpu === undefined || bytes === undefined ? <output>Checking this browser…</output>
        : bytes < 0 ? <p role="alert">This browser won’t let Tempo save files. Allow site storage and reload.</p>
        : !gpu ? <p>This browser can’t use the graphics chip for AI. Try a browser with WebGPU or use Tempo for desktop.</p>
        : ready ? <p>SmolLM2 is ready. It works best in English and can make mistakes.</p>
        : <>
          <h3>Try a small model</h3>
          <p>This browser can use your graphics chip. SmolLM2 works best in English. It can make mistakes.</p>
          <p>Save {size} in this browser from Hugging Face and jsDelivr. Anyone using this browser profile can use the files.</p>
          {job === "download" ? <>
            {!danger && <progress aria-label="Download" max={device.total} value={progress} />}
            <Button className="primary" onClick={stop}>Pause</Button>
          </> : !job && !confirm && <Button className="primary" onClick={() => void run("download")}>
            {paused || bytes ? "Resume" : "Download"} {size}
          </Button>}
        </>}
    </>}
    {(program || (gpu && ready) || words || undo) && <section>
      <form autoComplete="off" onSubmit={e => {
        e.preventDefault();
        if (!words.trim()) tell("Write a question first.");
        else if (canAsk && !danger) void run("answer");
      }}>
        {!atModel && support}
        <label>Ask one question
          <WritingArea name="goal" dir="auto" spellCheck={false} autoComplete="off" ref={field}
            rows={4} value={words} onChange={e => change(e.target.value)} />
        </label>
        <div className="local-row">
          {!job && !danger && !!canAsk && !confirm && <Button type="submit" className="primary">Ask here</Button>}
          {words && !job && <Button onClick={() => { change("", words); field.current?.focus(); }}>Clear</Button>}
          {!words && undo && <Button onClick={() => { change(undo, ""); field.current?.focus(); }}>Undo clear</Button>}
        </div>
      </form>
    </section>}
    {(job === "answer" || job === "speech") && <Button onClick={stop}>Stop</Button>}
    <output hidden={danger}>
      {slow && <span>This is taking a while. {program ? "Try the browser model." : "Try an offline app in Tempo for desktop."}</span>}
      {message || (job === "answer" && !slow ? "Thinking here…" : job === "delete" ? "Deleting…" : "")}
      {fixed && <span dir="auto" ref={reveal} className="local-reply"><AnswerText text={fixed} /></span>}
      {answer && <span dir="auto" ref={reveal} className="local-reply">{answer}</span>}
    </output>
    {answer && !job && !danger && (pocket
      ? <Button onClick={() => void run("speech")}>Read aloud with Pocket TTS</Button>
      : <p>Pocket TTS isn’t installed here.</p>)}
    {!program && <details>
      <summary>Model and licences</summary>
      <p>SmolLM2 135M Instruct by Hugging Face, ONNX Community Q4 and Transformers.js 3.7.2 · <a href="https://www.apache.org/licenses/LICENSE-2.0" rel="noreferrer">Apache 2.0</a></p>
      <p>ONNX Runtime Web by Microsoft · <a href="https://github.com/microsoft/onnxruntime/blob/main/LICENSE" rel="noreferrer">MIT licence</a></p>
    </details>}
    {!job && !program && !!bytes && bytes > 0 && (confirm
      ? <div className="local-row"><p>Delete the model for this browser? You can download it again.</p>
        <Button onClick={() => confirmDelete(false)}>Keep files</Button>
        <Button onClick={() => void run("delete")}>Yes, delete</Button></div>
      : <Button onClick={() => confirmDelete(true)}>Delete files</Button>)}
    {!job && shell && <Button onClick={() => {
      choose(program ? "" : "Ollama"); trust(false); confirmDelete(false); tell(""); wait(false);
    }}>{program ? "Use the browser" : "Use an offline app"}</Button>}
  </section>;
}
