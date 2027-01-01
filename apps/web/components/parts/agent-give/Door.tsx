"use client";

import { lazy, Suspense, useEffect, useRef, type ComponentProps } from "react";
import type { Origin } from "../../../lib/parts/agent-give/give";

const on = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE === "1";
const Owner = lazy(() => import("./Give").then(module => ({ default: module.Give })));
const Make = lazy(() => import("./Give").then(module => ({ default: module.MessageTask })));

export function TaskOwner(props: ComponentProps<typeof Owner>) {
  return on ? <Suspense fallback={null}><Owner {...props} /></Suspense> : null;
}

export function MakeTask(props: ComponentProps<typeof Make>) {
  return on ? <Suspense fallback={null}><Make {...props} /></Suspense> : null;
}

// A link can select an existing conversation, never send a message.
export function useMessageLink(origin: Origin, open: (id: string) => void) {
  const visited = useRef("");
  useEffect(() => {
    if (location.pathname !== "/" + origin) return;
    const box = origin === "coach" && process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX === "1"
      ? /^#box\/([\w:-]{1,160})$/.exec(location.hash) : null;
    const match = box ?? (on ? /^#give\/([\w:-]{1,160})\/([\w:-]{1,160})$/.exec(location.hash) : null);
    if (!match || visited.current === match[0]) return;
    visited.current = match[0];
    open(match[1]);
  }, [origin, open]);
}
