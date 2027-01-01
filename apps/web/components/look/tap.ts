import type { MouseEvent as Press } from "react";

let last = { x: 0, y: 0, at: 0 };
/** The second of two quick presses in the same place. A double tap means the first one twice, never a new thing that has
    come to lie under the finger. Keys always count. */
export function secondTap(event: Press | MouseEvent) {
  if (!event.detail) return false;
  const was = last;
  last = { x: event.clientX, y: event.clientY, at: Date.now() };
  return event.detail > 1 || (last.at - was.at < 400 && Math.hypot(last.x - was.x, last.y - was.y) < 24);
}
/** After a choice in a menu the page comes back under the finger. A second tap on the same spot then does nothing. */
export function dropSecondTap(at?: { x: number; y: number }) {
  // Chosen with the keyboard: there is no finger on the page.
  if (!at) return;
  const stop = (event: MouseEvent) => {
    if (!event.detail || Math.hypot(event.clientX - at.x, event.clientY - at.y) > 24) return;
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("click", stop, true);
  setTimeout(() => document.removeEventListener("click", stop, true), 380);
}
