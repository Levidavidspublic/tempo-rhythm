// Operations of the coach area (docs/contracts/tempo-wave.md section 6). Empty until its wave 1 branch.
import "../../../ai/fakes/coach";
import { type AreaHandler, flowSql } from "./proposals";

export const coach: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_coach", u, op, input);
