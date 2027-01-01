import { WritingArea } from "@/components/coach-crisis/WritingField";
import type * as React from "react";
import { cn } from "@/lib/utils";

// Browser history knows the URL, but only the app knows who owns a draft.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <WritingArea
      autoComplete="off"
      data-slot="textarea"
      className={cn(
        "flex min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-base/relaxed font-normal transition-shadow placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
