import { lazy, Suspense } from "react";
import { useFlow } from "@/components/flow/ui";

const Requests = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES === "1"
  ? lazy(() => import("./Requests")) : null;

export function AgentRequests({ stopping }: { stopping?: boolean }) {
  const { uid, mock } = useFlow();
  if (!Requests || mock) return null;
  return (
    <Suspense fallback={null}>
      <Requests key={uid} stopping={stopping} />
    </Suspense>
  );
}
