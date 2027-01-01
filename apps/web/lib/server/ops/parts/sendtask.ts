import { conversationRoute, crisis } from "../../../ai/crisis";
import { pick, roster } from "../../../parts/agent-box/pick";
import { doseReply } from "../../../ai/dose";
import { fail, validId, type Proposal } from "../../../insforge/flow/contract";
import {
  crewOn,
  kindOf,
  listed,
  oneSentence,
  stateOf,
  stepsOf,
  type Kind,
} from "../../../parts/sendtask/words";
import type { Input, Rpc } from "../connect";
import { type AreaHandler, flowSql, propose } from "../flow/proposals";

const gone = "This item is gone. Nothing was sent, and your words are still here.";
const away = "That agent is not connected. Nothing was sent, and your words are still here.";
const closed = "Connect an agent before you give this item away. Your words are still here.";
const changed = "This item changed. Look at the new words before you accept. Nothing was saved.";

function advice(text: string) {
  if (!text) return null;
  if (crisis(text)) return doseReply("emergency", text);
  return conversationRoute(text, []).own ?? null;
}

function typed(input: Input) {
  for (const key of ["sentence", "result", "title", "description", "after"]) {
    const value = input[key];
    if (typeof value === "string") {
      const help = advice(value);
      if (help) return help;
    }
  }
  const payload = input.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    for (const value of Object.values(payload as Record<string, unknown>)) {
      if (typeof value === "string") {
        const help = advice(value);
        if (help) return help;
      }
    }
  }
  return null;
}

async function item(db: Rpc, u: string, kind: Kind, id: string) {
  const row = await db("part_sendtask", { u, op: "read", a: { kind, id } });
  if (row.error === "approval") fail("approval");
  if (row.error === "validation") fail("validation");
  if (row.gone === true) return null;
  if (typeof row.title !== "string" || typeof row.words !== "string" || typeof row.seen !== "string") fail("unavailable");
  return { title: row.title, words: row.words, seen: row.seen, description: typeof row.description === "string" ? row.description : "" };
}

async function board(db: Rpc, u: string) {
  const list = await db("crew", { u, h: null, op: "list", a: {} });
  if (typeof list.status === "number") fail(list.status === 403 ? "approval" : "unavailable");
  return list;
}

function jobOf(list: Input, crew: string) {
  const tasks = Array.isArray(list.tasks) ? list.tasks as Input[] : [];
  return tasks.find((task) => task.id === crew) ?? null;
}

async function cards(db: Rpc, u: string, crew: string) {
  const out = await flowSql(db, "flow_proposal", u, "list", { from: { area: "jobs", id: crew } });
  return (Array.isArray(out.proposals) ? out.proposals : []) as Proposal[];
}

async function offerResult(db: Rpc, u: string, kind: Kind, id: string, crew: string, answer: string, seen: string) {
  const current = await item(db, u, kind, id);
  if (!current) return { gone: true as const };
  const help = advice(answer);
  if (help) return { help };
  const existing = await cards(db, u, crew);
  if (existing.length) return { proposal: existing[0], changed: current.seen !== seen };
  const plain = answer.split("\0").join("");
  const proposal = kind === "page"
    ? { kind: "page" as const, title: current.title, payload: { noteId: id, before: current.words, after: plain }, confidence: 0.7, why: "The agent sent this result. Nothing is saved until you accept." }
    : kind === "task"
      ? { kind: "task" as const, title: current.title, payload: { taskId: id, title: current.title, checklist: stepsOf(plain), seen }, confidence: 0.7, why: "The agent sent this result. Accept adds it to this task." }
      : { kind: "goal" as const, title: current.title, payload: { goalId: id, beforeTitle: current.title, beforeDescription: current.description, title: current.title, description: plain, seen }, confidence: 0.7, why: "The agent sent this result. Accept writes it on this goal." };
  const made = await propose(db, u, { from: { area: "jobs", id: crew }, items: [proposal as never] });
  return { proposal: made.proposals[0], changed: current.seen !== seen };
}

