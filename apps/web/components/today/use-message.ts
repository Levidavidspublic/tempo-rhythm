import { useEffect, useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { ReachItem } from "@/lib/reach/types";
import { reachFocus } from "../flow/Reach";
import { useFlow } from "../flow/ui";

/**
 * Whether the coach left a message that opens when it is asked for. Only looks, and only when `on`.
 * `reachFocus` picks the message on the card too, so the line never promises one that is not there.
 */
export function useMessage(on: boolean) {
  const { rows } = useFlow();
  const [items, set] = useState<ReachItem[]>([]);
  const [, again] = useState(0);
  const { waiting } = reachFocus(on ? items : [], Date.now());
  // A call to begin something is over when that thing is over.
  const ends = waiting?.kind === "start" ? (waiting as { endsAtMs?: number }).endsAtMs : undefined;
  useEffect(() => {
    if (typeof ends !== "number") return;
    const timer = setTimeout(() => again((n) => n + 1), Math.max(0, ends - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [ends]);
  useEffect(() => {
    // Every write makes new rows, so an answer is seen at once.
    if (!on || !rows.tasks) return;
    let active = true;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      callFlow<{ items: ReachItem[] }>("reach", "inbox")
        .then(({ items }) => {
          if (active) set(items);
        })
        .catch(() => {});
    };
    look();
    const timer = setInterval(look, 60000);
    document.addEventListener("visibilitychange", look);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [on, rows.tasks]);
  return !!waiting;
}
