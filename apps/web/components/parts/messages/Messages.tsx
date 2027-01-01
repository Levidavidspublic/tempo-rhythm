"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Button, To } from "@/components/flow/ui";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { channels, whatsapp, type CaptureBox, type Channel, type Inbox, type Thought } from "@/lib/parts/messages/contract";
import "./messages.css";

const names = { mail: "Mail", telegram: "Telegram" };

export default function Messages(box: CaptureBox) {
  const [open, show] = useState(false);
  return <section className="tempo-messages" aria-label="Messages">
    <Button aria-expanded={open} onClick={() => show(!open)}>Mail and Telegram</Button>
    {open && <Panel {...box} />}
  </section>;
}

function Panel({ owner, draft, edit, locked }: CaptureBox) {
  const [data, set] = useState<Inbox>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [channel, choose] = useState<Channel>();
  const [history, past] = useState(false);
  const [offset, page] = useState(0);
  const [last, remember] = useState<Thought>();
  const [undo, before] = useState<{ id: string; old: string; next: string }>();
  const [code, display] = useState<{ text: string; until: number }>();
  const gate = useHelpGate();

  async function load(op = "list", extra: Record<string, unknown> = {}, archived = history, start = offset) {
    wait(true);
    warn("");
    try {
      const response = await fetch("/api/parts/messages", {
        method: "POST", cache: "no-store",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op, owner, channel, history: archived, offset: start, ...extra }),
      });
      if ([401,403].includes(response.status)) {
        set(undefined);
        display(undefined);
        warn("Sign in with an approved account to see your messages.");
        return;
      }
      if (!response.ok) throw Error();
      const result: Inbox = await response.json();
      set(result);
      past(archived);
      page(start);
      if (op === "list" && code && !result.links.some(link => link.channel === channel)) warn("Still waiting. Send the line and check again.");
      if (result.code) display({ text: result.code, until: Date.now() + 600000 });
      if (op === "unlink" || result.links.some(link => link.channel === channel)) display(undefined);
      if (op === "archive" || op === "restore") remember(data?.items.find(i => i.id === extra.id));
    } catch {
      warn(op === "issue" ? "No code yet. Wait 30 seconds and try again." : "We couldn’t check your messages. Try again.");
    } finally { wait(false); }
  }
  const firstLoad = useEffectEvent(() => { void load(); });
  useEffect(() => { firstLoad(); }, []);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => {
      display(undefined);
      warn("That code has ended. You can get a new one.");
    }, Math.max(0, code.until - Date.now()));
    return () => clearTimeout(timer);
  }, [code]);

  const link = data?.links.find(l => l.channel === channel);
  const address = channel && data?.addresses[channel];
  return <div className="message-sheet" aria-busy={busy}>
    <h2>{channel ? names[channel] : history ? "Saved away" : "Incoming thoughts"}</h2>
    <output>{busy ? "Checking…" : error}</output>
    {!busy && error && <Button onClick={() => load()}>Try again</Button>}
    <fieldset disabled={busy}>
      {data && !channel && <>
        {!data.items.length && <p>{offset ? "That’s the last page." : history ? "Nothing saved away." : "Send a thought from a linked account. It will wait here."}</p>}
        {data.items.map(item => {
          const next = draft ? draft + "\n" + item.body : item.body;
          const warning = gate.read(next);
          return <article key={item.id}>
            <strong>{names[item.channel]}</strong>
            <p dir="auto">{item.body}</p>
            {warning ? <Help hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} /> :
              !history && (next.length > 20000 ? <p>Save what’s in the box first. This thought needs more room.</p> :
              !locked && (undo?.next !== draft || undo.id !== item.id) && <Button onClick={() => {
                before({ id: item.id, old: draft, next });
                edit(next);
              }}>Add to the box</Button>)}
            <Button className="text" onClick={() => load(history ? "restore" : "archive", { id: item.id })}>
              {history ? "Bring back" : "Save away"}
            </Button>
          </article>;
        })}
        {undo && draft === undo.next && !locked && <Button onClick={() => { edit(undo.old); before(undefined); }}>Undo adding</Button>}
        {last && <Button onClick={() => load(last.archived ? "archive" : "restore", { id: last.id })}>Undo move</Button>}
        <div className="message-row">
          {offset > 0 && <Button onClick={() => load("list", {}, history, offset - 10)}>Previous</Button>}
          {data.items.length === 10 && <Button onClick={() => load("list", {}, history, offset + 10)}>More</Button>}
          <Button onClick={() => load()}>Check messages</Button>
          <Button className="text" onClick={() => load("list", {}, !history, 0)}>{history ? "Incoming thoughts" : "Saved away"}</Button>
        </div>
        <h3>Where to connect</h3>
        <div className="message-row">{channels.map(c =>
          <Button key={c} onClick={() => choose(c)}>{names[c]}{data.links.some(l => l.channel === c) ? " · linked" : ""}</Button>)}</div>
        <p>{whatsapp.label} · {whatsapp.status}</p>
      </>}
      {data && channel && <>
        <p>{channel === "telegram" ? "Send a new plain text message. Edits aren’t saved."
          : "Send plain text. Tempo keeps the subject and the message together."}</p>
        {link ? <>
          <p>Linked to <bdi>{link.destination}</bdi></p>
          <p>Send copies here. Anyone with access to this account can read them.</p>
          {(["morning","reminders"] as const).map(key => <label key={key}>
            <input type="checkbox" checked={link[key]} onChange={() => load("settings", {
              expected: link.destination, morning: link.morning, reminders: link.reminders, [key]: !link[key],
            })} />
            {key === "morning" ? "Morning plan" : "Reminders"}
          </label>)}
          <p>Tempo follows your Inbox quiet hours and daily limit.</p>
          <div className="message-row"><To screen="notifications">Inbox settings</To>
            <Button onClick={() => load("unlink")}>Unlink</Button></div>
        </> : !address ? <p>This connection isn’t set up yet.</p> : code ? <>
          <p>Send this line alone to <bdi>{address}</bdi> from your own {channel === "mail" ? "mail" : "Telegram"} account.
            {channel === "mail" && " Leave the subject blank."}</p>
          <strong dir="ltr">TEMPO {code.text}</strong>
          <p>The code lasts 10 minutes. Keep it private.</p>
          <Button onClick={() => load()}>Check connection</Button>
          <Button className="text" onClick={() => load("unlink")}>Cancel code</Button>
        </> : <>
          <p>Keep thoughts in Tempo from your private account. Copies going out are off until you choose them.</p>
          <Button onClick={() => load("issue")}>Get a code</Button>
        </>}
        <Button className="text" onClick={() => { choose(undefined); display(undefined); warn(""); }}>Back to thoughts</Button>
      </>}
    </fieldset>
  </div>;
}
