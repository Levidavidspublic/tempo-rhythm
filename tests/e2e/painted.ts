import type { Page } from "@playwright/test";

/** Text lines on the screen now: where they are and what they say. */
function lines(page: Page) {
  return page.evaluate(() => {
    const found: { text: string; x: number; y: number; w: number; h: number }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement;
      if (!el || !node.textContent?.trim() || el.closest("svg, script, style, nextjs-portal, [aria-hidden=true]")) continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width < 4 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (top && !top.contains(el) && !el.contains(top)) continue; // under the sticky header
        found.push({ text: node.textContent.trim().slice(0, 40), x: r.left, y: r.top, w: r.width, h: r.height });
      }
    }
    return found;
  });
}

/**
 * Contrast as it is painted: two pictures of the screen, with and without its letters. For each line
 * the letter is the middle colour of its strokes, and the ground is the worst pixel behind them.
 */
export async function paintedContrast(page: Page) {
  // The dev server's own badge lies over the page.
  await page.addStyleTag({ content: "nextjs-portal { display: none }" });
  const at = await lines(page);
  const withText = (await page.screenshot({ animations: "disabled", caret: "hide" })).toString("base64");
  const style = await page.addStyleTag({
    content: "*, *::before, *::after, ::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; transition: none !important; }",
  });
  const without = (await page.screenshot({ animations: "disabled", caret: "hide" })).toString("base64");
  await style.evaluate((el) => (el as HTMLElement).remove());
  return page.evaluate(
    async ({ at, pictures }) => {
      const [full, bare] = await Promise.all(
        pictures.map(async (data) => {
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const paint = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true });
          if (!paint) throw new Error("no canvas");
          paint.drawImage(image, 0, 0);
          return paint.getImageData(0, 0, image.width, image.height);
        })
      );
      if (!full || !bare) throw new Error("no picture");
      const scale = full.width / innerWidth;
      const light = (d: Uint8ClampedArray, i: number) =>
        [0.2126, 0.7152, 0.0722].reduce((sum, weight, c) => {
          const v = (d[i + c] ?? 0) / 255;
          return sum + weight * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        }, 0);
      return at.map((line) => {
        const strokes: { letter: number; ground: number }[] = [];
        const changed = (x: number, y: number) => {
          const i = (y * full.width + x) * 4;
          return [0, 1, 2].reduce((n, c) => n + Math.abs((full.data[i + c] ?? 0) - (bare.data[i + c] ?? 0)), 0);
        };
        const [left, right] = [Math.ceil(line.x * scale) + 1, Math.floor((line.x + line.w) * scale) - 1];
        const [top, bottom] = [Math.ceil(line.y * scale) + 1, Math.floor((line.y + line.h) * scale) - 1];
        let most = 0;
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) most = Math.max(most, changed(x, y));
        for (let y = top; y < bottom; y++)
          for (let x = left; x < right; x++) {
            // The heart of a stroke, not its soft edge.
            if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a = 0, b = 0]) => changed(x + a, y + b) < most * 0.6)) continue;
            const i = (y * full.width + x) * 4;
            strokes.push({ letter: light(full.data, i), ground: light(bare.data, i) });
          }
        const letters = strokes.map((s) => s.letter).sort((a, b) => a - b);
        const letter = letters[letters.length >> 1] ?? 0;
        const contrast = strokes.map((s) => (Math.max(letter, s.ground) + 0.05) / (Math.min(letter, s.ground) + 0.05));
        return { text: line.text, strokes: strokes.length, contrast: Math.round(Math.min(...contrast) * 100) / 100 };
      });
    },
    { at, pictures: [withText, without] }
  );
}
