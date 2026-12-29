import { useCallback, useEffect, useRef, useState } from "react";
import { Button, To } from "./ui";
import "./areas/crew.css";

type Job = {
  id: string;
  sender?: string;
  path?: string[];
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
  projects?: string[];
  matches?: number;
  progress?: { total: number; accepted: number; review: number; closed: number };
  permissionBefore?: string;
  children?: { parent: string; total: number; accepted: number; review: number }[];
  permissions?: { seq: string; action: string; at: string; agent: string; recipient?: string }[];
  agents: { id: string; name: string; delegate?: boolean; recipient?: string | null; additional?: string[]; revision?: string }[];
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
    <details className="crew" style={{ background: "transparent", padding: 0 }} onToggle={(e) => setOpen(e.currentTarget.open)}>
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
  const filters = useRef({ project: "", phase: "" });
  const [searching, setSearching] = useState(false);
  const historyTitle = useRef<HTMLParagraphElement>(null);
  const [historyPages, setHistoryPages] = useState<string[]>();
  const [limit, setLimit] = useState<
    | { id: string; to: string; previous: string | null }
    | { id: string; to: string; revision: string; adding: boolean }
  >();
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const status = useRef<HTMLOutputElement>(null);
  const load = useCallback(async (trail: string[] = [], change?: string | typeof limit, focus = false, search = false, history?: string[]) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    if (!search) setBoard(undefined);
    setSearching(search);
    setLimit(undefined);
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
      if (typeof change === "string") {
        const result = await send({ op: "restrict", id: change });
        if (controller.signal.aborted) return;
        if (!result.restricted) throw Error();
        setNotice("Handoff permission removed. Existing jobs are unchanged.");
      } else if (change) {
        const result = await send({ op: "revision" in change ? "member" : "limit", ...change });
        if (controller.signal.aborted) return;
        if (!result.limited) throw Error();
        setNotice("Recipient saved. Existing jobs are unchanged.");
      }
      const data: Board = await send({
        op: "list", before: trail.at(-1), permissionBefore: history?.at(-1),
        project: filters.current.project || undefined, phase: filters.current.phase || undefined,
      });
      if (controller.signal.aborted) return;
      setSearching(false);
      setBoard(data);
      setPages(trail);
      setHistoryPages(history);
      if (history) setNotice("Permission changes, page " + (history.length + 1) + ".");
      if (!data.projects) select((old) => (data.tasks.some((job: Job) => job.brief.project === old) ? old : ""));
    } catch {
      if (!controller.signal.aborted) {
        setBoard(undefined);
        setSearching(false);
        setError(true);
      }
    }
  }, []);
  useEffect(() => {
    void load();
    return () => pending.current?.abort();
  }, [load]);

  useEffect(() => {
    if (historyPages) historyTitle.current?.focus();
  }, [historyPages]);

  function apply(project: string, phase: string) {
    select(project);
    filter(phase);
    if (board?.projects) {
      filters.current = { project, phase };
      void load([], undefined, false, true);
    }
  }
  const jobs = searching ? [] : board?.projects ? board.tasks : board?.tasks.filter((job) =>
    (!project || job.brief.project === project) && (!phase || job.state === phase)
  ) ?? [];
  const delegates = board?.agents.filter((agent) => agent.delegate) ?? [];
  const projects = new Set(board?.projects ?? board?.tasks.map((job) => job.brief.project).filter(Boolean));
  const actor = (id?: string) =>
    id ? (board?.agents.find((agent) => agent.id === id)?.name ?? "Disconnected agent") : "You";
  const progress = board?.progress;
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
            onChange={(e) => apply(e.target.value, phase)}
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
            onChange={(e) => apply(project, e.target.value)}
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
        {board && !searching && board.matches !== undefined && (
          <span>
            {board.matches} {board.matches === 1 ? "job" : "jobs"} found.
            {(board.before || pages.length > 0) && ` Page ${pages.length + 1}. `}
            {jobs.length > 0 && ` ${reviews.length} awaiting your review on this page.`}
          </span>
        )}
        {board && board.matches === undefined && (pages.length > 0 || board.before) && (
          <span>Page {pages.length + 1}. Filters apply to this page. </span>
        )}
        {board && !searching
          ? board.matches !== undefined ? null : jobs.length
            ? `${jobs.length} ${pages.length ? "older" : "recent"} · ${reviews.length} awaiting your review`
            : project || phase ? "No matching conversations on this page." : "No recent conversations."
          : error
            ? ""
            : "Loading conversations…"}
      </output>
      {board && !searching && (
        <>
          {project && progress && progress.total > 0 && (
            <section aria-label="Project progress">
              <h3 dir="auto">{project}</h3>
              <p>
                {progress.accepted} of {progress.total} accepted across all stages · {progress.review} awaiting review
                {progress.closed > 0 && ` · ${progress.closed} stopped or expired`}
              </p>
              <meter
                style={{ width: "100%", height: "1.5rem" }}
                aria-label="Accepted jobs in this project"
                max={progress.total}
                value={progress.accepted}
              />
            </section>
          )}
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
          <details onToggle={(e) => { if (!e.currentTarget.open) { setConfirm(""); setLimit(undefined); } }}>
            <summary>Agents allowed to propose handoffs ({delegates.length})</summary>
            <p>Every proposal still needs your approval. Removing permission keeps existing jobs and connections.</p>
            {delegates.map(({ id, name, recipient, additional = [], revision }) => (
              <div key={id} className="self-tools" style={{ paddingBlock: "0.5rem" }}>
                <strong dir="auto">{name}</strong>
                <Button aria-expanded={confirm === id} onClick={(e) => {
                  setLimit(undefined);
                  trigger.current = e.currentTarget;
                  setConfirm(confirm === id ? "" : id);
                }}>Remove permission for {name}</Button>
                {confirm === id && (
                  <>
                    <Button onClick={() => { setConfirm(""); trigger.current?.focus(); }}>Keep permission</Button>
                    <Button className="primary" onClick={() => load(pages, id, true)}>Confirm removal for {name}</Button>
                  </>
                )}
                {recipient !== undefined && (
                  <div style={{ width: "100%", minWidth: 0 }}>
                    <p>Can propose to {recipient
                      ? <><bdi>{[recipient, ...additional].map(actor).join(", ")}</bdi> only</>
                      : "any other connected agent"}.</p>
                    <label>
                      <span style={{ fontSize: "inherit" }}>Recipient for <bdi>{name}</bdi></span>
                      <select
                        style={{ display: "block", maxWidth: "100%", minHeight: 44 }}
                        value={limit?.id === id ? ("adding" in limit ? (limit.adding ? "+" : "-") : "") + limit.to : ""}
                        onChange={(e) => {
                          setConfirm("");
                          const value = e.target.value;
                          if (revision && /^[+-]/.test(value)) {
                            setLimit({ id, to: value.slice(1), revision, adding: value.startsWith("+") });
                          } else setLimit(value ? { id, to: value, previous: recipient } : undefined);
                        }}
                      >
                        <option value="">{recipient && revision ? "Choose a change" : "Choose one recipient"}</option>
                        {board.agents.filter((agent) => agent.id !== id && agent.id !== recipient && !additional.includes(agent.id)).map((agent) => (
                          <optgroup key={agent.id} label={agent.name}>
                            {recipient && revision && <option value={"+" + agent.id}>Add {agent.name}</option>}
                            {!additional.length && <option value={agent.id}>{recipient && revision ? "Switch to " : ""}{agent.name}</option>}
                          </optgroup>
                        ))}
                        {recipient && additional.length > 0 && [recipient, ...additional].map((pin) => (
                          <option key={pin} value={"-" + pin}>Remove {actor(pin)}</option>
                        ))}
                      </select>
                    </label>
                    {limit?.id === id && (
                      <Button className="primary" onClick={() => load(pages, limit, true)}>
                        {"adding" in limit
                          ? <>{limit.adding ? "Add" : "Remove"} <bdi>{actor(limit.to)}</bdi> {limit.adding ? "for" : "from"} <bdi>{name}</bdi>’s recipients</>
                          : <>Only allow <bdi>{name}</bdi> to propose to <bdi>{actor(limit.to)}</bdi></>}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </details>
          {!!board.permissions?.length && (
            <details open={!!historyPages}>
              <summary>Recent permission changes</summary>
              <p tabIndex={-1} ref={historyTitle}>Page {(historyPages?.length ?? 0) + 1} · Newest first</p>
              <div className="self-tools">
                {historyPages && historyPages.length > 0 && (
                  <Button onClick={() => load(pages, undefined, true, false, historyPages.slice(0, -1))}>Newer changes</Button>
                )}
                {board.permissionBefore && (
                  <Button onClick={() => board.permissionBefore && load(pages, undefined, true, false, [...(historyPages ?? []), board.permissionBefore])}>
                    Older changes
                  </Button>
                )}
              </div>
              <ol>
                {board.permissions.map(({ seq, at, agent, recipient, action }) => (
                  <li key={seq}>
                    <Stamp at={at} /> · <bdi>{actor(agent)}</bdi>
                    {recipient ? <>
                      {action === "allow" ? " can also propose to " : action === "remove" ? " can no longer propose to " : " limited to "}
                      <bdi>{actor(recipient)}</bdi></> : " can no longer propose handoffs"}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
      {jobs.map(({ id, path, sender, worker, state, brief, answer, created, due, parentTitle }) => (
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
          {path && path.length > 2 && (
            <details>
              <summary>Handoff path for <bdi>{brief.deliverable}</bdi></summary>
              <ol>{path.map((agent) => <li key={agent}><bdi>{actor(agent)}</bdi></li>)}</ol>
            </details>
          )}
          {parentTitle && <p>Part of <bdi>{parentTitle}</bdi></p>}
          {board?.children?.filter((item) => item.parent === id).map((item) => (
            <p key={id}>Subtasks · {item.accepted} of {item.total} accepted · {item.review} awaiting review</p>
          ))}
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
