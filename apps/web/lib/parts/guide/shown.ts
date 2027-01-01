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

// Whether he talks while he shows. On until this person switches it off, on this device.
const soundKey = (person: string) => "tempo:guide:sound:" + person;
let muted: { person: string; off: boolean } | undefined;
export function talks(person: string): boolean {
  if (muted?.person === person) return !muted.off;
  let off = false;
  try {
    off = localStorage.getItem(soundKey(person)) === "off";
  } catch {
    // On, as for everybody who never chose.
  }
  muted = { person, off };
  return !off;
}
export function letTalk(person: string, on: boolean) {
  muted = { person, off: !on };
  try {
    localStorage.setItem(soundKey(person), on ? "on" : "off");
  } catch {
    // This visit only.
  }
  for (const tell of listeners) tell();
}
