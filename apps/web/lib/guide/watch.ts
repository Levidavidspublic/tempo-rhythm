// Sample locally twice a second. Per-tile history keeps playing video out of the vote.
const cols = 32;
const rows = 18;
const side = 20;
const width = cols * side;
const height = rows * side;

export class Changes {
  private base?: Uint8Array;
  private last?: Uint8Array;
  private still = new Uint8Array(cols * rows);
  private canvas = document.createElement("canvas");

  sample(source: HTMLVideoElement, reset = false) {
    const canvas = this.canvas;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    canvas.width = 0;
    const grey = new Uint8Array(width * height);
    for (let i = 0; i < grey.length; i++)
      grey[i] = (rgba[i * 4] + 2 * rgba[i * 4 + 1] + rgba[i * 4 + 2]) >> 2;
    const prev = this.last;
    this.last = grey;
    if (!prev || !this.base || reset) {
      this.base = grey;
      this.still.fill(0);
      return false;
    }
    // Motion is relative to the previous sample. A change is always relative
    // to the last picture sent, even after typing, scrolling or a transition.
    const votes = new Map<
      number,
      { left: number; right: number; top: number; bottom: number; pixels: number; darker: number }
    >();
    for (let tile = 0; tile < this.still.length; tile++) {
      const x0 = (tile % cols) * side;
      const y0 = Math.floor(tile / cols) * side;
      let left = width,
        right = 0,
        top = height,
        bottom = 0,
        pixels = 0,
        darker = 0,
        motion = 0;
      for (let y = y0; y < y0 + side; y++) {
        for (let x = x0; x < x0 + side; x++) {
          const i = y * width + x;
          if (Math.abs(grey[i] - prev[i]) >= 10) motion++;
          if (Math.abs(grey[i] - this.base[i]) < 14) continue;
          pixels++;
          if (grey[i] < this.base[i]) darker++;
          left = Math.min(x, left);
          right = Math.max(x, right);
          top = Math.min(y, top);
          bottom = y;
        }
      }
      this.still[tile] = motion >= 2 ? 0 : Math.min(2, this.still[tile] + 1);
      if (this.still[tile] === 2 && pixels >= 3)
        votes.set(tile, { left, right, top, bottom, pixels, darker });
    }
    if (!votes.size) return false;
    // A name can be smaller than one tile. Measure nearby ink in source
    // pixels so a thin caret, a clock digit or a solid indicator won't count.
    const scale = (source.videoWidth || source.width) / width;
    for (let y = 0; y <= rows - 4; y++)
      for (let x = 0; x <= cols - 5; x++) {
        let total = 0,
          left = width,
          right = 0,
          top = height,
          bottom = 0,
          pixels = 0,
          darker = 0;
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 5; i++) {
            const vote = votes.get((y + j) * cols + x + i);
            if (!vote) continue;
            total++;
            left = Math.min(vote.left, left);
            right = Math.max(vote.right, right);
            top = Math.min(vote.top, top);
            bottom = Math.max(vote.bottom, bottom);
            pixels += vote.pixels;
            darker += vote.darker;
          }
        if (total >= 7) return true;
        // Newly typed letters add ink. Replacing digits in a clock both
        // removes and adds ink, even when several digits roll over at once.
        if (Math.min(darker, pixels - darker) > pixels * 0.1) continue;
        const w = right - left + 1,
          h = bottom - top + 1;
        if (
          w * scale >= 22 &&
          h * scale >= 7 &&
          pixels >= 12 &&
          pixels < w * h * 0.9 &&
          pixels >= w * h * 0.1
        )
          return true;
      }
    return false;
  }
}

export const shareLimit = 60;
export const gap = 10_000;
