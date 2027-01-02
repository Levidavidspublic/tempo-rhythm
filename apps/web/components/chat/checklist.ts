import { createContext } from "react";

// The renderer can offer a handoff, never a write. Only Coach owns the draft.
export const ReviewChecklist = createContext<((items: string[]) => void) | null>(null);

export function restoredItems(raw: string | undefined, text: string): string[] | undefined {
  if (!raw) return;
  try {
    const items = JSON.parse(raw);
    if (Array.isArray(items) && items.length && items.every(item => typeof item === "string" && item.trim())
      && items.join("\n") === text) return items;
  } catch { /* The unstructured text is still editable. */ }
}
