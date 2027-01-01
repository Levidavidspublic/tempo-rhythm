"use client";

import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "../../../components/coach-crisis/Help";
import { concern, emergencyAnswer } from "../../ai/crisis";
import { medicineWords } from "../../ai/dose";
import { TooLong } from "../../../components/flow/TooLong";
import { draftWords } from "./fields";

type Connection = { id: string; protocol: "mcp" | "a2a"; address: string; expires: string };
type Tool = { name: string; inputSchema?: unknown };
type Reply = { message?: string; answer?: string; connections?: Connection[]; tools?: Tool[];
  disconnected?: boolean; requestId?: string };
type Ask = (command: object) => Promise<Reply>;
const limit = 4000;
async function request(command: object, owner?: string, denied?: (help?: boolean) => void): Promise<Reply> {
  try {
    const response = await fetch("/api/ways", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-tempo-session": "1", ...(owner && { "x-tempo-owner": owner }) },
      body: JSON.stringify({ op: "bridge", command }),
    });
    if (response.ok) return await response.json();
    const help = (await response.json().catch(() => null))?.help;
    // The page starts again after this refusal, so it takes the help line over.
    if (response.status === 403) denied?.(typeof help === "string");
    if (typeof help === "string") return { message: help };
  } catch { /* keep the draft and receipt */ }
  return { message: "No confirmation yet. Check your connection." };
}

// Keep the same id after an uncertain response, including across a reload.
// An edit or a confirmed send starts a new request.
export function draftId(key: string, renew = false) {
  const id = crypto.randomUUID();
  try {
    const name = key + ":receipt";
    const known = sessionStorage.getItem(name);
    if (known && !renew) return known;
    sessionStorage.setItem(name, id);
  } catch { /* storage may be unavailable */ }
  return id;
}

function revealPhones(output: HTMLOutputElement | null) {
  output?.querySelector('a[href="tel:101"]')?.closest("p")?.scrollIntoView({ block: "center", behavior: "instant" });
}

function Conversation({ item, remove, ask }: { item: Connection; remove: () => void; ask: Ask }) {
  const mcp = item.protocol === "mcp";
  const key = "tempo:tasks:remote:" + item.id;
  const [draft, edit] = useState(() => {
    try { return sessionStorage.getItem(key) ?? (mcp ? "{}" : ""); } catch { return ""; }
  });
  const [tools, list] = useState<Tool[]>([]);
  const [name, select] = useState("");
  const [result, show] = useState("");
  const [busy, lock] = useState(false);
  const id = useRef("");
  const gate = useHelpGate();
  const warning = (mcp ? draftWords(draft) : [draft]).map(text => gate.read(text)).find(Boolean) ?? null;
  async function run(op: "disconnect" | "tools" | "ask" | "call") {
    let args: unknown;
    if (op === "call") {
      try { args = JSON.parse(draft); } catch { show("Enter the tool fields as JSON."); return; }
    }
    lock(true);
    show("");
    id.current ||= draftId(key);
    const reply = await ask({ op, id: item.id,
      ...(op === "ask" && { words: draft, requestId: id.current, acknowledged: concern(draft) === "maybe" || undefined }),
      ...(op === "call" && { name, arguments: args }) });
    lock(false);
    if (reply.disconnected) return remove();
    if (reply.tools) {
      list(reply.tools);
      select(reply.tools[0]?.name ?? "");
      if (!reply.tools.length) show("This connection offers no tools.");
    }
    if (op === "ask" && reply.requestId !== id.current && reply.answer) return;
    if (reply.answer || reply.message) show(reply.answer ?? reply.message ?? "");
  }
  const emergency = !busy && emergencyAnswer(result);
  return <article>
    <h3>{item.protocol.toUpperCase()} · <bdi>{item.address}</bdi></h3>
    <p>Ends {new Date(item.expires).toLocaleDateString()}</p>
    {mcp && <button disabled={busy} type="button" onClick={() => void run("tools")}>List tools</button>}
    {mcp && tools.length > 0 && <>
      <label>Tool<select disabled={busy} value={name} onChange={e => select(e.target.value)}>
        {tools.map(t => <option key={t.name}>{t.name}</option>)}
      </select></label>
      <details><summary>Tool fields</summary>
        <code>{JSON.stringify(tools.find(t => t.name === name)?.inputSchema)}</code>
      </details>
    </>}
    <label>{mcp ? "Fields to send (JSON)" : "Your message"}
      <WritingArea disabled={busy} value={draft} onChange={e => {
        const value = e.target.value;
        gate.reset();
        edit(value);
        show("");
        id.current = draftId(key, true);
        try { sessionStorage.setItem(key, value); } catch { /* still editable in memory */ }
      }} />
    </label>
    {warning && <Help hint={mcp ? undefined : warning.hint} close={!mcp && warning.hint ? () => gate.close(warning) : undefined} typing />}
    <TooLong text={draft} limit={limit} />
    <button type="button" disabled={busy || !!warning || draft.length > limit || !draft.trim() || (mcp && !name)}
      onClick={() => void run(mcp ? "call" : "ask")}>{mcp ? "Run tool" : "Ask agent"}</button>
    <button type="button" disabled={busy} onClick={() => void run("disconnect")}>Disconnect</button>
    <output ref={emergency ? revealPhones : undefined} style={{ whiteSpace: "pre-wrap" }}>
      {busy ? "Checking…" : emergency ? <Help /> : <><AnswerText text={result} /><ReplyHelp text={medicineWords(result)} /></>}
    </output>
  </article>;
}

/** `owner`: the person this page was opened for. `denied`: somebody else, or nobody, is signed in now. */
export default function RemoteTools({ owner, denied }: { owner?: string; denied?: (help?: boolean) => void }) {
  const ask = useCallback<Ask>(command => request(command, owner, denied), [owner, denied]);
  const [items, list] = useState<Connection[]>([]);
  const [notice, show] = useState("");
  const [busy, lock] = useState(true);
  useEffect(() => {
    let current = true;
    void ask({ op: "connections" }).then(reply => {
      if (!current) return;
      list(reply.connections ?? []);
      show(reply.message ?? "");
      lock(false);
    });
    return () => { current = false; };
  }, [ask]);
  const emergency = emergencyAnswer(notice);
  return <section>
    <h2>Outside tools and agents</h2>
    <p>Connect a public endpoint that needs no password. Only send fields you want to share.</p>
    <form onSubmit={async e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      lock(true);
      const reply = await ask({ op: "connect", protocol: data.get("protocol"), address: data.get("address"),
        expires: new Date(data.get("end") + "T23:59:59").toISOString() });
      const next = await ask({ op: "connections" });
      if (next.connections) list(next.connections);
      show(reply.message ?? next.message ?? "Connected.");
      lock(false);
    }}>
      <label>Type<select name="protocol"><option value="mcp">MCP tool</option><option value="a2a">A2A agent</option></select></label>
      <label>Full HTTPS endpoint<WritingInput name="address" type="url" maxLength={300} required /></label>
      <label>End date<input name="end" type="date" required /></label>
      <button type="submit" disabled={busy}>Connect</button>
      <output ref={emergency ? revealPhones : undefined}>{emergency ? <Help /> : notice}</output>
    </form>
    {items.map(item => <Conversation key={item.id} item={item} ask={ask}
      remove={() => { list(rows => rows.filter(row => row.id !== item.id)); show("Disconnected."); }} />)}
  </section>;
}
