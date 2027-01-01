"use client";

import { lazy, Suspense } from "react";
import type { Kind } from "../../../lib/parts/sendtask/words";
import { useFlow } from "../../flow/ui";

const SendTask = process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK === "1" ? lazy(() => import("./SendTask")) : null;

function Open({ kind, id }: { kind: Kind; id: string }) {
  const { uid, mock } = useFlow();
  if (!SendTask || mock) return null;
  return <Suspense fallback={null}><SendTask key={uid + id} kind={kind} id={id} /></Suspense>;
}

/** Give this task, page or goal to an agent. Off, it draws and loads nothing. */
export default function Door(item: { kind: Kind; id: string }) {
  return SendTask ? <Open {...item} /> : null;
}
