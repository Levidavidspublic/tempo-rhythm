// One overview of a person's agents. It reads through the operations that exist and changes nothing.
// insforge/migrations/20270102131100_part-agentroom.sql adds what none of them could say.
import type { NextRequest } from "next/server";
import { fail } from "../../../insforge/flow/contract";
import { type Card, crewCards, linkCards, selfCard, type Source, tempoCards, toolCards, type View } from "../../../parts/agentroom/model";
import type { AgentNow } from "../../../updates/types";
import { tools } from "../agents";
import { type Input, owner, type Rpc, rpc } from "../connect";
import { type AreaHandler, flowRoute, flowSql } from "../flow/proposals";

const PAGES = 5;
/** The newest 50 links. A refusal has a status, and is never read as "no agents". */
async function links(db: Rpc, u: string) {
  const list: unknown[] = [];
  let after: unknown;
  for (let page = 0; page < PAGES; page++) {
    const out = await db("agent_link", { u, h: null, op: "list", a: after ? { after } : {} });
    if (out.status || !Array.isArray(out.links)) throw Error("links");
    list.push(...out.links);
    after = out.next;
    if (!after) break;
  }
  return { list, more: !!after };
}
/** Not the operation "crew": that one ends late jobs and starts the day's money again, also when it only lists. */
async function crew(db: Rpc, u: string) {
  const board = await flowSql(db, "part_agentroom", u, "crew", {});
  if (!Array.isArray(board.agents) || !Array.isArray(board.tasks)) throw Error("crew");
  return crewCards(board);
}

/** Which parts are on in this build, and the tools the operator allowed. */
export type Use = { crew: boolean; ways: boolean; tools: string | undefined };

export async function overview(db: Rpc, u: string, use: Use, now: number): Promise<View> {
  // First who asks. If that cannot be told, nothing else is read.
  const base = await flowSql(db, "part_agentroom", u, "read", {});
  const view: View = { owner: u, at: now, self: false, cards: [], missing: [], more: false };
  if ("self" in base) return { ...view, self: true, cards: [selfCard(base.self)] };
  if (!Array.isArray(base.rooms) || !Array.isArray(base.calls)) return fail("unavailable");
  const read: Partial<Record<Source, () => Promise<Card[]>>> = {
    async tempo() {
      const { agents } = await flowSql(db, "flow_updates", u, "map", {});
      if (!Array.isArray(agents)) throw Error("tempo");
      return tempoCards(agents as AgentNow[], base.rooms);
    },
    async links() {
      const [{ list, more }, wake] = await Promise.all([
        links(db, u),
        use.ways
          ? db("part_ways", { u, op: "read", a: {} }).catch((): Input => ({})) : ({} as Input),
      ]);
      view.more = more;
      return linkCards(list, now, wake);
    },
    ...(use.crew && { crew: () => crew(db, u) }),
    async tools() {
      return toolCards(tools(use.tools), base.calls, base.connection);
    },
  };
  const names = Object.keys(read) as Source[];
  const answers = await Promise.allSettled(names.map((name) => read[name]?.() ?? []));
  answers.forEach((answer, i) => {
    if (answer.status === "fulfilled") view.cards.push(...answer.value);
    // One part that does not answer is named. The others still show.
    else view.missing.push(names[i]);
  });
  return view;
}

export const agentroom: AreaHandler = async ({ db, u, op }) => {
  if (op !== "read") return fail("validation");
  // Named in full, so that the build can put the switches in.
  const use = {
    crew: process.env.NEXT_PUBLIC_TEMPO_CREW === "1",
    ways: process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1",
    tools: process.env.TEMPO_AGENT_TOOLS,
  };
  return overview(db, u, use, Date.now());
};

/** Everything this address may ask the database. None of these writes, whoever calls and whatever they send. */
const READS = new Set(["part_agentroom read", "part_agentroom crew", "flow_updates map", "agent_link list", "part_ways read"]);
export const readOnly = (db: Rpc): Rpc => async (name, args) =>
  READS.has(`${name} ${args.op}`) ? db(name, args) : fail("validation");

/** The shared door also decides on proposals. On this address there is nothing to decide. */
export const answer = (request: NextRequest, db: Rpc = rpc, identity = owner) =>
  flowRoute(request, agentroom, readOnly(db), identity);
