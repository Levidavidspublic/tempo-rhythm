// Operations of the keys area (docs/specs/tempo-wave/wave3.md). Empty until its wave 3 branch.
import "../../../ai/fakes/keys";
import { type AreaHandler, flowSql } from "./proposals";

export const keys: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_keys", u, op, input);
