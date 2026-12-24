// Operations of the guide area (docs/specs/tempo-wave/wave3.md). Empty until its wave 3 branch.
import "../../../ai/fakes/guide";
import { type AreaHandler, flowSql } from "./proposals";

export const guide: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_guide", u, op, input);
