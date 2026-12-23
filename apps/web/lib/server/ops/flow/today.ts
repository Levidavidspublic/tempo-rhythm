// Scheduling is deterministic. Only flow_proposal can save the suggested blocks.
import { headers } from "next/headers";
import "../../../ai/fakes/today";
import { rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

export const today: AreaHandler = async ({ u, op, input, db }) => {
  // A first visit may have no saved time zone yet. A saved preference always wins.
  const zone = db === rpc ? (await headers()).get("x-tempo-zone") : null;
  const { browserZone: _ignored, ...args } = input;
  if (zone) args.browserZone = zone;
  return flowSql(db, "flow_today", u, op, args);
};
