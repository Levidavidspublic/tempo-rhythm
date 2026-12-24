// Operations of the rooms area (docs/specs/tempo-wave/wave3.md). Empty until its wave 3 branch.
import "../../../ai/fakes/rooms";
import { type AreaHandler, flowSql } from "./proposals";

export const rooms: AreaHandler = ({ u, op, input, db }) => flowSql(db, "flow_rooms", u, op, input);
