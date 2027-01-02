import { McpCallError } from "@/convex/lib/connections/mcpClient";
import { isRecord } from "@/convex/lib/mcp/jsonrpc";
import { catalog, invoke, outcome } from "./catalog";
import { executor, type Provider } from "./executor";
import type { Input, Rpc } from "./connect";

// Trust only operator-reviewed paths. Executor search doesn't consistently expose write effects.
export function tools(raw: string | undefined) {
  const values: unknown = JSON.parse(raw || "[]");
  if (!Array.isArray(values)) return [];
  return values.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.path !== "string" ||
      !/^tools\.[\w-]+(?:\.[\w-]+)+$/.test(item.path) ||
      typeof item.field !== "string" ||
      !/^[a-zA-Z]\w*$/.test(item.field)
    )
      return [];
    return [{ path: item.path, field: item.field, read: item.readOnly === true }];
  });
}
export async function agents(u: string, a: Input, db: Rpc, provider?: Provider) {
  const configured = tools((provider?.env ?? process.env).TEMPO_AGENT_TOOLS);
  const { task, id, version } = a;
  const job = (op: string, fields: Input = {}) =>
    db("connect_job", { u, op, a: { task, id, version, ...fields } });
  if (a.op === "list") return { ...(await job("list")), tools: configured };
  if (a.op === "decline") return job("decline");
  if (a.op !== "queue" && a.op !== "run") throw Error("Invalid operation");
  return executor(u, db, provider).use(async (session, connection) => {
    if (a.op === "queue") {
      const tool = configured.find((t) => t.path === a.path);
      if (!tool) throw Error("Unknown agent");
      return job("queue", { connection, ...tool });
    }
    const claim = await job("claim", { connection, decision: a.decision });
    const finish = (state: string, result: string, request?: string) =>
      job("finish", { state, result: result.slice(0, 8000), request, version: claim.version });
    try {
      const tool = configured.find((t) => t.path === claim.path);
      if (
        !tool ||
        !isRecord(claim.input) ||
        !(tool.field in claim.input) ||
        (!tool.read && a.decision !== "yes") ||
        !(await catalog(session, tool.path.split(".")[1])).has(tool.path)
      ) {
        return await finish("unknown", "Tool settings changed. Nothing was sent.");
      }
      const envelope = claim.request
        ? await invoke(session, "resume", {
            requestId: claim.request,
            response: { action: "accept" },
          })
        : await invoke(session, "call", { calls: { path: tool.path, input: claim.input } });
      const execution = isRecord(envelope.execution) ? envelope.execution : envelope;
      const pending = execution.interaction ?? envelope.interaction;
      const interaction = isRecord(pending) ? pending : execution;
      const status = execution.status ?? envelope.status;
      if (pending || status === "approval-required" || status === "input-required") {
        const request = interaction.requestId ?? execution.requestId ?? envelope.requestId;
        const message = interaction.message ?? execution.message ?? envelope.message;
        if (
          typeof request !== "string" ||
          typeof message !== "string" ||
          status === "input-required" ||
          interaction.type === "input" ||
          (interaction.type !== "approval" && status !== "approval-required")
        )
          return await finish("unknown", "Executor needs input. Check the original request there.");
        return await finish("needs you", message, request);
      }
      const value = outcome(envelope);
      return await finish(
        "done",
        typeof value === "string" ? value : (JSON.stringify(value) ?? "Completed")
      );
    } catch (error) {
      const done = await finish("unknown", "No confirmed result. Check Executor before trying again.");
      // The key was refused. `use` in executor.ts then marks the connection, so the person is asked to connect again.
      if (error instanceof McpCallError && error.kind === "unauthorized") throw error;
      return done;
    }
  });
}
