// Sample locally twice a second. Per-tile history keeps playing video out of the vote.
const cols = 32;
const rows = 18;
const side = 20;
const width = cols * side;
const height = rows * side;

export class Changes {
  private base?: Uint8Array;
  private last?: Uint8Array;
  private quietAt = new Float64Array(width * height);
  private canvas = document.createElement("canvas");

  sample(source: HTMLVideoElement, reset = false, now = performance.now()) {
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
      this.quietAt.fill(0);
      return false;
    }
    // Motion is relative to the previous sample. A change is always relative
    // to the last picture sent, even after typing, scrolling or a transition.
    const tiles = new Map<number, number[]>();
    for (let i = 0; i < grey.length; i++) {
      const x = i % width,
        y = Math.floor(i / width);
      const tile = Math.floor(y / side) * cols + Math.floor(x / side);
      if (Math.abs(grey[i] - prev[i]) >= 10) this.quietAt[i] = now + 5000;
      if (Math.abs(grey[i] - this.base[i]) < 14) continue;
      const pixels = tiles.get(tile);
      if (pixels) pixels.push(i);
      else tiles.set(tile, [i]);
    }

    // Treat adjoining changes as one area. A camera that opens later can
    // have a still background around a moving face. Other areas stay independent.
    const scale = (source.videoWidth || source.width) / width;
    for (const start of tiles.keys()) {
      const group = new Set([start]);
      let motionLeft = width,
        motionRight = 0,
        pixels = 0,
        darker = 0,
        left = width,
        right = 0,
        top = height,
        bottom = 0;
      for (const tile of group) {
        const changed = tiles.get(tile)!;
        tiles.delete(tile);
        for (const next of [tile - cols, tile + cols, tile - 1, tile + 1]) {
          if (tiles.has(next) && Math.abs((next % cols) - (tile % cols)) <= 1) group.add(next);
        }
        for (const i of changed) {
          const x = i % width,
            y = Math.floor(i / width);
          if (this.quietAt[i] > now) {
            motionLeft = Math.min(x, motionLeft);
            motionRight = Math.max(x, motionRight);
            continue;
          }
          pixels++;
          if (grey[i] < this.base[i]) darker++;
          left = Math.min(x, left);
          right = Math.max(x, right);
          top = Math.min(y, top);
          bottom = Math.max(y, bottom);
        }
      }
      // Moving pixels never count. A blinking caret beside a settled name
      // need not delay the rest of the group.
      if (!pixels || (motionRight - motionLeft) * scale > 4) continue;
      if (group.size >= 7 && pixels >= 21) return true;
      // A new name adds ink. Clock digits replace ink, a caret is narrow,
      // and a solid indicator fills the whole rectangle.
      const w = right - left + 1,
        h = bottom - top + 1,
        density = pixels / (w * h);
      if (
        w * scale >= 22 &&
        h * scale >= 7 &&
        pixels >= 12 &&
        density >= 0.1 &&
        density < 0.9 &&
        Math.min(darker, pixels - darker) <= pixels * 0.1
      )
        return true;
    }
    return false;
  }
}

export const shareLimit = 60;
export const gap = 10_000;
