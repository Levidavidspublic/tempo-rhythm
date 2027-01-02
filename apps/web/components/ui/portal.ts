/**
 * Where a part that floats is put. Tempo's tokens, theme and text size live on the Workspace
 * element, not on the page, so a menu or dialog put on `body` would lose them. Inside the
 * screen's own fieldset it is also switched off while a save is running.
 * Outside the Workspace this is undefined, and Radix uses `body` as before. It is undefined too
 * when there is no real page to look in.
 */
export function portalHome(): HTMLElement | undefined {
  if (typeof document === "undefined" || typeof document.querySelector !== "function")
    return undefined;
  return (
    document.querySelector<HTMLElement>('.tf[data-covered="true"] .side-coach > fieldset') ??
    document.querySelector<HTMLElement>(".tf .content > fieldset") ??
    document.querySelector<HTMLElement>(".tf") ??
    undefined
  );
}
