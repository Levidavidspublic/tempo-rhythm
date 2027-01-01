import { useState } from "react";
import { Button } from "./ui";

// Adapted from OpenMan's plan.updated, updatePlan and kindOf. See THIRD-PARTY-NOTICES.md.
export type Step = { id: string; task: string; title: string; status: string; since: number };
export function planUpdate(previous: Step[], incoming: Step[]) {
  const byId = new Map(incoming.map(step => [step.id, step]));
  const steps = [...byId.values()];
  return { type: "plan.updated" as const, steps: JSON.stringify(previous) === JSON.stringify(steps) ? previous : steps };
}

function kindOf(name: string) {
  if (name === "deck.json") return "slides";
  if (/\.chart\.json$/i.test(name)) return "chart";
  if (/\.md(x|own)?$/i.test(name)) return "markdown";
  if (/\.(csv|tsv)$/i.test(name)) return "table";
  return "text";
}

export function Steps({ steps, file }: { steps: Step[]; file?: string }) {
  return <>
    {steps.length > 0 && <ol>{steps.map(step =>
      <li key={step.id}>{step.title} · {step.status} · {new Date(step.since).toLocaleTimeString("en")}</li>
    )}</ol>}
    {file && <details>
      <summary>Source file · {kindOf(file.split("\n")[0])}</summary>
      <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{file}</p>
    </details>}
  </>;
}

export function Morning({ next, busy, active, primary, readers, act }: {
  next?: string; busy: boolean; active: boolean; primary: boolean; readers: string[];
  act: (command: object) => Promise<void>;
}) {
  const [time, choose] = useState("08:00");
  const [journal, include] = useState(true);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <section className="stack" aria-label="Morning catch-up">
    <h3>Morning catch-up</h3>
    <p>Read tasks, today’s calendar and the jobs journal. Pick up to four priorities and draft replies for review.</p>
    {readers.length > 0 && <p>Ask for updates from {readers.join(", ")}. Each receives only the request.</p>}
    <div className="self-tools">
      <Button className={primary ? "primary" : ""} disabled={busy || active}
        onClick={() => act({ op: "morning", zone, journal })}>
        {active ? "Reading sources…" : "Start catch-up"}
      </Button>
      <label style={{ fontSize: "1.125rem" }}><input type="checkbox" checked={journal} onChange={e => include(e.target.checked)} /> Include journal this time</label>
    </div>
    <details>
      <summary>{next ? "Next catch-up · " + new Date(next).toLocaleString("en") : "Run every morning"}</summary>
      <p>Daily runs use all three Tempo sources and the outside agents connected when you set the time. Set the time again to update the list.</p>
      <div className="self-tools">
        <label style={{ fontSize: "1.125rem" }}>Time in {zone} <input type="time" value={time} onChange={e => choose(e.target.value)} /></label>
        <Button disabled={busy || !time} onClick={() => act({ op: "schedule", time, zone })}>Set daily time</Button>
        {next && <Button disabled={busy} onClick={() => act({ op: "unschedule" })}>Stop daily catch-up</Button>}
      </div>
    </details>
    <details>
      <summary>Permissions and limits</summary>
      <p>Read selected sources only. Writing a page needs approval. Sending and deleting require a fresh decision and are disabled here. Spending is off.</p>
      <p>30 minutes per run. Up to 8 outside readers, 3 minutes to reply and 32 task requests. Stop all jobs and repeats to cancel scheduled work too.</p>
    </details>
  </section>;
}
