// Operations of the today area (docs/contracts/tempo-wave.md section 6). Empty until its wave 1 branch.
import "../../../ai/fakes/today";
import { type AreaHandler, flowSql } from "./proposals";

export const today: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_today", u, op, input);
