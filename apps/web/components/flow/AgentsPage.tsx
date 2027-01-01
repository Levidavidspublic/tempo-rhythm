import { lazy, Suspense } from "react";
import { AgentNext } from "../parts/agent-next/Door";
import { AgentRoom } from "../parts/agentroom/Door";
import AgentTalk from "../parts/agenttalk/Door";
import Door from "../parts/workflows/Door";
import { AgentMap } from "./AgentMap";

const Box = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX === "1"
  ? lazy(() => import("../parts/agent-box/Box")) : null;

/** The Agents page: all agents, then saved workflows and talks. Each has its own switch. With all off it is AgentMap. */
export function AgentsPage() {
  return (
    <>
      {Box && <Suspense fallback={null}><Box /></Suspense>}
      {AgentNext && <Suspense fallback={null}><AgentNext place="agents" /></Suspense>}
      {AgentRoom ? <Suspense fallback={null}><AgentRoom controls={<AgentMap />} /></Suspense> : <AgentMap />}
      <Door />
      <AgentTalk />
    </>
  );
}
