// Both readers call this only after their existing permission checks.
export function readingRate() {
  if (typeof document === "undefined") return 1;
  return Number(document.querySelector<HTMLElement>("[data-looks]")?.dataset.speechRate) || 1;
}
