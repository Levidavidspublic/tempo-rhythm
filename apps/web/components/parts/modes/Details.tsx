import { useLayoutEffect, useState } from "react";
import { COLUMNS, type Column } from "../../../lib/projects/board";

// Only open reading details. Account access, editor menus and source view stay deliberate.
export function useReadingDetails(advanced: boolean) {
  useLayoutEffect(() => {
    if (!advanced) return;
    const root = document.getElementById("flow-content");
    if (!root) return;
    const opened = new Set<HTMLDetailsElement>();
    function reveal() {
      for (const item of root?.querySelectorAll<HTMLDetailsElement>(
        ".dash-board li > details, .dashboards > details:last-child:not(:has(fieldset)), details.capture-from-before"
      ) ?? []) {
        if (!item.open && !opened.has(item)) {
          opened.add(item);
          item.open = true;
        }
      }
    }
    reveal();
    const observer = new MutationObserver(reveal);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const item of opened) {
        if (item.isConnected && !item.contains(document.activeElement)) item.open = false;
      }
    };
  }, [advanced]);
}

export function BoardColumns() {
  const [hidden, hide] = useState<Column[]>([]);
  const names = Object.keys(COLUMNS) as Column[];
  useLayoutEffect(() => {
    const root = document.getElementById("flow-content");
    if (!root) return;
    function apply() {
      for (const section of root?.querySelectorAll(".projects-board > section") ?? []) {
        section.toggleAttribute("data-mode-hidden",
          hidden.some(key => COLUMNS[key] === section.getAttribute("aria-label")));
      }
    }
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const section of root.querySelectorAll("[data-mode-hidden]")) section.removeAttribute("data-mode-hidden");
    };
  }, [hidden]);
  return <div>
    <p>Project board</p>
    {names.map(key => <label key={key}>
      <input type="checkbox" checked={!hidden.includes(key)}
        disabled={hidden.length === names.length - 1 && !hidden.includes(key)}
        onChange={() => hide(hidden.includes(key) ? hidden.filter(column => column !== key) : [...hidden, key])} />
      {COLUMNS[key]}
    </label>)}
  </div>;
}
