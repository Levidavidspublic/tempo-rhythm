import type { ComponentProps } from "react";
export function Glass({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={"water-glass " + className} {...props} />;
}
