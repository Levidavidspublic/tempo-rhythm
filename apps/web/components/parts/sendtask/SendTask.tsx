"use client";

import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnswerText, Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import { emergencyAnswer } from "@/lib/ai/crisis";
import {
  button,
  costLine,
  kindOf,
  on,
  readDraft,
  seeLead,
  writeDraft,
  type Kind,
} from "@/lib/parts/sendtask/words";
import "./sendtask.css";

type Agent = { id: string; name: string };
type Card = { id: string; status: string; payload: Record<string, unknown>; title: string };
type View = {
  agents?: Agent[];
  sees?: string;
  state?: string | null;
  message?: string;
  help?: string;
  gone?: boolean;
  changed?: boolean;
  seen?: string;
  proposal?: Card | null;
  hidden?: boolean;
  result?: string;
  words?: string;
  title?: string;
};

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/flow/sendtask", {
    method: "POST",
    cache: "no-store",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
  if (response.status === 404) return { hidden: true };
  if (response.status === 403) return { message: "Sign in to send this. Your words are still here." };
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") return { message: "Nothing was confirmed. Your words are still here." };
  return data as View;
}

export default function SendTask({ kind, id }: { kind: Kind; id: string }) {
  const safe = kindOf(kind);
  if (!on({ NEXT_PUBLIC_TEMPO_PART_SENDTASK: process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK }) || !safe) return null;
  return <Sheet kind={safe} id={id} />;
}

function Sheet({ kind, id }: { kind: Kind; id: string }) {
  const gate = useHelpGate();
  const field = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({});
  const [sentence, setSentence] = useState("");
  const [agent, setAgent] = useState("");
  const [tap, setTap] = useState("");
  const [edit, setEdit] = useState("");
  const [help, setHelp] = useState<string>();
  const [risk, setRisk] = useState<Warning | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    const saved = readDraft(kind, id, typeof localStorage === "undefined" ? null : localStorage);
    if (saved) {
      setSentence(saved.sentence);
      setAgent(saved.agent);
      setTap(saved.tap);
    }
  }, [kind, id]);

  useEffect(() => {
    writeDraft(kind, id, { sentence, agent, tap }, typeof localStorage === "undefined" ? null : localStorage);
  }, [kind, id, sentence, agent, tap]);

  const refresh = useCallback(async (now = tap) => {
    const next = await post({ op: "open", kind, id, tap: now || undefined });
    if (next.hidden) return;
    setView(next);
    if (next.proposal?.payload) {
      const payload = next.proposal.payload;
      const text = typeof payload.after === "string" ? payload.after
        : typeof payload.description === "string" ? payload.description
        : Array.isArray(payload.checklist) ? payload.checklist.map((step) => (step && typeof step === "object" && "text" in step ? String(step.text) : "")).join("")
        : next.result ?? "";
      setEdit(text);
    }
  }, [kind, id, tap]);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 8000);
    return () => window.clearInterval(timer);
  }, [open, refresh]);

  function remember(next: string) {
    setSentence(next);
    setHelp(undefined);
    setRisk(gate.read(next));
  }

  async function send() {
    const warning = gate.read(sentence);
    if (warning) {
      setRisk(warning);
      return;
    }
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    const once = tap || crypto.randomUUID();
    setTap(once);
    writeDraft(kind, id, { sentence, agent, tap: once }, typeof localStorage === "undefined" ? null : localStorage);
    try {
      const next = await post({ op: "send", kind, id, agent, sentence, tap: once });
      if (next.help) setHelp(next.help);
      else setView((old) => ({ ...old, ...next }));
      // The tap of this send. The one drawn before it knows no job yet.
      await refresh(once);
    } catch {
      setView((old) => ({ ...old, message: "The send did not finish. Your words are still here." }));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function decide(decision: "accept" | "reject") {
    if (!view.proposal) return;
    const warning = gate.read(edit);
    if (warning) {
      setRisk(warning);
      return;
    }
    const payload = { ...view.proposal.payload };
    if (typeof payload.after === "string") payload.after = edit;
    else if (typeof payload.description === "string") payload.description = edit;
    else if (Array.isArray(payload.checklist)) payload.checklist = [{ id: crypto.randomUUID(), text: edit.slice(0, 500), completed: false }];
    const next = await post({ op: "decide", kind, id, decision, proposal: view.proposal.id, seen: view.seen, payload });
    if (next.help) setHelp(next.help);
    else setView((old) => ({ ...old, ...next }));
    await refresh();
  }

  const state = view.state ? view.state : "";
  return (
    <section className="sendtask" aria-label="Give this item to an agent">
      {state ? <p className="state">{state}</p> : null}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        {button}
      </button>
      {open ? (
        <div className="sheet">
          <label htmlFor={`${field}-agent`}>Which agent</label>
          <select id={`${field}-agent`} value={agent} onChange={(event) => setAgent(event.target.value)}>
            <option value="">Choose an agent</option>
            {(view.agents ?? []).map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
          <label htmlFor={`${field}-sentence`}>What is wanted, in one sentence</label>
          <WritingArea id={`${field}-sentence`} value={sentence} maxLength={280} onChange={(event) => remember(event.target.value)} />
          <p>{seeLead}</p>
          <p className="plain">{view.sees ?? "Only this item."}</p>
          <p>{costLine}</p>
          {risk ? <Help hint={risk.hint} close={() => { gate.close(risk); setRisk(null); }} /> : null}
          {help && !risk ? (emergencyAnswer(help) ? <Help close={() => setHelp(undefined)} /> : <p role="alert"><AnswerText text={help} /></p>) : null}
          {view.message ? <output>{view.message}</output> : null}
          {view.changed ? <p className="plain">Now: {view.title} {view.words}</p> : null}
          <button type="button" onClick={() => { void send(); }} disabled={busy}>
            Send this sentence
          </button>
          {view.proposal?.status === "pending" ? (
            <div>
              <p>The result is a proposal. Nothing on this item changes until you accept.</p>
              <label htmlFor={`${field}-result`}>Change the result</label>
              <WritingArea id={`${field}-result`} className="plain" value={edit} onChange={(event) => setEdit(event.target.value)} />
              <p className="plain">{edit}</p>
              <button type="button" onClick={() => { void decide("accept"); }} disabled={!!view.changed}>Accept</button>
              <button type="button" onClick={() => { void decide("reject"); }}>Reject</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
