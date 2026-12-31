/** Tells the page that another person can be here now. What the last one wrote must not show. */
export function personChanged() {
  // A render can be the first to know, and nothing may be drawn from inside a render.
  if (typeof document !== "undefined")
    queueMicrotask(() => document.dispatchEvent(new Event("tempo:person-changed")));
}
