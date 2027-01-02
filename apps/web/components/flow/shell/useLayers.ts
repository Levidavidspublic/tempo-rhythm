import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

type Dialog = "find" | "more" | "mailbox";
type Layers = { coach?: boolean; dialog?: Dialog };
const phone = () => matchMedia("(max-width: 920px)");
function watch(change: () => void) {
  const media = phone();
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

// Each covering layer owns one same-address entry. A destination selected in
// that layer replaces its entry. Dismissing it traverses back to its opener.
/** `onBack` hears a real step back or forward, not the one that leads to a chosen destination. */
export function useLayers(onBack: () => void) {
  const narrow = useSyncExternalStore(
    watch,
    () => phone().matches,
    () => false
  );
  const [layers, set] = useState<Layers>({});
  const desktop = useRef(false);
  const forwardDialog = useRef(false);
  const destination = useRef<string | null>(null);
  /** close() has asked for the step back and the browser has not made it yet. */
  const closing = useRef(false);
  // Reload keeps the same-address entries but discards the covering UI.
  // Return to its opener once, including Find opened over a phone coach.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const layer = history.state?.tempo;
    if (layer) history.go(layer.depth === 2 ? -2 : -1);
  }, []);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((dialog?: Dialog) => {
    if (!dialog) desktop.current = !phone().matches;
    const next = { coach: !dialog || desktop.current || !!history.state?.tempo?.coach, dialog };
    if (!dialog) opener.current = document.activeElement as HTMLElement;
    if (dialog || phone().matches) {
      forwardDialog.current = false;
      const current = history.state?.tempo;
      const depth = current?.dialog ? current.depth : current ? 2 : 1;
      const state = { tempo: { ...next, depth } };
      if (current?.dialog) history.replaceState(state, "");
      else history.pushState(state, "");
    }
    set(next);
  }, []);
  // A desktop pane becomes a covering layer at the phone breakpoint.
  // Wait for any dialog above it to close before adding its own Back entry.
  useLayoutEffect(() => {
    if (!narrow || !desktop.current || !layers.coach || layers.dialog) return;
    desktop.current = false;
    history.pushState({ tempo: { coach: true, depth: 1 } }, "");
  }, [narrow, layers]);
  const close = () => {
    // A second Close before the first has landed would leave the opener too.
    if (closing.current) return;
    if (history.state?.tempo) {
      closing.current = true;
      history.back();
    } else {
      desktop.current = false;
      set({});
      opener.current?.focus();
    }
  };
  useEffect(() => {
    function restore(event: PopStateEvent) {
      closing.current = false;
      if (destination.current !== null) {
        // Find lay over a phone coach: that entry goes too, the destination belongs on the opener.
        if (event.state?.tempo) {
          closing.current = true;
          history.back();
          return;
        }
        history.pushState(null, "", destination.current);
        destination.current = null;
        return;
      }
      onBack();
      const next = event.state?.tempo ?? { coach: desktop.current };
      forwardDialog.current = !!layers.dialog && next.coach && next.depth === 1;
      if (layers.coach && !layers.dialog && !next.coach) opener.current?.focus();
      set(next);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [layers, onBack]);
  const navigate = useCallback((url: string, fullCoach: boolean) => {
    if (phone().matches || fullCoach) desktop.current = false;
    set({ coach: desktop.current });
    if (closing.current) {
      // The entry on the screen is on its way out. The destination waits for the opener.
      forwardDialog.current = false;
      destination.current = url;
    } else if (forwardDialog.current && history.state?.tempo) {
      // Return to the opener and push from there, dropping both covering entries.
      forwardDialog.current = false;
      destination.current = url;
      closing.current = true;
      history.back();
    } else if (history.state?.tempo) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }, []);
  return { ...layers, narrow, open, close, navigate };
}
