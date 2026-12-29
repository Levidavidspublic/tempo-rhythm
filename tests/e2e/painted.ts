import type { Page } from "@playwright/test";

type Line = { text: string; x: number; y: number; w: number; h: number };

/** Lines of text: those whole on the screen now, or with `all` those of the whole page. */
export function lines(page: Page, all = false): Promise<Line[]> {
  return page.evaluate((all) => {
    const found: { text: string; x: number; y: number; w: number; h: number }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement;
      if (!el || !node.textContent?.trim() || el.closest("svg, script, style, nextjs-portal, .tf-trap, [aria-hidden=true]")) continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width < 4) continue;
        if (!all) {
          if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (top && !top.contains(el) && !el.contains(top)) continue; // under the sticky header
        }
        found.push({ text: node.textContent.trim().slice(0, 40), x: r.left, y: r.top, w: r.width, h: r.height });
      }
    }
    return found;
  }, all);
}

/** Reads the whole page, screen by screen. A text that was on no screen is a fault of its own. */
export async function wholePageContrast(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const { height, step } = await page.evaluate(() => {
    const head = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
    return { height: document.documentElement.scrollHeight, step: Math.max(200, innerHeight - head - 160) };
  });
  const read: { text: string; strokes: number; contrast: number }[] = [];
  for (let top = 0; top < height; top += step) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top);
    read.push(...(await paintedContrast(page)));
  }
  const seen = new Set(read.map((line) => line.text));
  const missed = (await lines(page, true)).filter((line) => !seen.has(line.text)).map((line) => line.text);
  return { read, missed };
}

/**
 * Contrast as it is painted: two pictures of the screen, with and without its letters. For each line
 * the letter is the middle colour of its strokes, and the ground is the worst pixel behind them.
 * Letters too thin to have a heart are measured by their strongest pixels. A line of which nothing is
 * painted has a contrast of 1, the lowest there is: what was not measured never passes.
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
          // Chromium decodes directly into bytes without a JS callback per PNG byte.
          const bytes = (Uint8Array as typeof Uint8Array & { fromBase64(s: string): Uint8Array<ArrayBuffer> }).fromBase64(data);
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
        const [left, right] = [Math.ceil(line.x * scale) + 1, Math.floor((line.x + line.w) * scale) - 1];
        const [top, bottom] = [Math.ceil(line.y * scale) + 1, Math.floor((line.y + line.h) * scale) - 1];
        // Cache RGB differences including the one-pixel border used by the stroke test.
        const stride = right - left + 2;
        const delta = new Uint16Array(stride * Math.max(0, bottom - top + 2));
        const index = (x: number, y: number) => (y - top + 1) * stride + x - left + 1;
        let most = 0;
        for (let y = top - 1; y <= bottom; y++)
          for (let x = left - 1; x <= right; x++) {
            const i = (y * full.width + x) * 4;
            let change = 0;
            for (let c = 0; c < 3; c++) change += Math.abs((full.data[i + c] ?? 0) - (bare.data[i + c] ?? 0));
            delta[index(x, y)] = change;
            if (x >= left && x < right && y >= top && y < bottom) most = Math.max(most, change);
          }
        const offsets = [0, 1, -1, stride, -stride];
        for (let y = top; y < bottom; y++)
          for (let x = left; x < right; x++) {
            // The heart of a stroke, not its soft edge.
            const pixel = index(x, y);
            if (offsets.some((offset) => (delta[pixel + offset] ?? 0) < most * 0.6)) continue;
            const i = (y * full.width + x) * 4;
            strokes.push({ letter: light(full.data, i), ground: light(bare.data, i) });
          }
        const thin = strokes.length === 0;
        for (let y = top; thin && most > 0 && y < bottom; y++)
          for (let x = left; x < right; x++) {
            if ((delta[index(x, y)] ?? 0) < most * 0.9) continue;
            const i = (y * full.width + x) * 4;
            strokes.push({ letter: light(full.data, i), ground: light(bare.data, i) });
          }
        const letters = strokes.map((s) => s.letter).sort((a, b) => a - b);
        const letter = letters[letters.length >> 1] ?? 0;
        const contrast = strokes.map((s) => (Math.max(letter, s.ground) + 0.05) / (Math.min(letter, s.ground) + 0.05));
        const lowest = contrast.reduce((low, one) => Math.min(low, one), contrast[0] ?? 1);
        return { text: line.text, strokes: strokes.length, contrast: Math.round(lowest * 100) / 100 };
      });
    },
    { at, pictures: [withText, without] }
  );
}
