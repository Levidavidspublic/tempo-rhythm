"use client";

import { useState } from "react";
import { Help } from "@/components/coach-crisis/Help";
import { WritingInput } from "@/components/coach-crisis/WritingField";
import { concern } from "../../ai/crisis";

type Key = {
  id: string; name: string; created: string; seen: string | null;
  rights: string[]; address: string | null; withdrawn: boolean;
};
type Props = {
  owner: string; link: string; rights: string[]; event?: string;
  denied: (help?: boolean) => void;
};
const labels: Record<string, string> = {
  read: "Read tasks", change: "Add tasks", propose: "Suggest tasks",
  read_pages: "Read ordinary pages", add_page: "Add pages",
};

export default function AgentKeys({ owner, link, rights, event, denied }: Props) {
  const [keys, list] = useState<Key[]>([]);
  const [enabled, allow] = useState(false);
  const [secret, reveal] = useState<{ id: string; token: string }>();
  const [notice, show] = useState("");
  const [busy, lock] = useState(false);
  const [help, warn] = useState(false);
  const draft = "tempo:tasks:agent-draft:" + link + ":key";
  const [name, rename] = useState(() => {
    try { return sessionStorage.getItem(draft) ?? ""; } catch { return ""; }
  });
  const [address, edit] = useState("");
  const danger = concern(name) !== null || concern(address) !== null;
  function saveName(value: string) {
    rename(value);
    try { sessionStorage.setItem(draft, value); } catch { /* keep it in the form */ }
  }
  async function ask(op: string, fields: object = {}) {
    const res = await fetch("/api/agent-link/owner", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-tempo-session": "1", "x-tempo-owner": owner,
        "x-tempo-keys": "1" },
      body: JSON.stringify({ op, link, ...fields }),
    });
    const data = await res.json();
    if (res.status === 403) denied(!!data.help);
    if (data.help) warn(true);
    if (!res.ok) throw Error(res.status === 409 ? "Already sent, sending or no longer waiting." :
      "No confirmation. Check the key list and the address before trying again.");
    return data;
  }
  async function run(op: string, fields: object = {}) {
    lock(true);
    show("");
    warn(false);
    try {
      if (op !== "list") {
        const result = await ask(op, fields);
        if (op === "make") {
          reveal(result);
          saveName("");
          edit("");
        } else if (op === "notify") show("Agent notified.");
        else show("Key withdrawn.");
      }
      const data = await ask("list");
      list(data.keys);
      allow(data.enabled);
    } catch (error) {
      show(error instanceof Error ? error.message : "Check the connection.");
    } finally { lock(false); }
  }
  return <details onToggle={e => {
    if (e.currentTarget.open) void run("list");
    else reveal(undefined);
  }}>
    <summary>Agent keys · MCP and webhooks</summary>
    {enabled ? <form onSubmit={e => {
      e.preventDefault();
      if (danger) return;
      const form = new FormData(e.currentTarget);
      void run("make", { name, address: address || undefined, rights: form.getAll("right") });
    }}>
      <label>Key name<WritingInput required value={name} onChange={e => saveName(e.target.value)} /></label>
      <label>Optional HTTPS webhook address<WritingInput type="url" autoComplete="off" value={address}
        onChange={e => edit(e.target.value)} /></label>
      <p>Use a public address without credentials. Each key gets this agent’s assigned work.</p>
      {rights.map(right => <label key={right}>
        <input type="checkbox" name="right" value={right} /> {labels[right]}
      </label>)}
      <button type="submit" disabled={busy || !!secret || danger}>Make key</button>
    </form> : !busy && <p>New keys require Pro.</p>}
    {(help || danger) && <Help />}
    {secret && <div>
      <p>Copy once into your agent’s bearer token setting. Keep it private.</p>
      <code style={{ overflowWrap: "anywhere" }}>{secret.token}</code>
      <button type="button" onClick={() => reveal(undefined)}>Hide key</button>
    </div>}
    <output>{notice}</output>
    <details>
      <summary>Webhook setup</summary>
      <p>Use the MCP and A2A addresses above with this bearer key. For A2A use a unique UUID as
        message.messageId. Sign the UTF-8 body with HMAC-SHA256 using the raw SHA256 of the entire key.
        Set X-Agent-Time to Unix milliseconds and X-Agent-Signature to lowercase hex over
        {" "}in.TIME.BODY within five minutes.</p>
      <p>Notify sends an inbox alert signed with out.TIME.BODY. Save the event UUID from
        Idempotency-Key before acting. A failed delivery may arrive twice. Return 2xx for duplicates.</p>
    </details>
    <button type="button" disabled={busy} onClick={() => run("list")}>Refresh keys</button>
    {keys.map(key => <article key={key.id}>
      <strong>{key.name}</strong> · {key.withdrawn ? "Withdrawn" : "Active"}
      <p>Made {new Date(key.created).toLocaleString()} · Last used {key.seen ?
        new Date(key.seen).toLocaleString() : "Never"}</p>
      <p>{["Assigned work", ...key.rights.map(right => labels[right])].join(" · ")}</p>
      {key.address && <p>{key.address}</p>}
      {!key.withdrawn && <>
        {key.address && event && enabled && <button type="button" disabled={busy}
          onClick={() => run("notify", { key: key.id, event })}>Notify agent</button>}
        <button type="button" onClick={() => {
          if (secret?.id === key.id) reveal(undefined);
          void run("withdraw", { key: key.id });
        }}>Withdraw key</button>
      </>}
    </article>)}
  </details>;
}
