import { lazy, Suspense, useState } from "react";
import { AgentNext } from "../parts/agent-next/Door";
import { AgentRoom } from "../parts/agentroom/Door";
import AgentTalk from "../parts/agenttalk/Door";
import Door from "../parts/workflows/Door";
import { AgentMap } from "./AgentMap";

import { Button, useFlow } from "./ui";

const Knowledge = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS === "1"
  ? lazy(() => import("../parts/agent-knows/Knowledge")) : null;
const Box = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX === "1"
  ? lazy(() => import("../parts/agent-box/Box")) : null;

/** The Agents page: all agents, then saved workflows and talks. Each has its own switch. With all off it is AgentMap. */
export function AgentsPage() {
  const { mock, uid } = useFlow();
  const [reading, open] = useState<string>();
  if (Knowledge && !mock && reading === uid) return <>
    <Button onClick={() => open(undefined)}>Back to Agents</Button>
    <Suspense fallback={null}><Knowledge /></Suspense>
  </>;
  return (
    <>
      {AgentNext && <Suspense fallback={null}><AgentNext place="agents" /></Suspense>}
      {Box && <Suspense fallback={null}><Box /></Suspense>}
      {AgentRoom ? <Suspense fallback={null}><AgentRoom controls={<AgentMap />} /></Suspense> : <AgentMap />}
      {Knowledge && !mock && <Button onClick={() => open(uid)}>What my agents know</Button>}
      <Door />
      <AgentTalk />
    </>
  );
}
