import type React from "react";
import { cn } from "@/lib/utils";

type SoftCardProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Soft Editorial card: generous padding, subtle inner shadow (see globals `.grain-bg` on ancestors).
 */
export function SoftCard({ className, ...props }: SoftCardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-input/10 bg-card p-8 text-card-foreground shadow-[inset_0_1px_0_color-mix(in_srgb,_var(--tp-highlight)_65%,_transparent),inset_0_-2px_12px_color-mix(in_srgb,_var(--tp-shade)_6%,_transparent)] dark:border-input/10 dark:shadow-[inset_0_1px_0_color-mix(in_srgb,_var(--tp-highlight)_6%,_transparent),inset_0_-2px_16px_color-mix(in_srgb,_var(--tp-shade)_35%,_transparent)]",
        className,
      )}
      {...props}
    />
  );
}