export const sendtask: AreaHandler = async ({ u, op, input, db }) => {
  const help = typed(input);
  if (help) return { help };
  if (!crewOn()) return { message: closed };
  const review = op === "review";
  if (review || op === "choices" || op === "suggest") {
    if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX !== "1" ||
        process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES !== "1" || input.uid !== u) fail("forbidden");
    const access = await flowSql(db, "part_agent_yes", u, "list", { crew: true });
    if (access.access !== true) fail("approval");
    const agents = roster((await board(db, u)).agents);
    if (op === "choices") return { uid: u, agents };
    const text = input.sentence;
    if (typeof text !== "string" || !text.trim() || text.length > 2000) fail("validation");
    if (op === "suggest") {
      if (!pick(text, agents).ask) fail("validation");
      const { suggest } = await import("./agent-box");
      return { hint: await suggest(db, u, text) };
    }
    if (input.kind !== "task" || !agents.some(agent => agent.id === input.agent)) return { message: away };
  }
  const kind = kindOf(input.kind);
  const id = typeof input.id === "string" && validId(input.id) ? input.id : null;
  if (!kind || !id) fail("validation");

  if (op === "open") {
    const current = await item(db, u, kind, id);
    const list = await board(db, u);
    const agents = (Array.isArray(list.agents) ? list.agents as Input[] : [])
      .filter((agent) => typeof agent.id === "string" && typeof agent.name === "string")
      .map((agent) => ({ id: String(agent.id), name: String(agent.name) }));
    if (!current) return { gone: true, message: gone, agents, state: null };
    const tap = typeof input.tap === "string" && validId(input.tap) ? input.tap : null;
    const held = tap ? await db("part_sendtask", { u, op: "held", a: { tap } }) : {};
    const crew = typeof held.crew === "string" ? held.crew : null;
    const job = crew ? jobOf(list, crew) : null;
    let proposal: Proposal | null = null;
    let note = "";
    if (job && job.state === "return" && typeof job.answer === "string") {
      const made = await offerResult(db, u, kind, id, crew!, job.answer, String((job.brief as Input | undefined)?.seen ?? current.seen));
      if ("help" in made && made.help) return { help: made.help };
      if ("gone" in made) return { gone: true, message: gone, agents, state: "failed" };
      proposal = made.proposal ?? null;
      if (made.changed) note = changed;
    }
    const state = stateOf(typeof job?.state === "string" ? job.state : undefined, proposal?.status);
    return {
      agents,
      title: current.title,
      words: current.words,
      seen: current.seen,
      sees: listed(kind, current.title, current.words),
      state,
      crew,
      proposal,
      result: typeof job?.answer === "string" ? job.answer : "",
      message: note,
      changed: current.seen !== (typeof (job?.brief as Input | undefined)?.seen === "string" ? (job!.brief as Input).seen : current.seen),
    };
  }

  if (op === "send" || review) {
    const sentence = typeof input.sentence === "string" ? input.sentence : "";
    const agent = typeof input.agent === "string" ? input.agent : "";
    const tap = typeof input.tap === "string" ? input.tap : "";
    if ((!review && !oneSentence(sentence)) || !validId(agent) || !validId(tap)) fail("validation");
    const current = await item(db, u, kind, id);
    if (!current) return { gone: true, message: gone };
    const itemHelp = advice(`${current.title}\n${current.words}`);
    if (itemHelp) return { help: itemHelp };
    const claimed = await db("part_sendtask", { u, op: "claim", a: { tap, kind, id } });
    if (claimed.error === "conflict") fail("conflict");
    if (typeof claimed.crew === "string") return { crew: claimed.crew, state: "waiting", again: true };
    if (claimed.mine !== true) return { state: "waiting", again: true };
    const words = listed(kind, current.title, current.words).slice(0, 4000);
    const offered = await db("crew", {
      u, h: null, op: "offer",
      a: { to: agent, goal: sentence.trim(), deliverable: "A result for this item", minutes: 60, cents: 0, format: "document", file: words, tap, item: id, kind, seen: current.seen },
    });
    if (offered.status === 404) {
      await db("part_sendtask", { u, op: "drop", a: { tap } });
      return { message: away };
    }
    if (typeof offered.id !== "string") {
      await db("part_sendtask", { u, op: "drop", a: { tap } });
      fail("unavailable");
    }
    // A box handoff stops at the ordinary crew review. Only the person's
    // decision in Agent requests can release this brief.
    if (review) {
      await flowSql(db, "part_sendtask", u, "bind", { tap, crew: offered.id });
      return { crew: offered.id, state: "yes" };
    }
    const approved = await db("crew", { u, h: null, op: "approve", a: { id: offered.id } });
    await db("part_sendtask", { u, op: "bind", a: { tap, crew: offered.id } });
    if (approved.status === 404) return { crew: offered.id, state: "failed", message: away };
    if (typeof approved.status === "number") return { crew: offered.id, state: "yes", message: "The job is waiting for your yes on the crew board." };
    return { crew: offered.id, state: stateOf(typeof approved.state === "string" ? approved.state : "working", undefined) };
  }

  if (op === "decide") {
    const decision = input.decision;
    const proposal = typeof input.proposal === "string" && validId(input.proposal) ? input.proposal : null;
    if (!proposal || (decision !== "accept" && decision !== "reject")) fail("validation");
    const current = await item(db, u, kind, id);
    if (!current) return { gone: true, message: gone };
    if (decision === "accept" && typeof input.seen === "string" && input.seen !== current.seen) {
      return { message: changed, changed: true, title: current.title, words: current.words, seen: current.seen };
    }
    const payload = input.payload && typeof input.payload === "object" && !Array.isArray(input.payload) ? input.payload : undefined;
    const out = await flowSql(db, "flow_proposal", u, decision, payload ? { id: proposal, payload } : { id: proposal });
    return out;
  }

  fail("validation");
};
