import { ArtifactEditor } from "./ArtifactEditor";
import { libraryOn } from "./Artifacts";
import { useRef, useState } from "react";
import { callFlow } from "../../lib/insforge/flow/operations";
import type { Saved } from "../../lib/dashboards/definition";
import { accessWords as w, words } from "../../lib/dashboards/words";
import { Button, Select } from "./ui";

type Access = {
  agents: { id: string; name: string }[];
  grants: { id: string; agent: string; board: string; lastUsed: number | null }[];
};
type Props = { board?: Saved; boards: Saved[]; onSaved: (row: Saved) => void };

export function DashboardAccess(props: Props) {
  const { board } = props;
  return (
    <>
      {libraryOn && board && <ArtifactEditor key={board.id} board={board} onSaved={props.onSaved} />}
      <AgentAccess {...props} />
    </>
  );
}

function AgentAccess({ board, boards }: Props) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [access, set] = useState<Access>();
  const [choice, choose] = useState("");
  const [busy, wait] = useState<"access" | "issue" | "revoke">();
  const [notice, say] = useState("");
  const [uncopied, retry] = useState("");
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      retry("");
      say(w.copied);
    } catch {
      retry(value);
      say(w.unavailable);
    }
  }
  async function request(op: "access" | "issue" | "revoke", input = {}) {
    if (busy) return;
    wait(op);
    say("");
    retry("");
    try {
      const { agents, grants, token } = await callFlow<Access & { token?: string }>(
        "dashboards",
        op,
        input
      );
      if (!panel.current) return;
      if (op === "issue") panel.current.open = true;
      else if (!panel.current.open) return;
      set({ agents, grants });
      if (token) await copy(token);
    } catch {
      set(undefined);
      say(w.failed);
    } finally {
      wait(undefined);
    }
  }
  const agents = Object.fromEntries(access?.agents.map((a) => [a.id, a.name]) ?? []);
  const agent = agents[choice] ? choice : access?.agents[0]?.id;
  return (
    <details
      ref={panel}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        if (busy === "issue") return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
      onToggle={(e) => {
        if (busy === "issue") {
          e.currentTarget.open = true;
        } else if (e.currentTarget.open) {
          if (!access) void request("access");
        } else {
          retry("");
          set(undefined);
          say("");
        }
      }}
    >
      <summary>{w.title}</summary>
      <fieldset className="grid gap-3" disabled={!!busy}>
        <p>{w.intro}</p>
        <a href="/.well-known/agent-card.json" target="_blank" rel="noreferrer">
          {w.card}
        </a>
        {access && (
          <>
            {board && agent ? (
              <>
                <Select
                  label={w.agent}
                  value={agent}
                  items={agents}
                  onChange={(e) => choose(e.target.value)}
                />
                {!access.grants.some((g) => g.board === board.id && g.agent === agent) && (
                  <Button onClick={() => request("issue", { board: board.id, agent })}>
                    {w.issue} · {board.definition.name}
                  </Button>
                )}
              </>
            ) : (
              <p>{w.first}</p>
            )}
            {!access.grants.length && <p>{w.empty}</p>}
            {access.grants.map((g) => {
              const name = boards.find((b) => b.id === g.board)?.definition.name;
              return (
                <div key={g.id} className="flex flex-wrap items-center gap-3">
                  <span>
                    {name && agents[g.agent] ? w.connected : w.inactive} · {agents[g.agent]} ·{" "}
                    {name}
                  </span>
                  <Button onClick={() => request("revoke", { id: g.id })}>{w.revoke}</Button>
                </div>
              );
            })}
          </>
        )}
        <output>{busy ? "Checking dashboard access…" : notice}</output>
        {uncopied && <Button onClick={() => copy(uncopied)}>{w.copy}</Button>}
        {notice === w.failed && <Button onClick={() => request("access")}>{words.retry}</Button>}
      </fieldset>
    </details>
  );
}
