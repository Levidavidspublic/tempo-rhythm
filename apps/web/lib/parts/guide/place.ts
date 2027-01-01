// Where the small figure may stand. It never lies over something that can be pressed or written in.
export type Box = { left: number; top: number; right: number; bottom: number };
export type Spot = { left: number; top: number; scale: number };

export const apart = (a: Box, b: Box, gap = 4) =>
  a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top;
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** The free place nearest the lower corner. Full size first, then smaller. Null: there is no room, so it waits. */
export function choose(area: Box, full: { width: number; height: number }, press: readonly Box[], words: readonly Box[],
  rtl = false, before?: Spot | null): Spot | null {
  for (const scale of [1, 0.72]) {
    const width = full.width * scale, height = full.height * scale;
    let best: Spot | null = null, cost = Number.POSITIVE_INFINITY;
    const near = area.right - width, far = area.left;
    for (const [side, left] of (rtl ? [far, near] : [near, far]).entries()) {
      for (let top = area.bottom - height; top >= area.top; top -= 16) {
        const box = { left, top, right: left + width, bottom: top + height };
        if (!press.every((other) => apart(box, other))) continue;
        const covered = words.reduce((sum, other) => sum + shared(box, other), 0) / (width * height);
        const stays = before && before.scale === scale && Math.abs(before.left - left) < 2 && Math.abs(before.top - top) < 17;
        const price = covered * 900 + (area.bottom - height - top) + side * 140 - (stays ? 60 : 0);
        if (price < cost) [best, cost] = [{ left, top, scale }, price];
      }
    }
    if (best) return best;
  }
  return null;
}
