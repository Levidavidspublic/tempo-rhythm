import type { ComponentProps } from "react";
export function Lit({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button type="button" className={"water-lit " + className} {...props} />
  );
}
