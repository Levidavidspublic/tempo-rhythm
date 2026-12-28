"use client";

import { useState } from "react";

export { Strip, Waterfall, Wave } from "./world/Prints";

// Keep mounted inside the positioned control, including while unchecked.
// A task that arrives completed must first be unchecked to arm its ring.
export function Ripple({ done, className }: { done: boolean; className?: string }) {
  const [armed, setArmed] = useState(!done);
  if (!done && !armed) setArmed(true);
  if (!done || !armed) return null;
  return <span aria-hidden="true" className={className ? `tp-world-ripple ${className}` : "tp-world-ripple"} />;
}

// For controls that move between lists, pass the returned callback to run(write, after).
// Capture before React restores the controlled input or replaces the row.
export function completionRipple(input: HTMLInputElement) {
  if (!input.checked || input.closest('[data-still="true"]')) return;
  const { left, top, width, height } = input.getBoundingClientRect();
  const doc = input.ownerDocument;
  return () => {
    if (input.closest('[data-still="true"]') || doc.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ring = doc.createElement("span");
    ring.className = "tp-world-ripple";
    ring.setAttribute("aria-hidden", "true");
    Object.assign(ring.style, {
      position: "fixed", inset: "auto", boxSizing: "border-box", zIndex: "50",
      left: `${left - 5}px`, top: `${top - 5}px`,
      width: `${width + 10}px`, height: `${height + 10}px`,
    });
    doc.body.append(ring);
    // Also release on cancellation, or immediately if transitions are unavailable.
    void Promise.allSettled(ring.getAnimations().map(a => a.finished)).then(() => ring.remove());
  };
}
