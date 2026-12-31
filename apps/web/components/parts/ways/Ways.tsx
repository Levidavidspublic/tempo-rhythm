"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { HelpFirst } from "../../flow/JobTeam";
import { Button } from "../../flow/ui";
import { agentSetup, type Answer, type Command, keySetup, states, type View } from "../../../lib/parts/ways/contract";
import { claudeTrigger, companies, type Company, rules, type Wake, type Way, ways } from "../../../lib/parts/ways/rules";
import "./ways.css";

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

async function request(command: Command): Promise<Answer> {
  const response = await fetch("/api/ways", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(command),
  });
  if (response.status === 403) return { message: "Sign in with an approved account to change this." };
  if (!response.ok) throw Error();
  return response.json();
}

export default function Ways({ send = request }: { send?: typeof request }) {
  const [view, setView] = useState<View>();
  const [undo, remember] = useState<Command>();
  const [message, say] = useState("");
  const [busy, lock] = useState(true);
  const [simple, simplify] = useState(false);
  const [company, choose] = useState<Company>("anthropic");
  const [way, pick] = useState<Way>();
  const [wake, setWake] = useState<Wake>("none");
  const [remove, confirm] = useState(false);
  const [replace, consent] = useState(false);
  const generation = useRef(0);

  const run = useCallback(async (command: Command, previous?: View) => {
    const n = ++generation.current;
    lock(true);
    say("");
    try {
      const result = await send(command);
      if (n !== generation.current) return;
      if ("message" in result) return say(result.message);
      if (!Number.isInteger(result.version) || !Array.isArray(result.links)) throw Error();
      remember(previous && previous.wake === "none" ? previous.way && previous.company
        ? { op: "save", way: previous.way, company: previous.company, version: result.version, wake: "none" }
        : { op: "clear", version: result.version } : undefined);
      setView(result);
      if (result.company) choose(result.company);
      pick(undefined);
      setWake("none");
      confirm(false);
      consent(false);
      if (command.op !== "read") say(command.op === "clear" ? "Choice removed." : "Choice saved.");
    } catch {
      say("Tempo couldn’t check your choice. Try again.");
    } finally {
      if (generation.current === n) lock(false);
    }
  }, [send]);

  useEffect(() => { void run({ op: "read" }); return () => { generation.current++; }; }, [run]);
  function step(next?: Way) {
    pick(next);
    say("");
    consent(false);
    setWake("none");
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view || !way || busy) return;
    const data = new FormData(event.currentTarget);
    void run({ op: "save", version: view.version, company, way, wake,
      ...(wake === "none" ? {} : { link: String(data.get("link")), address: String(data.get("address")), secret: String(data.get("doneWhen")) }) }, view);
  }
  const rule = way && rules[company][way];
  const links = view?.links.filter(l => company === "anthropic" ? l.program === "Claude" :
    l.program !== "Claude" && (l.program !== "Codex" || company === "openai")) ?? [];
  const canWake = company !== "anthropic" || view?.claude;
  const setup = view?.way === "key" ? keySetup : agentSetup;
  return (
    <main className="bringWays" lang="en">
      <nav aria-label="AI settings">
        <a href="/settings">Settings</a>
        {view && !way && !remove && <Button disabled={busy} onClick={() => simplify(!simple)}>
          {simple ? "Show all ways" : "Simple mode"}
        </Button>}
      </nav>
      <h1 key={remove ? "remove" : simple ? "simple" : way ?? "choose"} ref={focusHeading} tabIndex={-1}>{remove ? "Remove this choice?" : way ? ways[way][0] : "Bring your AI"}</h1>
      <output>{busy ? "Checking your choice…" : message}</output>
      {!view && !busy && <Button className="lit" onClick={() => void run({ op: "read" })}>Try again</Button>}
      {view && (remove ? <>
        <p>This clears your choice and any wake-up secret. Your keys, agent and messages stay where they are.</p>
        <Button className="lit" disabled={busy} onClick={() => void run({ op: "clear", version: view.version }, view)}>Remove choice</Button>
        <Button disabled={busy} onClick={() => confirm(false)}>Keep it</Button>
      </> : simple ? <>
        <h2>Start with Tempo</h2>
        <p>Ask one question in Chat. No setup needed.</p>
        <strong>Included in Tempo</strong>
        <a className="lit" href="/chat">Open Chat</a>
      </> : way && rule ? <>
        <p><bdi>{companies[company]}</bdi> · {ways[way][2]}</p>
        <p>{rule.how}</p>
        {rule.allowed ? <HelpFirst goal="address">
          <form onSubmit={save} noValidate>
            <fieldset disabled={busy}>
              {way === "key" ? <p>Save your choice, then add your key in AI providers. Set a spending limit with the company first.</p> : <>
                <p>Only your agent reads its inbox. Give it just the access it needs. Agent features are on the $50 plan.</p>
                {!view.available ? <p>Agent setup isn’t available on this site yet. You can save your preference.</p> :
                  !links.length ? <a href={agentSetup}>Connect an agent first</a> : null}
                {!canWake && <p>{claudeTrigger.how}</p>}
                <label>When there’s work
                  <select value={wake} onChange={event => setWake(event.target.value as Wake)}>
                    <option value="none">My agent checks on its own</option>
                    {view.agentAccess && canWake && links.length > 0 && (company === "anthropic" ?
                      <option value="claude">Start a Claude scheduled task</option> :
                      <option value="webhook">Send a signed wake-up</option>)}
                  </select>
                </label>
                {wake !== "none" && <>
                  <p>We send a short alert without your task words. Up to 20 calls a day. Your agent may charge for each run.</p>
                  <label>Agent<select name="link">{links.map(l => <option key={l.id} value={l.id}>{l.program} · {l.id.slice(0,8)}</option>)}</select></label>
                  <label>{wake === "claude" ? "Fire URL from your scheduled task" : "Webhook address"}
                    <WritingInput type="url" name="address" autoComplete="off" dir="ltr" maxLength={300} />
                  </label>
                  <label>{wake === "claude" ? "API trigger token" : "Shared signing secret"}
                    <WritingInput type="password" name="doneWhen" autoComplete="new-password" dir="ltr" maxLength={4000} />
                  </label>
                  <p>Use at least 16 characters. Tempo encrypts this and won’t show it again.</p>
                </>}
              </>}
              {view.wake !== "none" && <label><input type="checkbox" checked={replace} onChange={e => consent(e.target.checked)} /> Delete the old wake-up secret when I save</label>}
              <Button type="submit" className="lit" disabled={view.wake !== "none" && !replace}>Save choice</Button>
            </fieldset>
          </form>
        </HelpFirst> : <>
          {company === "openai" && view.preview && <Button disabled={busy} onClick={() => void run({ op: "preview" })}>Preview ChatGPT sign-in</Button>}
          <Button className="lit" disabled={busy} onClick={() => step("key")}>Use a key instead</Button>
        </>}
        <Button disabled={busy} onClick={() => step()}>Back to choices</Button>
        {rule.url && <a href={rule.url} rel="noreferrer">Read the rules · {rule.checked}</a>}
      </> : <>
        {undo && <Button disabled={busy} onClick={() => void run(undo)}>Undo</Button>}
        {view.company && view.way && <section>
          <h2>Saved choice</h2>
          <p>{companies[view.company]} · {ways[view.way][0]}<br />{ways[view.way][2]}</p>
          {view.way === "message" && <p>{!view.agentAccess && view.wake !== "none" ? "Wake-ups paused. Check your plan." : view.status ? states[view.status] : view.wake === "none" ? "Your agent checks on its own." : "Wake-ups on for new work."}</p>}
          {view.way === "key" || view.available ? <a className="lit" href={setup}>{view.way === "key" ? "Manage keys" : "Open agent setup"}</a> : <p>Agent setup isn’t available here yet.</p>}
          {view.wake !== "none" && <Button disabled={busy} onClick={() => void run({ op: "read" })}>Check status</Button>}
          <Button disabled={busy} onClick={() => confirm(true)}>Remove choice</Button>
        </section>}
        <label><bdi>Which company?</bdi>
          <select disabled={busy} value={company} onChange={event => choose(event.target.value as Company)}>
            {Object.entries(companies).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {(Object.keys(ways) as Way[]).map(id => <button key={id} type="button" className="choice" disabled={busy} onClick={() => step(id)}>
          <strong>{ways[id][0]}</strong>
          <span>{ways[id][1]}</span>
          <span>{ways[id][2]}{!rules[company][id].allowed && " · Unavailable"}</span>
        </button>)}
        <a href="/chat">Use Chat · Included in Tempo</a>
      </>)}
    </main>
  );
}
