import { useCallback, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui";

// Keep the editor mounted. The native modal makes everything behind it inert.
export function PageCover() {
  const panel = useRef<HTMLDialogElement>(null);
  const restore = useRef<() => void>(() => {});
  const cover = useCallback(() => {
    if (panel.current?.open) return;
    const prior = document.activeElement as HTMLElement;
    const field = prior instanceof HTMLTextAreaElement || prior instanceof HTMLInputElement ? prior : null;
    const start = field?.selectionStart;
    const end = field?.selectionEnd;
    const selection = document.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    restore.current = () => {
      prior.focus({ preventScroll: true });
      if (field && start != null && end != null) field.setSelectionRange(start, end);
      else if (prior.isContentEditable && range && selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    };
    if (panel.current) {
      panel.current.style.colorScheme = document.querySelector('.tf[data-zen-theme="dark"]') ? "dark" : "light";
      panel.current.showModal();
    }
  }, []);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key !== "F8" || event.repeat || event.isComposing) return;
      event.preventDefault();
      cover();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [cover]);
  return <>
    <Button aria-label="Cover page" aria-keyshortcuts="F8"
      onMouseDown={event => event.preventDefault()} onClick={cover}>Cover page<span className="cover-shortcut"> · F8</span></Button>
    {typeof document !== "undefined" && createPortal(
      <dialog ref={panel} aria-label="Page covered"
        onCancel={event => { event.preventDefault(); panel.current?.close(); restore.current(); }}
        style={{ inset: 0, margin: 0, padding: "1rem", width: "100%", height: "100%",
          maxWidth: "none", maxHeight: "none", background: "Canvas", color: "CanvasText",
          border: 0, textAlign: "center", fontSize: "1.25rem" }}>
        <p>This hides your page from glances. It doesn’t lock it.</p>
        <button type="button" style={{ padding: "1rem", border: "1px solid currentColor" }}
          onClick={() => { panel.current?.close(); restore.current(); }}>Show page</button>
      </dialog>, document.body)}
  </>;
}
