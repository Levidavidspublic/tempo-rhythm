// Operations of the updates area (docs/specs/tempo-wave/wave3.md). Empty until its wave 3 branch.
import "../../../ai/fakes/updates";
import { type AreaHandler, flowSql } from "./proposals";

export const updates: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_updates", u, op, input);

/** The scheduler's wake-up, every minute. Does nothing until the wave 3 branch. It must stay safe to run twice. */
export async function updatesTick(_now: number): Promise<void> {}
