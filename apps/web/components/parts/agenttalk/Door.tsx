"use client";

import { lazy, Suspense } from "react";
import { useFlow } from "../../flow/ui";

const AgentTalk = process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK === "1" ? lazy(() => import("./AgentTalk")) : null;

function Open() {
  const { uid, mock } = useFlow();
  if (!AgentTalk || mock) return null;
  return <Suspense fallback={null}><AgentTalk key={uid} owner={uid} on /></Suspense>;
}

/** Off, it draws and loads nothing. */
export default function Door() {
  return AgentTalk ? <Open /> : null;
}
