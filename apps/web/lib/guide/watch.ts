// Sample locally twice a second. Only a settled change in several neighbouring
// tiles is worth a request. Per-tile history keeps a playing video out of the vote.
const cols = 32;
const rows = 18;
const side = 5;
const width = cols * side;
const height = rows * side;

export class Changes {
  private base?: Uint8Array;
  private last?: Uint8Array;
  private still = new Uint8Array(cols * rows);
  private moving = new Uint8Array(cols * rows);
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
      this.base = grey.slice();
      this.still.fill(4);
      return false;
    }
    const votes = new Uint8Array(cols * rows);
    for (let tile = 0; tile < votes.length; tile++) {
      const origin = (tile % cols) * side + Math.floor(tile / cols) * side * width;
      let changed = 0,
        motion = 0;
      for (let j = 0; j < side * side; j++) {
        const i = origin + Math.floor(j / side) * width + (j % side);
        if (Math.abs(grey[i] - prev[i]) >= 10) motion++;
        if (Math.abs(grey[i] - this.base[i]) >= 14) changed++;
      }
      if (motion >= 2) {
        if (this.still[tile] < 4) this.moving[tile] = 1;
        this.still[tile] = 0;
      } else if (this.still[tile] < 4) this.still[tile]++;
      if (this.still[tile] < 4) continue;
      if (this.moving[tile]) {
        // Rebase just the part that was animated once it stops.
        for (let y = origin; y < origin + side * width; y += width)
          this.base.set(grey.subarray(y, y + side), y);
        this.moving[tile] = 0;
      } else if (changed >= 3) votes[tile] = 1;
    }
    // Require a cluster, so separate clocks, cursors and spinners cannot add up.
    for (let y = 0; y <= rows - 4; y++)
      for (let x = 0; x <= cols - 5; x++) {
        let total = 0;
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 5; i++) total += votes[(y + j) * cols + x + i];
        if (total >= 7) return true;
      }
    return false;
  }
}

export const shareLimit = 60;
export const gap = 10_000;
