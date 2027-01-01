import { useSyncExternalStore } from "react";

/** Only an exact 1 is on. The document then carries `data-newlook`, and every rule of the new look starts from it. */
export const newLook = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1";

function watch(change: () => void) {
  const seen = new MutationObserver(change);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-look"] });
  return () => seen.disconnect();
}
const now = () => newLook && document.documentElement.dataset.look === "glass";

/** Whether this page shows the new frame. The paper pages keep their own. */
export function useNewLook() {
  return useSyncExternalStore(watch, now, () => false);
}
