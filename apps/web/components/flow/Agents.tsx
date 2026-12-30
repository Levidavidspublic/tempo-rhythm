import { useCallback, useEffect, useState } from "react";
import { requestConnection } from "./Connections";
import { Button, To } from "./ui";

type Job = {
  id: string;
  version: number;
  path: string;
  input: Record<string, string>;
  state: string;
  result?: string;
};
type View = { jobs: Job[]; tools?: { path: string; read: boolean }[] };
function toolName(path: string) {
  const [, app, ...parts] = path.split(".");
  const words = (value: string) =>
    value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  const destination = words(app);
  return {
    app: destination.charAt(0).toUpperCase() + destination.slice(1),
    action: words(parts.join(" ")),
  };
}

export function Agents({ task }: { task: string }) {
  const [jobs, show] = useState<Job[]>([]);
  const [tools, options] = useState<View["tools"]>();
  const [busy, lock] = useState(false);
  const [error, warn] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const data = await requestConnection<View>("agents", { op: "list", task });
      show(data.jobs);
      options(data.tools);
      warn(false);
    } catch {
      warn(true);
    }
  }, [task]);
  const multipleApps = new Set(tools?.map((t) => toolName(t.path).app)).size > 1;
  const running = jobs.some((j) => j.state === "running");
  useEffect(() => {
    void refresh();
    if (!running) return;
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [refresh, running]);
  async function act(op: string, path?: string, j?: Job) {
    lock(true);
    warn(false);
    try {
      const send = (input: unknown) => requestConnection<View>("agents", input);
      const run = async (next: Job, decision?: string) => {
        show((list) => list.map((x) => (x.id === next.id ? { ...x, state: "running" } : x)));
        return send({ task, op: "run", id: next.id, version: next.version, decision });
      };
      const view =
        op === "run" && j
          ? await run(j, j.state === "needs you" ? "yes" : undefined)
          : await send({ task, op, path, id: j?.id, version: j?.version });
      show(view.jobs);
      if (op === "queue" && view.jobs[0]?.state === "waiting") show((await run(view.jobs[0])).jobs);
    } catch {
      warn(true);
    } finally {
      lock(false);
    }
  }
  if (!error && !jobs.length && !tools?.length) return null;
  return (
    <div className="stack">
      <h2>Agents</h2>
      <p>Hand this task’s title to an agent through Executor.</p>
      {tools?.length === 0 && <p>No agent tools configured.</p>}
      {tools?.map((t) => {
        const { app, action } = toolName(t.path);
        const label = t.read ? (action === "read" ? "Ask" : "Ask to " + action) : "Review " + action;
        return (
          <Button key={t.path} disabled={busy} onClick={() => void act("queue", t.path)}>
            {label}
            {multipleApps ? " · " + app : ""}
          </Button>
        );
      })}
      <div className="line">
        <To screen="integrations">Connections</To>
        <Button disabled={busy} onClick={() => void refresh()}>
          Refresh
        </Button>
      </div>
      {error && <p role="alert">Couldn’t confirm the request. Refresh before trying again.</p>}
      <div aria-live="polite">
        {jobs.map((j) => (
          <article key={j.id}>
            <strong>{j.state[0].toUpperCase() + j.state.slice(1)}</strong>
            <p>
              <bdi>{toolName(j.path).app}</bdi> · {toolName(j.path).action} via Executor
            </p>
            <p dir="auto">{Object.values(j.input).join(" ")}</p>
            {j.result && <p dir="auto">{j.result}</p>}
            {j.state === "needs you" && (
              <>
                <p>Allow this action? Tempo can’t undo external changes.</p>
                <div className="line">
                  <Button
                    className="primary"
                    disabled={busy}
                    onClick={() => void act("run", undefined, j)}
                  >
                    Yes
                  </Button>
                  <Button disabled={busy} onClick={() => void act("decline", undefined, j)}>
                    Not now
                  </Button>
                </div>
              </>
            )}
            {j.state === "waiting" && (
              <Button disabled={busy} onClick={() => void act("run", undefined, j)}>
                Run
              </Button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
