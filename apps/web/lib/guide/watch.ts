// Sample locally twice a second. Moving pixels never vote.
const quietMs = 5000;
const cols = 32;
const rows = 18;
const side = 20;
const width = cols * side;
const height = rows * side;

function* regions(tiles: Set<number>) {
  for (const start of tiles) {
    const group = new Set([start]);
    for (const tile of group) {
      tiles.delete(tile);
      for (const next of [tile - cols, tile + cols, tile - 1, tile + 1])
        if (tiles.has(next) && Math.abs((next % cols) - (tile % cols)) <= 1) group.add(next);
    }
    yield group;
  }
}

export class Changes {
  private base?: Uint8Array;
  private last?: Uint8Array;
  private quietAt = new Float64Array(width * height);
  private movingSince = new Float64Array(width * height);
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
      if (Math.abs(grey[i] - prev[i]) >= 10) {
        if (this.quietAt[i] <= now) this.movingSince[i] = now;
        this.quietAt[i] = now + quietMs;
      }
      // After motion spanning a full look interval, count a closed video
      // even if it reveals the original page. Ignore brief overlays.
      const video = this.quietAt[i] - quietMs - this.movingSince[i] >= gap;
      if (!video && Math.abs(grey[i] - this.base[i]) < 14) continue;
      const pixels = tiles.get(tile);
      if (pixels) pixels.push(i);
      else tiles.set(tile, [i]);
    }

    // A newly opened video can change a whole surface, including its backdrop.
    // Identify that dense surface separately so touching text stays independent.
    const dense = new Set<number>();
    for (const [tile, points] of tiles) if (points.length >= side * side * 0.65) dense.add(tile);
    const videoTiles = new Set<number>();
    for (const group of regions(dense)) {
      let moving = 0;
      for (const tile of group)
        for (const i of tiles.get(tile)!) if (this.quietAt[i] > now) moving++;
      if (moving < 3 * side * side) continue;
      // Include partial edge tiles when the video does not align with the grid.
      for (const tile of group)
        for (const y of [-cols, 0, cols])
          for (const x of [-1, 0, 1])
            if ((tile % cols) + x >= 0 && (tile % cols) + x < cols) videoTiles.add(tile + y + x);
    }
    for (const tile of videoTiles) tiles.delete(tile);

    // Exclude moving pixels and their immediate neighbours before grouping
    // the still changes. A spinner cannot veto its surrounding paragraph.
    const until = this.quietAt;
    for (const [tile, points] of tiles) {
      const still = points.filter(
        (i) =>
          until[i] <= now &&
          !(
            until[i - 1] > now ||
            until[i + 1] > now ||
            until[i - width] > now ||
            until[i + width] > now
          )
      );
      if (still.length) tiles.set(tile, still);
      else tiles.delete(tile);
    }
    const scale = (source.videoWidth || source.width) / width;
    for (const group of regions(new Set(tiles.keys()))) {
      let returned = 0,
        pixels = 0,
        darker = 0,
        left = width,
        right = 0,
        top = height,
        bottom = 0;
      for (const tile of group) {
        for (const i of tiles.get(tile)!) {
          const x = i % width,
            y = Math.floor(i / width);
          if (Math.abs(grey[i] - this.base[i]) < 14) {
            returned++;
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
      // A spinner can run for a long time too. Only count a return to the
      // original picture if a video-sized area moved.
      if (returned >= 7 * side * side || (group.size >= 7 && pixels >= 21)) return true;
      if (pixels < 12) continue;
      // A new name adds ink. Clock digits replace ink, a caret is narrow,
      // and a solid indicator fills the whole rectangle.
      const w = right - left + 1,
        h = bottom - top + 1,
        density = pixels / (w * h);
      if (
        w * scale >= 22 &&
        h * scale >= 7 &&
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
