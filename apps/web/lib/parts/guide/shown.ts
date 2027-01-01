// Whether the figure is shown, small or large. Kept on this device only, never on the server.
export type Size = "small" | "large" | "gone";
const key = "tempo:guide:size";
const listeners = new Set<() => void>();
let now: Size | undefined;

export function size(): Size {
  if (now) return now;
  try {
    const kept = localStorage.getItem(key);
    now = kept === "gone" || kept === "large" ? kept : "small";
  } catch {
    now = "small";
  }
  return now;
}

/** Gone stays gone until it is called back. Blocked storage still works until the next reload. */
export function show(next: Size) {
  now = next;
  try {
    localStorage.setItem(key, next);
  } catch {
    // This visit only.
  }
  for (const tell of listeners) tell();
}

export function watch(tell: () => void) {
  listeners.add(tell);
  const other = (event: StorageEvent) => {
    if (event.key !== key) return;
    now = undefined;
    tell();
  };
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("storage", other);
  };
}
