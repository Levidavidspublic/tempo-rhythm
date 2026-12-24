// Operations of the pages area (docs/contracts/tempo-wave.md section 6). Empty until its wave 1 branch.
import "../../../ai/fakes/pages";
import { type AreaHandler, flowSql } from "./proposals";

export const pages: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_pages", u, op, input);
