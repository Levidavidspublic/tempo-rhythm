import { WritingInput } from "@/components/coach-crisis/WritingField";
import type { ComponentProps } from "react";
export function Field({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="water-field">
      {label}
      <WritingInput autoComplete="off" {...props} />
    </label>
  );
}
