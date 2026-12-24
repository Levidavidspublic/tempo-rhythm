// Operations of the updates area (docs/specs/tempo-wave/wave3.md). Empty until its wave 3 branch.
import "../../../ai/fakes/updates";
import { type AreaHandler, flowSql } from "./proposals";

export const updates: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_updates", u, op, input);
