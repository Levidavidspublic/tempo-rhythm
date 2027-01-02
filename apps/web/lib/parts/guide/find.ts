import type { Target } from "./tours";

const selectors = {
  button: "button, [role=button], a[href]",
  textbox: "textarea, input:not([type]), input[type=text], input[type=search], [role=textbox]",
};
const clean = (text?: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

export function nameOf(element: HTMLElement): string {
  const label = element.getAttribute("aria-label");
  if (clean(label)) return clean(label);
  const by = element.getAttribute("aria-labelledby");
  if (by) return clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "));
  const labels = (element as HTMLInputElement).labels;
  if (labels?.length) return clean(labels[0].textContent);
  return clean(element.textContent) || clean(element.getAttribute("title"));
}

export const seen = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";

/** Every visible match. The figure's own buttons never count. */
export function all(target: Target, root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selectors[target.role])].filter((element) => {
    if (element.closest("[data-guide]")) return false;
    const name = nameOf(element);
    return (typeof target.name === "string" ? name === target.name : target.name.test(name)) && seen(element);
  });
}
export function find(target: Target, root?: ParentNode): HTMLElement | undefined {
  const found = all(target, root);
  return target.last ? found.at(-1) : found[0];
}
