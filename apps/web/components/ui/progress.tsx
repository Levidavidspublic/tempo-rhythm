"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";
import { Progress as ProgressPrimitive } from "radix-ui";

function Progress({
  className,
  value,
  max,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  // Nothing to count yet ("0 of 0") is an empty bar out of 100.
  const full = max && max > 0 ? max : 100;
  const now =
    typeof value === "number" && !Number.isNaN(value) ? Math.min(Math.max(value, 0), full) : null;
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={now}
      max={full}
      getValueLabel={(done, all) => (all === 100 ? `${Math.round(done)}%` : `${done} of ${all}`)}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--color-border)]",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full flex-1 rounded-full bg-done transition-transform data-[state=indeterminate]:w-1/3 data-[state=indeterminate]:animate-pulse"
        // No value: a short piece that breathes, so it does not look like an amount.
        style={now === null ? undefined : { transform: `translateX(-${100 - (now / full) * 100}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
