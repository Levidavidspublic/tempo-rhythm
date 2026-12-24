import { fail } from "../../insforge/flow/contract";
import type { AppGrant, Change } from "../../rooms/apps";
import { tools } from "./agents";
import { catalog, invoke, outcome } from "./catalog";
import type { Input, Rpc } from "./connect";
import { executor } from "./executor";
import { flowSql } from "./flow/proposals";

type Environment = Record<string, string | undefined>;
export type Reviewed = ReturnType<typeof tools>;
type AppDeps = {
  u: string;
  db: Rpc;
  tools: Reviewed;
  send?: (path: string, input: Input) => Promise<string>;
};

// The local walk starts Next with a clean environment. Its paper app never leaves the process.
function localPaper(env: Environment) {
  return (
    env.AI_PROVIDER === "fake" &&
    /^https:\/\/127\.0\.0\.1:\d+$/.test(env.NEXT_PUBLIC_INSFORGE_URL ?? "") &&
    !env.TEMPO_AGENT_TOOLS
  );
}

export function reviewedTools(env: Environment = process.env): Reviewed {
  try {
    const list = tools(
      localPaper(env)
        ? JSON.stringify([
            { path: "tools.paper.find", field: "query", readOnly: true },
            { path: "tools.paper.append", field: "line" },
          ])
        : env.TEMPO_AGENT_TOOLS
    );
    return list.filter((t) => list.filter((x) => x.path === t.path).length === 1);
  } catch {
    return [];
  }
}

async function send(deps: AppDeps, path: string, input: Input) {
  if (deps.send) return deps.send(path, input);
  if (localPaper(process.env)) return "Paper received " + JSON.stringify(input);
  if (process.env.AI_PROVIDER === "fake" || process.env.NODE_ENV === "test") fail("unavailable");
  return executor(deps.u, deps.db).use(async (session) => {
    if (!(await catalog(session, path.split(".")[1])).has(path)) fail("unavailable");
    const result = outcome(await invoke(session, "call", { calls: { path, input } }));
    return typeof result === "string" ? result : (JSON.stringify(result) ?? "Done.");
  });
}

export type AppRequest = { path: string; value: string };
type Context = {
  roomId: string;
  handle: string;
  version?: number;
  messageId: string;
  apps?: AppGrant[];
};

// An app path denotes one effect. The model cannot classify a write as a read.
export async function appCall(deps: AppDeps, ctx: Context, call: AppRequest) {
  const tool = deps.tools.find((t) => t.path === call.path);
  const grant = ctx.apps?.find((a) => a.path === call.path);
  if (!tool || !grant?.read || (!tool.read && !grant.write) || !ctx.version) fail("forbidden");
  const result = await flowSql(deps.db, "flow_rooms", deps.u, "_request", {
    roomId: ctx.roomId,
    handle: ctx.handle,
    messageId: ctx.messageId,
    version: ctx.version,
    path: tool.path,
    value: call.value,
    reviewed: deps.tools,
  });
  if (!tool.read) {
    if (!result.change) fail("unavailable");
    return "I put the change up for review.";
  }
  if (result.allowed !== true) fail("forbidden");
  const returned = await send(deps, tool.path, { [tool.field]: call.value });
  return `From ${tool.path.split(".")[1]}, as it came.\n${returned.slice(0, 8000)}`;
}

export async function answerChange(deps: AppDeps, input: Input) {
  const result = await flowSql(deps.db, "flow_rooms", deps.u, "answer_change", {
    id: input.id,
    yes: input.yes,
    digest: input.digest,
    reviewed: deps.tools,
  });
  const change = result.change as Change;
  if (result.run === true && input.yes === true && change.status === "approved") {
    const path = "tools." + change.app + "." + change.action;
    const tool = deps.tools.find((t) => t.path === path && !t.read);
    const args = JSON.parse(change.after);
    if (!tool || Object.keys(args).length !== 1 || typeof args[tool.field] !== "string")
      fail("stale");
    // A lost response must never re-send an external write. Record uncertainty separately.
    const ok = await send(deps, path, args).then(
      () => true,
      () => false
    );
    await flowSql(deps.db, "flow_rooms", deps.u, "_receipt", { id: change.id, ok });
    if (!ok) fail("unavailable");
  }
  return { change };
}
