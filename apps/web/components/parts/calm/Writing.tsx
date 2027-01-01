import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import { usePlannerText } from "@/components/flow/Pages";
import { Button, useFlow } from "@/components/flow/ui";
import { shift } from "@/lib/insforge/flow/dates";
import { planBody, planTitle, readPlan } from "@/lib/parts/calm/pause";

const evening = ["Put one thing away.", "Turn down a light if you like."];
const empty = { yes: "", no: "" };
type Words = typeof empty;

export function Writing({ plan, onHelp }: { plan: boolean; onHelp: (active: boolean) => void }) {
  const { uid, client, day, run, create, remove, mock } = useFlow();
  const draft = usePlannerText(plan ? "calm-plan" : "calm-evening", "", "", empty);
  const gate = useHelpGate();
  // The field pair and the folded line have distinct dismissal keys.
  const lineGate = useHelpGate();
  const [warning, alert] = useState<{
    hint?: string;
    line?: string;
    separate: Warning | null;
    joined: Warning | null;
  } | null>(null);
  const [words, write] = useState<Words>({ ...empty, ...draft.fields });
  const [step, move] = useState(plan || words.yes ? 2 : 0);
  const [loading, wait] = useState(plan);
  const [failed, fail] = useState(false);
  const [ambiguous, setAmbiguous] = useState(false);
  const [saved, receipt] = useState("");
  const [showing, show] = useState(false);
  const first = useRef<HTMLTextAreaElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const restored = Boolean(draft.fields.yes || draft.fields.no);
  const title = plan ? planTitle : `For tomorrow · ${shift(day, 1)}`;

  function check(next: Words) {
    const separate = gate.read(next.no, [next.yes], next.yes);
    // A phrase can continue across a line break or into the second field.
    const joined = lineGate.read([next.yes, next.no].join(" ").replace(/\s+/g, " ").trim());
    const risk = separate && !separate.hint ? separate : joined ?? separate;
    alert(risk && { hint: risk.hint, line: risk.line, separate, joined });
    onHelp(!!risk);
    return risk;
  }

  const hydrate = useEffectEvent((previous?: Words) => {
    if (previous) write(previous);
    check(previous ?? words);
  });
  const [hasDraft] = useState(restored);
  useEffect(() => {
    let current = true;
    if (hasDraft) hydrate();
    if (!plan || hasDraft) {
      wait(false);
      return;
    }
    void client.list(uid, "notes").then(rows => {
      if (!current) return;
      const latest = rows.filter(row => row.title === planTitle)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (latest) {
        const previous = readPlan(latest.body);
        if (previous) {
          hydrate(previous);
        } else fail(true);
      }
    }).catch(() => { if (current) fail(true); })
      .finally(() => { if (current) wait(false); });
    return () => { current = false; };
  }, [client, uid, plan, hasDraft]);

  const help = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (warning) help.current?.scrollIntoView({ block: "nearest" });
  }, [warning]);

  function field(key: keyof Words, label: string) {
    return <label>{label}
      <WritingArea autoComplete="off" name={key === "yes" ? "goal" : "doneWhen"} dir="auto" rows={3}
        ref={key === "yes" ? first : undefined}
        value={words[key]} onChange={event => {
          gate.reset();
          lineGate.reset();
          const next = { ...words, [key]: event.target.value };
          setAmbiguous(false);
          write(next);
          if (!check(next)) draft.change(next);
        }} />
    </label>;
  }
  if (loading) return <output>Opening your plan…</output>;
  if (step < 2) return <>
    <p className="calm-cue" aria-live="polite">{evening[step]}</p>
    <Button className="primary" onClick={() => move(step + 1)}>Next</Button>
    <Button onClick={() => move(step === 0 ? 2 : 0)}>{step ? "Previous" : "Skip to tomorrow"}</Button>
  </>;
  if (step === 3 && !plan) return <>
    <output>{saved ? "Put away in Notes for tomorrow." : "That’s enough for tonight."}</output>
    {saved && <Button onClick={undo}>Undo save</Button>}
    {!saved && <Button onClick={() => move(2)}>Go back</Button>}
  </>;

  function undo() {
    run(() => remove("notes", saved), () => {
      receipt("");
      draft.change(words);
      move(2);
    });
  }

  return <>
    {failed && <p role="alert">Your earlier plan could not open. Check Notes. Saving here makes a new copy.</p>}
    {warning && <div ref={help}><Help typing line={warning.line} hint={warning.hint} close={warning.hint ? () => {
      gate.close(warning.separate);
      lineGate.close(warning.joined);
      draft.change(words);
      alert(null);
      onHelp(false);
      first.current?.focus();
    } : undefined} /></div>}
    {saved ? <>
      <output>Saved in Notes.</output>
      <Button onClick={undo}>Undo save</Button>
      <Button onClick={() => receipt("")}>Edit a copy</Button>
    </> : (
      <form className="calm-form" onSubmit={event => {
        event.preventDefault();
        // Recheck both forms here. A second submit gate cannot share Close.
        if (check(words)) return;
        const body = plan ? planBody(words.yes, words.no) : words.yes;
        if (plan) {
          const restored = readPlan(body);
          if (restored?.yes !== words.yes || restored.no !== words.no) {
            setAmbiguous(true);
            return;
          }
        }
        let id = "";
        run(async () => { id = await create("notes", { title, body, pageType: "plain" }); }, () => {
          receipt(id);
          draft.clear();
          move(3);
        });
      }}>
        {field("yes", plan ? "What helps me" : "Anything for tomorrow?")}
        {plan && field("no", "What does not help")}
        {!warning && <>
          {ambiguous && <p role="alert">Your draft is here. To save, change the extra “What does not help” heading or remove the blank line before it.</p>}
          {mock && <p>Practice only. These notes will not be kept.</p>}
          {plan && <p>Each save makes a new copy in Notes.</p>}
          {(words.yes.trim() || words.no.trim()) &&
            <Button className="primary" type="submit">{plan ? "Save plan" : "Put away in Notes"}</Button>}
          {!plan && <Button onClick={() => move(3)}>Finish without saving</Button>}
        </>}
      </form>
    )}
    {plan && !warning && (words.yes.trim() || words.no.trim()) &&
      <Button onClick={() => { if (!check(words)) { show(true); sheet.current?.showModal(); } }}>Show my plan</Button>}
    <dialog ref={sheet} aria-label={planTitle} onClose={() => show(false)}>
      {showing && <>
        <h2>{planTitle}</h2>
        <h3>What helps me</h3><p dir="auto">{words.yes || "—"}</p>
        <h3>What does not help</h3><p dir="auto">{words.no || "—"}</p>
        <Button onClick={() => sheet.current?.close()}>Close plan</Button>
      </>}
    </dialog>
  </>;
}
