import type { Rpc } from "../connect";
import { flowSql } from "./proposals";

/** Stop every open job of this person in one database step. A finish after this saves nothing. */
export async function stopOpenJobs(db: Rpc, u: string) {
  return flowSql(db, "flow_jobs", u, "stopAll", {});
}
