// The shared door for POST /api/flow/<area>, and the proposal operations every area can use
// (docs/contracts/tempo-wave.md sections 5 and 6).
// SQL: insforge/migrations/20261223100000_lead-proposals.sql. It checks payloads and saves in one transaction.
import type { NextRequest } from "next/server";
import {
  type FailureCode,
  fail,
  failureCodes,
  type Proposal,
  type ProposalItem,
  type ProposalSource,
  reason,
} from "../../../insforge/flow/contract";
import { isMedicineTask, line } from "../../../ai/dose";
import { refusedHelp } from "../../help-scan";
import { readBodyLimited } from "../../read-body";
import { type Input, owner, type Rpc, reply, rpc } from "../connect";

/** `u` is the owner from the session. Never read an owner from `input`. */
export type AreaCall = { u: string; op: string; input: Input; db: Rpc; /** For an area that has to ask again who is signed in. */ request?: NextRequest };
export type AreaHandler = (call: AreaCall) => Promise<unknown>;

/** Runs one SQL function. A refusal, {error: FailureCode}, is thrown as that failure. */
export async function flowSql(db: Rpc, name: string, u: string, op: string, a: Input) {
  const out = await db(name, { u, op, a });
  if ("error" in out)
    fail(failureCodes.find((code) => code === (out.error as FailureCode)) ?? "unavailable");
  return out;
}

/**
 * Puts 1 to 20 things the AI wants to save in front of the person. Writes no real row.
 * Server only: a browser can decide on a proposal, and only our own code can make one.
 */
export async function propose(
  db: Rpc,
  u: string,
  input: { items: ProposalItem[]; from: ProposalSource; replaceChat?: boolean }
): Promise<{ proposals: Proposal[] }> {
  const out = await flowSql(db, "flow_proposal", u, "propose", {
    items: input.items,
    from: input.from,
    ...(input.replaceChat ? { replaceChat: true } : {}),
  });
  return out as { proposals: Proposal[] };
}

/** A suggested time for a medicine, that SQL made and that could not be taken back. Plan and Today never see it. */
const isMedicineCard = ({ kind, status, title, from }: Proposal) =>
  kind === "block" && status === "pending" && from?.area === "coach" && !!from.id?.startsWith("today:") && isMedicineTask(title);

class PendingMedicine extends Error { readonly code = "unavailable"; }

/**
 * The one check before a card is accepted, from any screen, also a repaired block. Null: go on. A suggested time for a
 * medicine is taken back instead, and the card says why. A card that is not found here is none of its business.
 */
export async function refusedMedicine(db: Rpc, u: string, id: unknown): Promise<{ proposal: Proposal } | null> {
  const { proposals } = await flowSql(db, "flow_proposal", u, "list", { status: "pending", from: { area: "coach" } });
  if (!Array.isArray(proposals)) fail("unavailable");
  if (typeof id !== "string") fail("validation");
  const cards = proposals as Proposal[];
  const canonical = (value: string) => value.replace(/[{}-]/g, "").toLowerCase();
  let card = cards.find((p) => canonical(p.id) === canonical(id));
  // SQL returns at most 200. Absence from a full page proves nothing.
  if (!card && cards.length >= 200) {
    const exact = await flowSql(db, "pending_coach_card", u, "get", { id });
    if (!("proposal" in exact)) fail("unavailable");
    card = exact.proposal as Proposal | undefined;
  }
  if (!card || !isMedicineCard(card)) return null;
  try {
    await flowSql(db, "flow_proposal", u, "reject", { id });
  } catch {
    throw new PendingMedicine(line("noPlan", card.title));
  }
  return { proposal: { ...card, status: "rejected", why: line("noPlan", card.title) } };
}

async function decide(db: Rpc, u: string, decision: string, input: Input) {
  const refused = decision === "accept" ? await refusedMedicine(db, u, input.id) : null;
  if (refused) return refused;
  const out = await flowSql(db, "flow_proposal", u, decision, input);
  if (decision !== "list" || !Array.isArray(out.proposals)) return out;
  return { ...out, proposals: out.proposals.filter((p: Proposal) => !isMedicineCard(p)) };
}

const DECISIONS = new Set(["list", "accept", "reject", "undo"]);

const STATUS: Partial<Record<FailureCode, number>> = {
  validation: 400,
  session: 403,
  approval: 403,
  forbidden: 403,
  missing: 404,
  conflict: 409,
  stale: 409,
  expired: 409,
  "rate-limit": 429,
};
const refuse = (code: FailureCode, status = STATUS[code] ?? 503) => reply({ error: code }, status);

/**
 * Every area route goes through here: Tempo session header, same site, JSON, approved session.
 * `proposals.list|accept|reject|undo` work on every area's address. Any other op goes to the area.
 */
export async function flowRoute(
  request: NextRequest,
  area: AreaHandler,
  db: Rpc = rpc,
  identity = owner
) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return refuse("forbidden");
  try {
    const u = await identity(request);
    if (!u) return reply({ error: "session", ...(await refusedHelp(request)) }, 403);
    const raw = await readBodyLimited(request, 512 * 1024);
    if (raw === null) return refuse("validation", 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return refuse("validation");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return refuse("validation");
    const { op, ...input } = body as Input;
    if (typeof op !== "string") return refuse("validation");
    if (op.startsWith("proposals.")) {
      const decision = op.slice("proposals.".length);
      if (!DECISIONS.has(decision)) return refuse("validation");
      return reply(await decide(db, u, decision, input));
    }
    return reply(await area({ u, op, input, db, request }));
  } catch (error) {
    if (error instanceof PendingMedicine) return reply({ error: error.code, why: error.message }, 503);
    // Only our own codes leave the server, never a message.
    const code = reason(error);
    return refuse(failureCodes.includes(code) ? code : "unavailable");
  }
}
