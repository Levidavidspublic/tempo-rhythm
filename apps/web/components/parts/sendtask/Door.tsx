"use client";

import { type ComponentType, lazy, Suspense } from "react";
import type { Kind } from "../../../lib/parts/sendtask/words";
import { useFlow } from "../../flow/ui";

type Item = { kind: Kind; id: string };
let Sheet: ComponentType<Item> | undefined;

function Open({ kind, id }: Item) {
  const { uid, mock } = useFlow();
  Sheet ??= lazy(() => import("./SendTask"));
  if (mock) return null;
  return <Suspense fallback={null}><Sheet key={uid + id} kind={kind} id={id} /></Suspense>;
}

/** Give this task, page or goal to an agent. Off, it draws and loads nothing. */
export default function Door(item: Item) {
  return process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK === "1" ? <Open {...item} /> : null;
}
