import { useState } from "react";
export function Row({ title, onDone }: { title: string; onDone: () => void }) {
  const [done, set] = useState(false);
  return (
    <button
      type="button"
      className="water-row"
      disabled={done}
      data-done={done}
      onClick={(e) => {
        const reduce =
          matchMedia("(prefers-reduced-motion: reduce)").matches ||
          e.currentTarget.closest("[data-still=true]");
        if (reduce) onDone();
        else set(true);
      }}
      onAnimationEnd={(e) => {
        if (e.animationName === "water-away") onDone();
      }}
    >
      <span aria-hidden="true">{done ? "✓" : ""}</span>
      {title}
    </button>
  );
}
