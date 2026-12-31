"use client";

import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useEffect, useRef, useState } from "react";
import { AnswerText, Help, useHelpGate } from "../../../components/coach-crisis/Help";
import { concern, emergencyAnswer } from "../../ai/crisis";
import { medicineWords } from "../../ai/dose";

type Connection = { id: string; protocol: "mcp" | "a2a"; address: string; expires: string };
type Tool = { name: string; inputSchema?: unknown };
type Reply = { message?: string; answer?: string; connections?: Connection[]; tools?: Tool[];
  disconnected?: boolean; requestId?: string };
async function request(command: object): Promise<Reply> {
  try {
    const response = await fetch("/api/ways", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ op: "bridge", command }),
    });
    if (response.ok) return await response.json();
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

function Conversation({ item, remove }: { item: Connection; remove: () => void }) {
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
  const warning = gate.read(draft);
  async function run(op: "disconnect" | "tools" | "ask" | "call") {
    let args: unknown;
    if (op === "call") {
      try { args = JSON.parse(draft); } catch { show("Enter the tool fields as JSON."); return; }
    }
    lock(true);
    show("");
    id.current ||= draftId(key);
    const reply = await request({ op, id: item.id,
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
      <WritingArea disabled={busy} value={draft} maxLength={4000} onChange={e => {
        const value = e.target.value;
        gate.reset();
        edit(value);
        show("");
        id.current = draftId(key, true);
        try { sessionStorage.setItem(key, value); } catch { /* still editable in memory */ }
      }} />
    </label>
    {warning && <Help hint={mcp ? undefined : warning.hint} close={!mcp && warning.hint ? () => gate.close(warning) : undefined} typing />}
    <button type="button" disabled={busy || !!warning || !draft.trim() || (mcp && !name)}
      onClick={() => void run(mcp ? "call" : "ask")}>{mcp ? "Run tool" : "Ask agent"}</button>
    <button type="button" disabled={busy} onClick={() => void run("disconnect")}>Disconnect</button>
    <output style={{ whiteSpace: "pre-wrap" }}>
      {busy ? "Checking…" : emergencyAnswer(result) ? <Help /> : <AnswerText text={medicineWords(result)} />}
    </output>
  </article>;
}

export default function RemoteTools() {
  const [items, list] = useState<Connection[]>([]);
  const [notice, show] = useState("");
  const [busy, lock] = useState(true);
  useEffect(() => {
    let current = true;
    void request({ op: "connections" }).then(reply => {
      if (!current) return;
      list(reply.connections ?? []);
      show(reply.message ?? "");
      lock(false);
    });
    return () => { current = false; };
  }, []);
  return <section>
    <h2>Outside tools and agents</h2>
    <p>Connect a public endpoint that needs no password. Only send fields you want to share.</p>
    <form onSubmit={async e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      lock(true);
      const reply = await request({ op: "connect", protocol: data.get("protocol"), address: data.get("address"),
        expires: new Date(data.get("end") + "T23:59:59").toISOString() });
      const next = await request({ op: "connections" });
      if (next.connections) list(next.connections);
      show(reply.message ?? next.message ?? "Connected.");
      lock(false);
    }}>
      <label>Type<select name="protocol"><option value="mcp">MCP tool</option><option value="a2a">A2A agent</option></select></label>
      <label>Full HTTPS endpoint<WritingInput name="address" type="url" maxLength={300} required /></label>
      <label>End date<input name="end" type="date" required /></label>
      <button type="submit" disabled={busy}>Connect</button>
      <output>{notice}</output>
    </form>
    {items.map(item => <Conversation key={item.id} item={item}
      remove={() => { list(rows => rows.filter(row => row.id !== item.id)); show("Disconnected."); }} />)}
  </section>;
}
