// Operations of the updates area (docs/specs/tempo-wave/wave3.md): how a working agent is doing.
// The rules and the sentences live in SQL: insforge/migrations/20261225120000_updates-agents.sql. No model writes them.
import "../../../ai/fakes/updates";
import { fail } from "../../../insforge/flow/contract";
import { type Rpc, rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

export const updates: AreaHandler = async ({ u, op, input, db, request }) => {
  if (op === "agent_yes") {
    if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES !== "1") return fail("missing");
    const { agentYes } = await import("../parts/agent-yes");
    return agentYes({ u, op, input, db, request });
  }
  // Underscore operations are private to the scheduler.
  if (op.startsWith("_")) return fail("validation");
  return flowSql(db, "flow_updates", u, op, input);
};

/** Stands for the server itself. No account has this id. */
const SERVER = "00000000-0000-0000-0000-000000000000";

/** The scheduler's wake-up, about once a minute. Running twice, late or beside another tick writes nothing twice. */
export async function updatesTick(now: number, db: Rpc = rpc): Promise<void> {
  // A server with no database at all has nobody to write to. With only half of the settings it must fail aloud.
  if (db === rpc && !process.env.NEXT_PUBLIC_INSFORGE_URL && !process.env.INSFORGE_API_KEY) return;
  const { failed } = await flowSql(db, "flow_updates", SERVER, "_tick", { now });
  // Everyone else got their updates. The tick still says that something is wrong.
  if (failed) fail("unavailable");
}
