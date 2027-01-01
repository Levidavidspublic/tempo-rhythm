import { Suspense } from "react";
import { AgentRoom } from "../parts/agentroom/Door";
import AgentTalk from "../parts/agenttalk/Door";
import Door from "../parts/workflows/Door";
import { AgentMap } from "./AgentMap";

/** The Agents page: all agents, then saved workflows and talks. Each has its own switch. With all off it is AgentMap. */
export function AgentsPage() {
  return (
    <>
      {AgentRoom ? <Suspense fallback={null}><AgentRoom controls={<AgentMap />} /></Suspense> : <AgentMap />}
      <Door />
      <AgentTalk />
    </>
  );
}
