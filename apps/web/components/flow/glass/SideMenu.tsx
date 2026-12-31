import type { ComponentProps } from "react";
import { Drop } from "./Dock";
export function SideMenu({
  place,
  children,
  ...props
}: ComponentProps<"aside"> & { place: string }) {
  return (
    <aside {...props}>
      {children}
      <Drop place={place} />
    </aside>
  );
}
