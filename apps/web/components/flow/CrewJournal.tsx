import { useCallback, useEffect, useRef, useState } from "react";
import { Button, To } from "./ui";
import "./areas/crew.css";

type Job = {
  id: string;
  sender?: string;
  worker: string;
  state: string;
  brief: { project?: string; goal: string; deliverable: string; cents: number };
  answer?: string;
};
type Board = {
  agents: { id: string; name: string }[];
  tasks: Job[];
  events: { seq: number; task?: string; at: string; actor?: string; action: string }[];
};
const stage: Record<string, string> = {
  review: "Review before sending",
  working: "In progress",
  waiting: "Waiting for another agent",
  return: "Review before sharing",
  completed: "Accepted",
  failed: "Time ran out",
  canceled: "Stopped",
};
const actions: Record<string, string> = {
  offer: "proposed this job",
  scheduled: "prepared a repeat",
  approve: "approved the brief",
  finish: "submitted a draft",
  release: "accepted the result",
  cancel: "stopped the job",
  expired: "closed the job at its deadline",
};

export function CrewJournal() {
  const [open, setOpen] = useState(false);
  return (
    <details className="crew" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Agent conversations by project</summary>
      {open && <History />}
    </details>
  );
}

function History() {
  const pending = useRef<AbortController | null>(null);
  const [board, setBoard] = useState<Board>();
  const [error, setError] = useState(false);
  const [project, select] = useState("");
  const load = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBoard(undefined);
    setError(false);
    try {
      const response = await fetch("/api/connect/agents", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: { "X-Tempo-Session": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ op: "crew", command: { op: "list" } }),
      });
      if (!response.ok) throw Error();
      const data: Board = await response.json();
      if (controller.signal.aborted) return;
      setBoard(data);
      select((old) => (data.tasks.some((job: Job) => job.brief.project === old) ? old : ""));
    } catch {
      if (!controller.signal.aborted) setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => pending.current?.abort();
  }, [load]);

  const jobs = board?.tasks.filter((job) => !project || job.brief.project === project) ?? [];
  const projects = new Set(board?.tasks.map((job) => job.brief.project).filter(Boolean));
  const actor = (id?: string) =>
    id ? (board?.agents.find((agent) => agent.id === id)?.name ?? "Disconnected agent") : "You";
  const reviews = jobs.filter(({ state }) => state === "review" || state === "return");
  return (
    <div className="stack">
      <div className="self-tools" style={{ marginTop: "0.75rem" }}>
        <To screen="agentMap">Open agent controls</To>
        <Button onClick={load}>Refresh history</Button>
      </div>
      {error && <p role="alert">Couldn’t load your conversations. Try refreshing history.</p>}
      {board && projects.size > 0 && (
        <label>
          Show project
          <select
            style={{ maxWidth: "100%", display: "block" }}
            value={project}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All projects</option>
            {Array.from(
              projects,
              (title) =>
                title && (
                  <option key={title} value={title}>
                    {title}
                  </option>
                ),
            )}
          </select>
        </label>
      )}
      <output style={{ fontSize: "1.125rem", lineHeight: 1.5 }}>
        {board
          ? jobs.length
            ? `${jobs.length} recent · ${reviews.length} awaiting your review`
            : "No recent conversations."
          : error
            ? ""
            : "Loading conversations…"}
      </output>
      {jobs.map(({ id, sender, worker, state, brief, answer }) => (
        <article
          key={id}
          aria-labelledby={"crew-" + id}
          style={{
            gridTemplateColumns: "minmax(0, 1fr)",
            borderTop: "1px solid var(--tp-line)",
            paddingBlock: "1rem",
            whiteSpace: "pre-wrap",
          }}
        >
          <h3 id={"crew-" + id} dir="auto">
            {brief.deliverable}
          </h3>
          <p>
            {brief.project && (
              <>
                <bdi>{brief.project}</bdi> ·{" "}
              </>
            )}
            {stage[state]} · {brief.cents}¢
          </p>
          <strong>
            <bdi>{actor(sender)}</bdi> to <bdi>{actor(worker)}</bdi>
          </strong>
          <p dir="auto">{brief.goal}</p>
          {answer && (
            <>
              <strong>
                <bdi>{actor(worker)}</bdi> · Unverified text
              </strong>
              <p dir="auto">{answer}</p>
            </>
          )}
          <ol aria-label="Recent activity">
            {board?.events
              .filter((event) => event.task === id)
              .reverse()
              .map(({ seq, at, action, actor: by }) => (
                <li key={seq}>
                  <time dateTime={at}>
                    {new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                  {" · "}
                  <bdi>
                    {action === "scheduled" || action === "expired" ? "Tempo" : actor(by)}
                  </bdi>{" "}
                  {actions[action] ?? action}
                </li>
              ))}
          </ol>
        </article>
      ))}
    </div>
  );
}
