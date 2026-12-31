"use client";

import { lazy, Suspense } from "react";
import { useFlow } from "../../flow/ui";

const Workflows = process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS === "1" ? lazy(() => import("./Workflows")) : null;

function Open() {
  const { uid, mock } = useFlow();
  if (!Workflows || mock) return null;
  return (
    <Suspense fallback={<output>Opening workflows…</output>}>
      <Workflows key={uid} uid={uid} />
    </Suspense>
  );
}

/** No props. Mount once inside the Flow provider, on the Agents page. Off, it draws and loads nothing. */
export default function Door() {
  return Workflows ? <Open /> : null;
}
