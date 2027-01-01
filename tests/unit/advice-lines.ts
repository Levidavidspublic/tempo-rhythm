// Runs inside a page: is every letter of the help card free that can be seen, and can every line be brought into view?
import type { Page } from "@playwright/test";

/**
 * Scrolls the card from its start to its end. `covered`: letters under the numbers beside the field.
 * `missed`: lines that were never whole in sight. `lines`: how many there are.
 */
export const adviceLines = (page: Page) => page.evaluate(async () => {
  const card = document.querySelector("[data-writing-help]")!;
  const bar = document.querySelector("[data-writing-contacts]");
  // The whole page can scroll, or its body while the numbers have a row below it.
  const page = document.scrollingElement!;
  const panes: Element[] = page === document.body ? [page] : [page, document.body];
  const close = Array.from(card.querySelectorAll("button")).find((el) => el.textContent === "Close")!;
  for (let el: Element | null = close; el; el = el.parentElement)
    if (/auto|scroll/.test(getComputedStyle(el).overflowY) && !panes.includes(el)) panes.push(el);
  const letters: { node: Node; at: number }[] = [];
  const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode())
    for (let at = 0; at < node.textContent!.length; at++) if (node.textContent![at].trim()) letters.push({ node, at });
  const box = ({ node, at }: (typeof letters)[number]) => {
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    return range.getBoundingClientRect();
  };
  const seen = new Set<number>();
  const covered = new Set<string>();
  const look = () => {
    const view = visualViewport!;
    for (const [i, letter] of letters.entries()) {
      const r = box(letter);
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (y < view.offsetTop || y > view.offsetTop + view.height || panes.some((pane) => {
        if (!pane.contains(letter.node)) return false;
        const shut = getComputedStyle(document.documentElement).overflowY === "hidden";
        if (pane === document.documentElement || pane === document.body && !shut) return false;
        const p = pane.getBoundingClientRect();
        return y < p.top || y > p.bottom;
      })) continue;
      const hit = document.elementFromPoint(x, y);
      if (bar?.contains(hit)) covered.add(letter.node.textContent!.slice(0, 30));
      else if (hit && letter.node.parentElement!.contains(hit)) seen.add(i);
    }
  };
  const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
  for (const pane of panes) pane.scrollTop = 0;
  await rest(400);
  // The numbers can take their room at the first step. Small steps, so that no line is skipped.
  for (let step = 0; step < 80; step++) {
    look();
    const before = panes.map((pane) => pane.scrollTop).join();
    for (const pane of panes) pane.scrollTop += 40;
    await rest(60);
    if (panes.map((pane) => pane.scrollTop).join() === before) break;
  }
  await rest(700);
  for (const pane of panes) pane.scrollTop = pane.scrollHeight;
  await rest(400);
  look();
  const missed = new Set(letters.filter((_, i) => !seen.has(i)).map((letter) => letter.node.textContent!.slice(0, 30)));
  return { covered: [...covered], missed: [...missed], letters: letters.length > 150 };
});
export const allRead = { covered: [], missed: [], letters: true };
