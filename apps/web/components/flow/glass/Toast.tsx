import type { ReactNode } from "react";
export function Toast({ children }: { children: ReactNode }) {
  return <output className="water-toast">{children}</output>;
}
