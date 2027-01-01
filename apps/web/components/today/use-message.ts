import { useEffect, useState } from "react";

const HOUR = 3600000;
const nothing = { error: false, coach: false, reminder: false, until: 0 };

/**
 * What waits in the message card of a small day. The card is always on the page, folded away, and the line above
 * it is made from the card itself. So there is one list, and the line cannot promise what the card does not have.
 * `Reminders` reads its list again every minute and when the time of a block is over.
 */
export function useMessage() {
  const [card, ref] = useState<HTMLElement | null>(null);
  const [seen, set] = useState(nothing);
  const [, again] = useState(0);
  useEffect(() => {
    if (!card) return set(nothing);
    const look = () => {
      const sent = card.querySelector(".reach-said") && card.querySelector("time")?.dateTime;
      const next = {
        error: !!card.querySelector(':scope > [role="alert"]'),
        coach: !!sent,
        reminder: !!card.querySelector(":scope > section"),
        until: sent ? Date.parse(sent) + 18 * HOUR : 0,
      };
      set((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    look();
    const watch = new MutationObserver(look);
    watch.observe(card, { childList: true, subtree: true, attributeFilter: ["datetime"] });
    return () => watch.disconnect();
  }, [card]);
  useEffect(() => {
    if (!seen.until) return;
    // After 18 hours a message is only in Notifications. Drawing the page again takes it off the card.
    const timer = setTimeout(() => again((n) => n + 1), Math.max(0, seen.until - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [seen.until]);
  return { ref, error: seen.error, coach: seen.coach, reminder: seen.reminder };
}
