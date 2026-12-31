// Offline fallback for straight, high-contrast machine print. Match the shape of
// each separated character against fonts on this device. Never infer a missing
// word or digit. Leave uncertain characters marked for the reader to check.
type Span = [number, number];
function spans(length: number, ink: (i: number) => boolean, gap = 0) {
  const runs: Span[] = [];
  for (let i = 0; i < length; i++) {
    if (!ink(i)) continue;
    const last = runs.at(-1);
    if (last && i <= last[1] + gap) last[1] = i + 1;
    else runs.push([i, i + 1]);
  }
  return runs;
}

function scan(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  const { data } = ctx.getImageData(0, 0, width, height);
  const mask = new Uint8Array(width * height);
  const rows = new Uint8Array(height);
  for (let p = 0; p < mask.length; p++) {
    if (data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2] < 405) {
      mask[p] = 1;
      rows[Math.floor(p / width)] = 1;
    }
  }
  return spans(height, (y) => !!rows[y], 2).map(([top, bottom]) => {
    const columns = new Uint8Array(width);
    for (let y = top; y < bottom; y++)
      for (let x = 0; x < width; x++) columns[x] |= mask[y * width + x];
    const glyphs = spans(width, (x) => !!columns[x]).map(([left, right]) => {
      let t = bottom,
        b = top;
      for (let x = left; x < right; x++)
        for (let y = top; y < bottom; y++) {
          if (!mask[y * width + x]) continue;
          t = Math.min(t, y);
          b = Math.max(b, y + 1);
        }
      const w = right - left,
        h = b - t;
      const shape = new Uint8Array(12 * 16);
      for (let i = 0; i < shape.length; i++) {
        const y = t + Math.floor(((Math.floor(i / 12) + 0.5) * h) / 16);
        const x = left + Math.floor((((i % 12) + 0.5) * w) / 12);
        shape[i] = mask[y * width + x];
      }
      return { left, right, shape, ratio: w / h };
    });
    return { glyphs, height: bottom - top };
  });
}

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  return ctx;
}

export function printedText(image: ImageBitmap) {
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const ctx = surface(image.width * scale, image.height * scale);
  ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const lines = scan(ctx);
  if (
    !lines.length ||
    lines.length > 80 ||
    lines.some((l) => l.height < 7 || l.glyphs.length > 150)
  )
    throw Error();
  const sample = surface(64, 64);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:!?/-";
  const letters = ["sans-serif", "serif", "monospace"].flatMap((font) =>
    [...alphabet].flatMap((char) => {
      sample.fillStyle = "white";
      sample.fillRect(0, 0, 64, 64);
      sample.font = "32px " + font;
      sample.fillStyle = "black";
      sample.fillText(char, 5, 45);
      const glyph = scan(sample)[0]?.glyphs[0];
      return glyph ? [{ ...glyph, char }] : [];
    }),
  );
  let uncertain = 0,
    total = 0;
  const output = lines
    .map(({ glyphs, height }) =>
      glyphs
        .map((glyph, i) => {
          let error = 0.19,
            char = "�";
          for (const letter of letters) {
            let score = Math.abs(Math.log(letter.ratio / glyph.ratio)) * 0.2;
            for (let j = 0; j < glyph.shape.length && score < error; j++)
              if (glyph.shape[j] !== letter.shape[j]) score += 1 / glyph.shape.length;
            if (score < error) {
              error = score;
              char = letter.char;
            }
          }
          total++;
          if (char === "�") uncertain++;
          return (i && glyph.left - glyphs[i - 1].right > height * 0.36 ? " " : "") + char;
        })
        .join(""),
    )
    .join("\n");
  if (uncertain > total / 5) throw Error();
  return output;
}
