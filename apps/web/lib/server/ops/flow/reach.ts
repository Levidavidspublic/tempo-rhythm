// Operations of the reach area (docs/contracts/tempo-wave.md section 6). Empty until its wave 1 branch.
import "../../../ai/fakes/reach";
import { type Rpc, rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

export const reach: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_reach", u, op, input);

/** Called by POST /api/flow/tick, about once a minute. Running twice for one moment must change nothing. */
export async function reachTick(_now: number, _db: Rpc = rpc): Promise<void> {}
