import type { ComponentProps } from "react";
export function Quiet({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button type="button" className={"water-quiet " + className} {...props} />
  );
}
