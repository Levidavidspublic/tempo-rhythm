"use client";

import { useState } from "react";

export { Strip, Waterfall, Wave } from "./world/Prints";

// Keep mounted inside the positioned control, including while unchecked.
// A task that arrives completed must first be unchecked to arm its ring.
export function Ripple({ done, className }: { done: boolean; className?: string }) {
  const [armed, setArmed] = useState(!done);
  if (!done && !armed) setArmed(true);
  if (!done || !armed) return null;
  return <span aria-hidden="true" className={`tp-world-ripple ${className ?? ""}`} />;
}
