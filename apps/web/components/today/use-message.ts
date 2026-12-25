import { useEffect, useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { ReachItem } from "@/lib/reach/types";
import { useFlow } from "../flow/ui";

/** Whether the coach left a message that has no answer yet. Only looks, and only when `on`. */
export function useMessage(on: boolean) {
  const { rows } = useFlow();
  const [waiting, set] = useState(false);
  useEffect(() => {
    // Every write makes new rows, so an answer is seen at once.
    if (!on || !rows.tasks) return;
    let active = true;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      callFlow<{ items: ReachItem[] }>("reach", "inbox")
        .then(({ items }) => {
          // The same 18 hours as the message itself: an older one only stays in Notifications.
          if (active) set(items.some((i) => i.state === "sent" && i.sentAt > Date.now() - 18 * 3600000));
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
  return waiting;
}
