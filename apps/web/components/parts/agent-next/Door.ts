import { lazy } from "react";

const on = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT === "1";
/** Null while the switch is off. Then nothing of this card is loaded. */
export const AgentNext = on ? lazy(() => import("./AgentNext")) : null;
/** On Today the card itself says it, so the notice about it is not said a second time. */
export const saidByCard = ({ targetId }: { targetId?: string | null }) => on && targetId === "a9e27000-0000-4000-8000-000000000001";
