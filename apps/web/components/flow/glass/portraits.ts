export const companions = ["Liora", "Marit", "Aron", "Idris", "Juno", "Tavi", "Tamsin", "Nilo", "Ayo", "Bram", "Dalia", "Emil"];

// Next rewrites the stylesheet URLs to static media on both app surfaces.
// Standalone renderers without the stylesheet use the public files.
export function portrait(name: string) {
  const face = companions.includes(name) ? name : "Liora";
  const url = typeof document === "undefined" ? "" :
    getComputedStyle(document.documentElement).getPropertyValue(`--portrait-${face}`).trim();
  const src = url.match(/^url\(["']?([^"')]+)["']?\)$/)?.[1];
  if (!src) return `/people/${face}.webp`;
  // Unregistered CSS properties preserve relative paths, even after getComputedStyle.
  const sheet = Array.from(document.styleSheets).find(s => s.href?.includes("/_next/static/chunks/"));
  return new URL(src, sheet?.href ?? document.baseURI).href;
}

/** The figure this person chose for the Coach. Only its name is kept, on this device. */
export function portraitOf(uid: string, mock: boolean) {
  let name = "";
  try {
    name = localStorage.getItem(`tempo:coach:${mock ? "practice" : "live"}:${uid}.portrait`) ?? "";
  } catch {
    // No store on this device. The first figure is as good.
  }
  return companions.includes(name) ? name : companions[0];
}
