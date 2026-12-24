// Executor room agents (contract P13, TRD §6.2): wraps PR #2331 `ops/agents.ts` (queue → run).
// The agent's `connection_ref` is an operator-reviewed tool path from TEMPO_AGENT_TOOLS.
// A tool that writes always becomes a "needs you" card linked to its connect_jobs row; it only runs
// after a person says yes (P15). Read-only tools run at once.

import type { Input, Rpc } from "../connect";
import type { Reply, RoomAdapter } from "../rooms";

type Job = { id: string; path: string; state: string; result: string | null; version: number };
export type AgentsFn = (u: string, a: Input, db: Rpc) => Promise<Input>;

const jobsOf = (out: Input): Job[] => (Array.isArray(out.jobs) ? (out.jobs as Job[]) : []);

export function executorAdapter(opts: { userId: string; db: Rpc; agents?: AgentsFn }): RoomAdapter {
  const run = opts.agents;
  return {
    kind: "executor",
    async send(env, { signal, agent }): Promise<Reply> {
      const path = agent.connection_ref;
      if (!path) return { kind: "error", text: `@${agent.handle} has no Executor tool set.` };
      // Current memberships always use the same permission gate as built-ins.
      // No task lookup or independent job can expand a room's context.
      if (agent.version !== undefined || !run)
        return {kind:"final",text:`Request for ${path}.`,call:{path,value:env.text}};
      // Compatibility with injected task adapters for pre-version memberships.
      if (!env.taskId)
        return {
          kind: "error",
          text: `@${agent.handle} works on a task. Link a task to this message first.`,
        };
      try {
        const listed = await run(opts.userId, { op: "list", task: env.taskId }, opts.db);
        const tools = Array.isArray(listed.tools)
          ? (listed.tools as { path: string; read: boolean }[])
          : [];
        const tool = tools.find((t) => t.path === path);
        if (!tool)
          return { kind: "error", text: `@${agent.handle}'s tool is not on the reviewed list.` };
        if (signal.aborted) throw signal.reason;
        const queued = await run(opts.userId, { op: "queue", task: env.taskId, path }, opts.db);
        const job = jobsOf(queued).find((j) => j.path === path);
        if (!job)
          return { kind: "error", text: "Executor did not take the job. Nothing was sent." };
        if (job.state === "needs you")
          return {
            kind: "needs_you",
            text: `@${agent.handle} wants to run ${path}.`,
            approval: { reason: "send", message: `Run ${path} on this task?`, jobId: job.id },
          };
        if (signal.aborted) throw signal.reason;
        const done = await run(
          opts.userId,
          { op: "run", task: env.taskId, id: job.id, version: job.version },
          opts.db
        );
        const after = jobsOf(done).find((j) => j.id === job.id);
        if (after?.state === "done") return { kind: "final", text: after.result ?? "Done." };
        if (after?.state === "needs you")
          return {
            kind: "needs_you",
            text: after.result ?? "Executor needs a yes.",
            approval: {
              reason: "send",
              message: after.result ?? "Executor needs a yes.",
              jobId: job.id,
            },
          };
        return {
          kind: "error",
          text: after?.result ?? "No confirmed result. Check Executor before trying again.",
        };
      } catch (e) {
        if (signal.aborted) throw e;
        return { kind: "error", text: "Executor is not reachable right now. Nothing was sent." };
      }
    },
  };
}
