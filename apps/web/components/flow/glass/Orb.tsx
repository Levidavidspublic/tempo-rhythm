import type { ReactNode } from "react";
export function Orb({
  elapsed,
  paused,
  children,
}: {
  elapsed: number;
  paused: boolean;
  children: ReactNode;
}) {
  return (
    <div className="focus-orb" data-paused={paused} role="timer" dir="ltr">
      {[1, 2].map((n) => (
        <i
          aria-hidden="true"
          key={n}
          style={{ top: 0, translate: "0 "+(36 - ((elapsed % 60000) / 1000) * 0.35) + "%" }}
        />
      ))}
      <strong className="feature">{children}</strong>
    </div>
  );
}
