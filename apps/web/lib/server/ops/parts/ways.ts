import type { NextRequest } from "next/server";
import { seal, serverKey } from "../../../ai/byok";
import { crisis } from "../../../ai/crisis";
import { chatGPTExample, claudeTrigger, rules, validCompany, validWay } from "../../../parts/ways/rules";
import { binding, deliver, destination } from "../../../parts/ways/wake";
import { fieldWords } from "../../../parts/ways/fields";
import { heard, helpFor, readWords, takesWords } from "../../help-door";
import type { Input, Rpc } from "../connect";

const invalid = { message: "Check the connection and try again." };
const denied = { message: "Sign in with an approved account to change this." };
export async function change(u: string, input: Input, db: Rpc, env = process.env) {
  const { op, version, company, way, wake, address, secret, link } = input;
  const claude = env.TEMPO_WAYS_CLAUDE === "1";
  const preview = env.TEMPO_WAYS_CHATGPT === "1";
  if (op === "preview" && preview) return chatGPTExample.start();
  if (op !== "save" && op !== "clear" && op !== "read") return invalid;
  if (op !== "read" && (!Number.isSafeInteger(version) || Number(version) < 0)) return invalid;
  const a: Input = op === "read" ? {} : { version };
  if (op === "save") {
    if (!validCompany(company) || !validWay(way)) return invalid;
    const rule = rules[company][way];
    if (!rule.allowed) return { message: rule.how };
    Object.assign(a, { company, way, wake });
    if (wake !== "none") {
      if (way !== "message" || (wake !== "claude" && wake !== "webhook")) return invalid;
      if (wake === "claude" && (!claude || company !== "anthropic")) return { message: claudeTrigger.how };
      if (wake === "webhook" && company === "anthropic") return { message: claudeTrigger.how };
      if (typeof link !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(link)) return invalid;
      if (typeof address !== "string" || typeof secret !== "string" || crisis(address) || crisis(secret)) return invalid;
      if (!/^[!-~]{16,4000}$/.test(secret)) return { message: "Use a secret with at least 16 characters and no spaces." };
      try {
        destination(wake, address);
      } catch {
        return { message: "Use the full HTTPS address without a password, query or fragment." };
      }
      a.link = link;
      a.sealed = await seal(await serverKey(env), u, binding(link, wake), JSON.stringify({ address, secret }));
    }
  }
  const result = await db("part_ways", { u, op, a });
  if (result.error === "plan") return { message: "Wake-ups need the $50 plan. Your agent can still check on its own." };
  if (result.error === "approval") return denied;
  if (result.error === "stale") return { message: "This changed elsewhere. Refresh to see the latest choice." };
  if (result.error) return invalid;
  const { version: current, company: saved, way: choice, wake: mode, status, links, available, link: agent } = result;
  return { version: current, company: saved, way: choice, wake: mode, status, links, available, agentAccess: result.agentAccess === true, link: agent, claude, preview };
}

async function answerWays(request: NextRequest, services?: {
  db: Rpc;
  read: typeof import("../../../access/session").readBetaIdentity;
  local?: import("../../../parts/ways/agentBridge").Local;
}) {
  const { reply, rpc } = await import("../connect");
  const { sameOriginSignOut } = await import("../../../surface");
  async function forbidden() {
    // Use the help door's anonymous limit and leave the body there for its usual refusal check.
    const raw = await readWords(request, 256 * 1024, false);
    return refuse(raw, denied, 403);
  }
  function refuse(raw: string | null, answer: { message: string }, status: number) {
    if (raw) {
      try {
        const body = JSON.parse(raw);
        if (body?.op === "bridge") {
          // Tool fields named history or role are part of the current command.
          const help = helpFor(JSON.stringify(fieldWords(body.command)));
          if (help) return reply({ ...answer, help }, status);
        }
      } catch { /* The door also checks malformed bodies as plain text. */ }
    }
    return reply(answer, status);
  }
  const origin = request.headers.get("origin");
  if (!sameOriginSignOut(request) || (origin !== null && origin !== new URL(request.url).origin)
    || !request.headers.get("content-type")?.startsWith("application/json") || request.headers.has("authorization"))
    return forbidden();
  try {
    const { readBetaIdentity, isAgent } = await import("../../../access/session");
    const { betaAccess } = await import("../../../insforge/beta-admission");
    const identity = await (services?.read ?? readBetaIdentity)(request);
    if (!identity || isAgent(identity) || betaAccess(identity) !== "approved") return forbidden();
    const u = identity.user.id;
    // A page that still belongs to somebody else does nothing for whoever is signed in now.
    if ((request.headers.get("x-tempo-owner") ?? u) !== u) return forbidden();
    const raw = await readWords(request, 32768);
    if (!raw) return refuse(heard(request), invalid, 400);
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) return reply(invalid, 400);
    const db = services?.db ?? rpc;
    if (process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1" && input.op === "bridge") {
      const { bridge } = await import("../../../parts/ways/agentBridge");
      return reply(await bridge(u, input.command, db, services?.local));
    }
    return reply(await change(u, input, db));
  } catch {
    return reply({ message: "Tempo couldn’t check your settings. Try again." }, 503);
  }
}
export const handle = takesWords(answerWays);

// Called only from the authenticated minute tick. No browser operation can claim work.
export async function tickWays(database?: Rpc, send = deliver, env = process.env) {
  if (env.NEXT_PUBLIC_TEMPO_PART_WAYS !== "1") return;
  const db = database ?? (await import("../connect")).rpc;
  const claim = await db("part_ways", { u: null, op: "claim", a: { claude: env.TEMPO_WAYS_CLAUDE === "1" } });
  if (!claim.job) return;
  const ok = await send(claim as Parameters<typeof deliver>[0], env).catch(() => false);
  await db("part_ways", { u: claim.owner, op: "finish", a: { job: claim.job, attempt: claim.attempt, ok } });
}
