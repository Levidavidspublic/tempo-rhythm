// Planning is deterministic. SQL routes suggestions through flow_proposal before any block is saved.
import "../../../ai/fakes/today";
import { type AreaHandler, flowSql } from "./proposals";

export const today: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_today", u, op, input);
