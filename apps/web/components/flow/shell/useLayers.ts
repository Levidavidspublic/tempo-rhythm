import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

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
export function useLayers() {
  const narrow = useSyncExternalStore(
    watch,
    () => phone().matches,
    () => false
  );
  const [layers, set] = useState<Layers>({});
  const desktop = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((dialog?: Dialog) => {
    if (!dialog) desktop.current = !phone().matches;
    const next = { coach: !dialog || desktop.current || !!history.state?.tempo?.coach, dialog };
    if (!dialog) opener.current = document.activeElement as HTMLElement;
    if (dialog || phone().matches) {
      if (history.state?.tempo?.dialog) history.replaceState({ tempo: next }, "");
      else history.pushState({ tempo: next }, "");
    }
    set(next);
  }, []);
  const close = () => {
    if (history.state?.tempo) history.back();
    else {
      desktop.current = false;
      set({});
      opener.current?.focus();
    }
  };
  useEffect(() => {
    function restore(event: PopStateEvent) {
      const next = event.state?.tempo ?? { coach: desktop.current };
      if (layers.coach && !layers.dialog && !next.coach) opener.current?.focus();
      set(next);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [layers]);
  const navigate = useCallback((url: string, fullCoach: boolean) => {
    if (phone().matches || fullCoach) desktop.current = false;
    set({ coach: desktop.current });
    if (history.state?.tempo) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }, []);
  return { ...layers, narrow, open, close, navigate };
}
