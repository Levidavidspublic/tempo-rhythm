import { useSyncExternalStore } from "react";

// The document carries `data-newlook` when the part is on (lib/front-look.ts). Every rule and every screen of the new
// look starts from that one mark.
function watch(change: () => void) {
  const seen = new MutationObserver(change);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-look", "data-newlook"] });
  return () => seen.disconnect();
}
const now = () => document.documentElement.hasAttribute("data-newlook") && document.documentElement.dataset.look === "glass";

/** Whether this page shows the new look. The paper pages keep their own. */
export function useNewLook() {
  return useSyncExternalStore(watch, now, () => false);
}
