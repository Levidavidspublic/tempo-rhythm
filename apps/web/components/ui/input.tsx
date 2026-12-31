import { WritingInput } from "@/components/coach-crisis/WritingField";
import type * as React from "react";
import { cn } from "@/lib/utils";

// Browser history knows the URL, but only the app knows who owns a draft.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <WritingInput
      type={type}
      autoComplete="off"
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-base font-normal transition-shadow selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
        "aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  );
}

export { Input };
