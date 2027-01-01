import { lazy } from "react";

/** Null while the switch is off. Then nothing of this page is loaded and the present Agents page is drawn. */
export const AgentRoom = process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM === "1"
  ? lazy(() => import("./AgentRoom")) : null;
