// Operations of the capture area (docs/contracts/tempo-wave.md section 6). Empty until its wave 1 branch.
import "../../../ai/fakes/capture";
import { type AreaHandler, flowSql } from "./proposals";

export const capture: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_capture", u, op, input);
