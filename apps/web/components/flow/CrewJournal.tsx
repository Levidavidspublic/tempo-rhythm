import { useCallback, useEffect, useRef, useState } from "react";
import { Button, To } from "./ui";
import "./areas/crew.css";

type Job = {
  id: string;
  sender?: string;
  worker: string;
  state: string;
  brief: { project?: string; goal: string; deliverable: string; cents: number; instructions?: string; file?: string; daily?: boolean };
  created?: string;
  due?: string;
  parentTitle?: string;
  answer?: string;
};
type Board = {
  before?: string;
  agents: { id: string; name: string; delegate?: boolean }[];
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

function Stamp({ at }: { at: string }) {
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
    </time>
  );
}

function History() {
  const pending = useRef<AbortController | null>(null);
  const [board, setBoard] = useState<Board>();
  const [error, setError] = useState(false);
  const [project, select] = useState("");
  const [phase, filter] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const status = useRef<HTMLOutputElement>(null);
  const load = useCallback(async (trail: string[] = [], restrict?: string, focus = false) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBoard(undefined);
    setError(false);
    setConfirm("");
    setNotice("");
    if (focus) status.current?.focus();
    async function send(command: object) {
      const response = await fetch("/api/connect/agents", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          "X-Tempo-Session": "1",
          "X-Tempo-Journal": "1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ op: "crew", command }),
      });
      if (!response.ok) throw Error();
      return response.json();
    }
    try {
      if (restrict) {
        const result = await send({ op: "restrict", id: restrict });
        if (controller.signal.aborted) return;
        if (!result.restricted) throw Error();
        setNotice("Handoff permission removed. Existing jobs are unchanged.");
      }
      const data: Board = await send({ op: "list", before: trail.at(-1) });
      if (controller.signal.aborted) return;
      setBoard(data);
      setPages(trail);
      select((old) => (data.tasks.some((job: Job) => job.brief.project === old) ? old : ""));
    } catch {
      if (!controller.signal.aborted) setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => pending.current?.abort();
  }, [load]);

  const jobs = board?.tasks.filter((job) =>
    (!project || job.brief.project === project) && (!phase || job.state === phase)
  ) ?? [];
  const delegates = board?.agents.filter((agent) => agent.delegate) ?? [];
  const projects = new Set(board?.tasks.map((job) => job.brief.project).filter(Boolean));
  const actor = (id?: string) =>
    id ? (board?.agents.find((agent) => agent.id === id)?.name ?? "Disconnected agent") : "You";
  const reviews = jobs.filter(({ state }) => state === "review" || state === "return");
  return (
    <div className="stack">
      <div className="self-tools" style={{ marginTop: "0.75rem" }}>
        <To screen="agentMap">Open agent controls</To>
        <Button onClick={() => load()}>Refresh history</Button>
      </div>
      {error && <p role="alert">Couldn’t load your conversations. Try refreshing history. Check permissions before retrying a change.</p>}
      {board && projects.size > 0 && (
        <label>
          Show project
          <select
            style={{ maxWidth: "100%", display: "block", minHeight: 44 }}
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
      {board && (
        <label>
          Show stage
          <select
            style={{ maxWidth: "100%", display: "block", minHeight: 44 }}
            value={phase}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All stages</option>
            {Object.entries(stage).map(([key, title]) => (
              <option key={key} value={key}>{title}</option>
            ))}
          </select>
        </label>
      )}
      <output ref={status} tabIndex={-1} aria-atomic="true" style={{ fontSize: "1.125rem", lineHeight: 1.5 }}>
        {notice && <span>{notice} </span>}
        {board && (pages.length > 0 || board.before) && (
          <span>Page {pages.length + 1}. Filters apply to this page. </span>
        )}
        {board
          ? jobs.length
            ? `${jobs.length} ${pages.length ? "older" : "recent"} · ${reviews.length} awaiting your review`
            : board.tasks.length ? "No matching conversations on this page." : "No recent conversations."
          : error
            ? ""
            : "Loading conversations…"}
      </output>
      {board && (
        <>
          <div className="self-tools">
            {pages.length > 0 && (
              <Button onClick={() => load(pages.slice(0, -1), undefined, true)}>Newer jobs</Button>
            )}
            {board.before && (
              <Button onClick={() => board.before && load([...pages, board.before], undefined, true)}>
                Older jobs
              </Button>
            )}
          </div>
          <details onToggle={(e) => { if (!e.currentTarget.open) setConfirm(""); }}>
            <summary>Agents allowed to propose handoffs ({delegates.length})</summary>
            <p>Every proposal still needs your approval. Removing permission keeps existing jobs and connections.</p>
            {delegates.map(({ id, name }) => (
              <div key={id} className="self-tools" style={{ paddingBlock: "0.5rem" }}>
                <strong dir="auto">{name}</strong>
                <Button aria-expanded={confirm === id} onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setConfirm(confirm === id ? "" : id);
                }}>Remove permission for {name}</Button>
                {confirm === id && (
                  <>
                    <Button onClick={() => { setConfirm(""); trigger.current?.focus(); }}>Keep permission</Button>
                    <Button className="primary" onClick={() => load(pages, id, true)}>Confirm removal for {name}</Button>
                  </>
                )}
              </div>
            ))}
          </details>
        </>
      )}
      {jobs.map(({ id, sender, worker, state, brief, answer, created, due, parentTitle }) => (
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
          {parentTitle && <p>Part of <bdi>{parentTitle}</bdi></p>}
          <p dir="auto">{brief.goal}</p>
          {(created || due) && (
            <span style={{ fontSize: "1.125rem", lineHeight: 1.5 }}>
              {created && <>Created <Stamp at={created} /> </>}
              {due && <>· Due <Stamp at={due} /></>}
              {brief.daily && " · Daily brief"}
            </span>
          )}
          {(brief.instructions || brief.file) && (
            <details>
              <summary>Project materials for <bdi>{brief.deliverable}</bdi></summary>
              {brief.instructions && <><strong>Instructions</strong><p dir="auto">{brief.instructions}</p></>}
              {brief.file && <><strong>File text</strong><p dir="auto">{brief.file}</p></>}
            </details>
          )}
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
                  <Stamp at={at} />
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
