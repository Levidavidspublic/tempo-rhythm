"use client";

import { useEffect, useRef, useState } from "react";
import { conversationRoute, emergencyAnswer } from "../../../lib/ai/crisis";
import { coach, pick, task, type Agent } from "../../../lib/parts/agent-box/pick";
import { writeDraft } from "../../../lib/parts/sendtask/words";
import { AnswerText, Help, useHelpGate } from "../../coach-crisis/Help";
import { Area, Button, useFlow, type View } from "../../flow/ui";

type Draft = {
  text: string;
  tap: string;
  id: string;
  selected?: string;
  hint?: string;
  created?: boolean;
  result?: "task" | "review";
  chat?: string;
};
const fresh = (text = ""): Draft => ({ text, tap: crypto.randomUUID(), id: crypto.randomUUID() });
const crew = process.env.NEXT_PUBLIC_TEMPO_CREW === "1" &&
  process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK === "1" && process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES === "1";

async function post(body: object, url = "/api/flow/sendtask") {
  const response = await fetch(url, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(url === "/api/chat" ? 120000 : 30000),
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
  const out = await response.json();
  if (!response.ok && !out.help && out.code !== "budget") throw Error();
  return out;
}

export default function Box() {
  const view = useFlow();
  if (!view.uid || view.account.access?.isAgent || !(view.mock || view.account.premium || view.account.access?.paid)) return null;
  return <Request key={view.uid + view.mock} view={view} />;
}

function Request({ view }: { view: View }) {
  const { uid, mock } = view;
  const key = "tempo:tasks:agent-box:" + uid + ":" + mock;
  const [draft, setDraft] = useState<Draft>();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, load] = useState(crew && !mock);
  const [changing, change] = useState(false);
  const [busy, wait] = useState(false);
  const [warning, warn] = useState("");
  const [storage, lost] = useState(false);
  const lock = useRef(false);
  const gate = useHelpGate();

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      setDraft(typeof saved?.text === "string" ? saved : fresh());
    } catch {
      lost(true);
      setDraft(fresh());
    }
    if (!crew || mock) return;
    let live = true;
    void post({ op: "choices", uid }).then(out => {
      if (live && out.uid === uid && Array.isArray(out.agents)) setAgents(out.agents);
    }).catch(() => { if (live) warn("Couldn’t check your agents. Your words stay here."); })
      .finally(() => { if (live) load(false); });
    return () => { live = false; };
  }, [key, mock, uid]);

  function keep(next: Draft) {
    setDraft(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      lost(false);
    } catch { lost(true); }
  }

  if (!draft) return null;
  const { text, tap, id, selected, hint } = draft;
  const risk = gate.read(text);
  const advice = !risk && text ? conversationRoute(text, []).own : undefined;
  const { choices, reason, ask } = pick(text, agents, hint);
  const chosen = choices.find(a => a.id === selected) ?? choices[0];
  const choosing = ask && !selected && crew && !mock;
  const saving = chosen.id === task.id;
  const coaching = chosen.id === coach.id;
  const blocked = coaching && (mock || hint === "budget");
  const label = choosing ? "Ask Coach to choose" : saving || blocked ? task.name : coaching ? "Ask Coach" : "Send for approval";

  async function submit(current: Draft) {
    if (loading || risk || advice || !text.trim() || text.length > 2000 || lock.current) return;
    lock.current = true;
    wait(true);
    warn("");
    change(false);
    try {
      if (choosing) {
        // A lost response must not trigger another model choice on reload.
        keep({ ...current, hint: "unavailable" });
        const out = await post({ op: "suggest", sentence: text, uid });
        if (out.help) return warn(out.help);
        keep({ ...current, hint: out.hint || "unavailable" });
      } else if (coaching && !blocked) {
        const out = await post({
          op: "ask", turn: tap, text, history: [], chatId: null, intensity: "fast", cards: true,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }, "/api/chat");
        if (out.code === "budget") return keep({ ...current, hint: "budget", selected: coach.id });
        if (out.help || emergencyAnswer(out.text ?? "")) return warn(out.help || out.text);
        if (!out.saved || !out.chatId) throw Error();
        keep({ ...fresh(), chat: out.chatId });
      } else {
        if (!current.created) {
          const title = Array.from(text.trim().split("\n")[0]).slice(0, 100).join("");
          await view.create("tasks", {
            title, ...(title !== text && { description: text }), priority: "medium", status: "todo",
          }, id);
          keep({ ...current, created: true });
        }
        if (!saving && !blocked) {
          const agent = chosen.id;
          const out = await post({ op: "review", uid, kind: "task", id, tap, agent, sentence: text });
          if (out.help) return warn(out.help);
          if (!out.crew) throw Error();
          try {
            writeDraft("task", id, { sentence: "", agent, tap }, localStorage);
          } catch { lost(true); }
          document.dispatchEvent(new Event("tempo:request-added"));
        }
        keep({ ...fresh(), id, result: saving || blocked ? "task" : "review" });
      }
    } catch {
      warn("Couldn’t confirm delivery. Your words are still here.");
    } finally {
      wait(false);
      lock.current = false;
    }
  }

  return <section className="stack" data-help-first="" aria-label="New request">
    <Area label="What do you want done?" rows={2} value={text} readOnly={busy}
      onChange={event => { keep(fresh(event.target.value)); change(false); warn(""); }} />
    {risk ? <Help typing line={risk.line} hint={risk.hint} close={risk.hint ? () => gate.close(risk) : undefined} /> :
      advice ? <AnswerText text={advice} /> :
      text.length > 2000 ? <output>Shorten this to 2,000 characters. Your words are still here.</output> :
      loading ? <output>Checking your agents…</output> : text.trim() && <>
        <div aria-live="polite">
          {saving ? choices.length === 1 ? reason : "You’ll do this." :
            <><bdi>{chosen.name}</bdi> · {selected && hint !== "budget" ? "your choice" : reason}.</>}
          {choices.length > 1 && <Button className="link" disabled={busy} aria-expanded={changing}
            onClick={() => change(!changing)}>Change</Button>}
        </div>
        {changing && <div className="line">{choices.map(a =>
          <Button key={a.id} onClick={() => { keep({ ...draft, selected: a.id }); change(false); }}>
            <bdi>{a.name}</bdi>
          </Button>)}</div>}
        {hint === "unavailable" && !busy && <small>Coach couldn’t check the match. You can choose instead.</small>}
        {choosing && <small>One suggestion uses Coach’s budget. You confirm the choice.</small>}
        {coaching && mock && <small>Coach is unavailable in practice.</small>}
        {!coaching && !saving && <small>Save a task and queue its words for your yes. Cost limit is 0 cents.</small>}
        <Button className="primary" disabled={busy} onClick={() => void submit(draft)}>{busy ? "Working…" : label}</Button>
      </>}
    {storage && <output>This browser can’t keep your words through a reload.</output>}
    {warning && (emergencyAnswer(warning) ? <Help line={warning} /> : <output><AnswerText text={warning} /></output>)}
    {draft.chat && <a href={"/coach#box/" + draft.chat}>Open Coach’s answer</a>}
    {draft.result && <div>
      {draft.result === "review" && <p>Waiting for your yes in Agent requests. The result will be on the task.</p>}
      <Button className="link" onClick={() => view.go("tasks", id)}>Open task</Button>
    </div>}
  </section>;
}
