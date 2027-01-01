"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerText } from "@/components/coach-crisis/Help";
import { HelpFirst } from "@/components/flow/HelpFirst";
import { Area, Button, useFlow } from "@/components/flow/ui";
import { Card } from "@/components/ui/card";
import { reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { type Answer, type List, payment, preview, type RequestCard } from "@/lib/parts/agent-yes/request";

const when = (value: string) => new Date(value).toLocaleString(undefined, {
  day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});

function cost({ cents, kind }: RequestCard) {
  if (cents === 0) return "No extra cost";
  if (typeof cents === "number") return "Up to $" + (cents / 100).toFixed(2);
  return kind === "step" ? "Uses your AI allowance" : "Cost unknown";
}

function stored(key: string) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function Review({ card, busy, answer }: {
  card: RequestCard;
  busy: boolean;
  answer: (yes: boolean, edit?: string) => Promise<boolean>;
}) {
  const { uid, go } = useFlow();
  const { label, words, editable } = preview(card);
  const key = "tempo:tasks:approval:" + uid + ":" + card.stamp;
  const [draft, write] = useState(() => stored(key));
  const [editing, change] = useState(draft !== null);
  const [expired, end] = useState(() => Date.parse(card.until) <= Date.now());
  useEffect(() => {
    const timer = setTimeout(() => end(true), Math.max(0, Date.parse(card.until) - Date.now()));
    return () => clearTimeout(timer);
  }, [card.until]);

  function keep(value: string | null) {
    write(value);
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch { /* The open field still has the draft. */ }
  }

  async function send(yes: boolean) {
    if (await answer(yes, yes && draft !== null && draft !== words ? draft : undefined)) keep(null);
  }

  return (
    <article className="grid min-w-0 gap-3" aria-busy={busy}>
      <div>
        <p className="quiet"><bdi>{card.who}</bdi> · Asked {when(card.since)}</p>
        <h3><bdi>{card.what}</bdi> → <bdi>{card.target}</bdi></h3>
        <p>{cost(card)} · Until {when(card.until)}</p>
      </div>
      {card.detail && card.detail !== "{}" && (
        <p className="whitespace-pre-wrap" dir="auto"><AnswerText text={card.detail} /></p>
      )}
      {label && <strong dir="auto">{label}</strong>}
      {editing ? (
        <HelpFirst as="div" goal={draft ?? words} limits={[card.limit ?? undefined]}>
          <form className="grid min-w-0 gap-2" onSubmit={event => {
            event.preventDefault();
            change(false);
          }}>
            <Area label="Change the words" value={draft ?? words} onChange={event => keep(event.target.value)} />
            <div className="line">
              <Button type="submit" disabled={!(draft ?? words).trim()}>Review changes</Button>
              <Button onClick={() => { keep(null); change(false); }}>Discard changes</Button>
            </div>
          </form>
        </HelpFirst>
      ) : (
        <>
          <div className="whitespace-pre-wrap rounded-md bg-muted p-3" dir="auto">
            <AnswerText text={draft ?? words} />
          </div>
          {draft !== null && draft !== words && <p>These are your changes. Nothing has been sent yet.</p>}
        </>
      )}
      {expired ? <output>This request ended. Nothing more to do.</output> : !editing && (
        <>
          {payment(card) && <p>There’s no confirmed spending limit. Ask for a new request with a fixed price.</p>}
          <div className="line">
            {!payment(card) && <Button className="primary" disabled={busy} onClick={() => void send(true)}>Yes</Button>}
            <Button disabled={busy} onClick={() => void send(false)}>No</Button>
            {editable && !payment(card) && <Button disabled={busy} onClick={() => change(true)}>Change</Button>}
            {card.kind === "step" && <Button disabled={busy} onClick={() => go("jobs", card.id)}>Change plan in Jobs</Button>}
          </div>
        </>
      )}
    </article>
  );
}

export default function Requests({ stopping = false }: { stopping?: boolean }) {
  const { uid } = useFlow();
  const [items, show] = useState<RequestCard[]>();
  const [selected, select] = useState("");
  const [message, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [available, allow] = useState(true);
  const generation = useRef(0);
  const lock = useRef(0);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const out = await callFlow<List>("updates", "agent_yes", { uid, decision: "list" });
      if (mine !== generation.current) return;
      if (out.uid !== uid || !Array.isArray(out.items)) throw Error();
      show(out.items);
      allow(out.access);
      setLost(false);
    } catch {
      if (mine !== generation.current) return;
      show(undefined);
      setLost(true);
    }
  }, [uid]);

  useEffect(() => {
    if (stopping) {
      show(undefined);
      say("");
      return;
    }
    if (busy) return;
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("tempo:request-added", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      generation.current++;
      document.removeEventListener("visibilitychange", refresh);
      document.removeEventListener("tempo:request-added", refresh);
      clearInterval(timer);
    };
  }, [load, stopping, busy]);

  async function answer(card: RequestCard, yes: boolean, edit?: string) {
    if (performance.now() < lock.current || stopping) return false;
    lock.current = Infinity;
    generation.current++;
    setBusy(true);
    say("Checking…");
    try {
      const { id, kind, stamp } = card;
      const out = await callFlow<Answer>("updates", "agent_yes", { uid, id, kind, stamp, decision: yes ? "yes" : "no", edit });
      if (out.uid !== uid) throw Error();
      if (out.help) {
        say(out.help);
        return false;
      }
      if (!out.ok) throw Error();
      say(yes ? "Approved once." : "Declined.");
      show(before => before?.filter(item => item.stamp !== card.stamp));
      return true;
    } catch (error) {
      say(reason(error) === "stale"
        ? "That request changed or ended. Check what’s waiting now."
        : "No confirmation yet. Check the original request before trying again.");
      return false;
    } finally {
      lock.current = performance.now() + 450;
      setBusy(false);
    }
  }

  if (!available || stopping) return null;
  const current = items?.find(item => item.stamp === selected) ?? items?.[0];
  const rest = items?.filter(item => item !== current);
  return (
    <Card asChild className="min-w-0 gap-3 px-5 [overflow-wrap:anywhere]">
      <section aria-label="Agent requests">
        <h2>Waiting for your yes{items?.length ? " · " + items.length : ""}</h2>
        {message && <output><AnswerText text={message} /></output>}
        {lost ? <Button onClick={load}>Try loading requests again</Button> : !items ? (
          <p>Checking requests…</p>
        ) : !current ? <p>Nothing needs your approval.</p> : (
          <Review key={current.stamp} card={current} busy={busy} answer={(yes, edit) => answer(current, yes, edit)} />
        )}
        {!!rest?.length && (
          <details>
            <summary>{rest.length} more</summary>
            <ul className="grid gap-2">
              {rest.map(item => (
                <li key={item.stamp}>
                  <Button className="h-auto whitespace-normal" disabled={busy}
                    onClick={() => select(item.stamp)}>
                    <bdi>{item.who}</bdi> · <bdi>{item.what}</bdi>
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </Card>
  );
}
