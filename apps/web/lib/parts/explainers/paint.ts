import { tempoWaveColors } from "@tempo/ui/theme";
import type { Move } from "./scenes";

// Keep the printed illustrations and the exported frames on the same paper.
export const ink = tempoWaveColors.ink,
  blue = tempoWaveColors.accent,
  mist = tempoWaveColors.accentWash,
  red = tempoWaveColors.danger,
  paper = tempoWaveColors.paper;
const tau = 2 * Math.PI;
export type WidgetData =
  | { kind: "rain"; days: readonly [number, number, number, number, number, number, number] }
  | { kind: "jar" | "tide"; percent: number }
  | { kind: "beat"; bpm: number };
export const samples: WidgetData[] = [
  { kind: "rain", days: [3, 2, 6, 0, 1, 7, 4] },
  { kind: "jar", percent: 65 },
  { kind: "beat", bpm: 60 },
  { kind: "tide", percent: 45 },
];
export function widgetLabel(data: WidgetData) {
  switch (data.kind) {
    case "rain":
      return "Rain in mm · Mon to Sun · " + data.days.join(", ");
    case "beat":
      return "Metronome · " + data.bpm + " beats a minute";
    case "jar":
      return "Jar · " + data.percent + "% full";
    case "tide":
      return "Energy tide · " + data.percent + "%";
  }
}
type Frame =
  | { kind: Move; step: number; progress: number }
  | { kind: "widget"; data: WidgetData; time: number };

// Coordinates in a 600 × 360 woodblock. Motion is a pure function of local time.
export function paint(canvas: HTMLCanvasElement, f: Frame) {
  const context = canvas.getContext("2d");
  if (!context) throw Error("Drawing unavailable");
  const c = context;
  c.setTransform(canvas.width / 600, 0, 0, canvas.width / 600, 0, 0);
  c.lineWidth = 4;
  c.lineCap = "round";
  c.lineJoin = "round";
  function box(x: number, y: number, w: number, h: number, color: string = ink) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function path(color: string, ...points: number[]) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.strokeStyle = color;
    c.stroke();
  }
  function dot(x: number, y: number, r: number, color: string = ink) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fillStyle = color;
    c.fill();
  }
  function text(t: string, x: number, y: number, color: string = ink) {
    c.fillStyle = color;
    c.font = "bold 38px Georgia";
    c.textAlign = "center";
    c.fillText(t, x, y, 560);
  }
  box(0, 0, 600, (canvas.height * 600) / canvas.width, paper);
  // Distant ridges, sun seal and repeating water lines
  dot(510, 69, 34, red);
  for (const side of [0, 1]) {
    c.save();
    if (side) {
      c.translate(600, 0);
      c.scale(-1, 1);
    }
    for (let j = 0; j < 20; j++) {
      const y = 135 + j * 5;
      path(mist, 0, y, 60, y - 38, 110, y + 8, 137, y - 4, 188, y + 38);
    }
    for (let j = 0; j < 7; j++) {
      c.beginPath();
      c.arc(30, 300, 88 - j * 10, Math.PI, tau);
      c.strokeStyle = blue;
      c.stroke();
      c.beginPath();
      c.arc(130, 300, 55 - j * 8, Math.PI, tau);
      c.stroke();
    }
    c.restore();
  }
  path(ink, 82, 57, 96, 64, 111, 55);
  path(ink, 119, 38, 130, 44, 142, 36);
  function jar(level: number) {
    box(228, 64, 144, 200, mist);
    box(228, 264 - 200 * level, 144, 200 * level, blue);
    path(ink, 228, 64, 228, 264, 372, 264, 372, 64);
    for (let i = 1; i <= 4; i++) path(ink, 372, 264 - i * 50, 354, 264 - i * 50);
  }
  if (f.kind === "widget") {
    const { data: d, time: t } = f;
    if (d.kind === "rain") {
      const peak = Math.max(1, ...d.days);
      d.days.forEach((v, i) => {
        const x = 184 + 39 * i,
          h = (v / peak) * 140;
        box(x, 265 - h, 24, h, blue);
        if (v) dot(x + 12, 44 + ((t * 80 + i * 35) % (205 - h)), 6, blue);
      });
      path(ink, 180, 266, 450, 266);
    } else if (d.kind === "beat") {
      const a = 0.62 * Math.cos((t * Math.PI * d.bpm) / 60);
      path(ink, 220, 272, 300, 55, 380, 272, 220, 272);
      path(blue, 300, 246, 300 + 194 * Math.sin(a), 246 - 194 * Math.cos(a));
      dot(300 + 154 * Math.sin(a), 246 - 154 * Math.cos(a), 18, red);
    } else if (d.kind === "jar") jar((d.percent / 100) * (1 - Math.exp(-t * 1.6)));
    else
      for (let i = 0; i < 600; i++) {
        const h = (245 * d.percent) / 100 + 10 * Math.sin(i / 34 + t * 1.4);
        box(i, 317 - h, 1, h, blue);
        box(i, 329 - h, 1, 3, paper);
      }
    return;
  }
  const { step: s, kind, progress } = f;
  const p = 1 - (1 - Math.min(1, progress * 1.4)) ** 3;
  const phase = Math.max(0, s - 1 + p);
  if (kind === "split") {
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4,
        dx = i === 0 || i === 3 ? 1 : -1,
        dy = i < 2 ? 1 : -1;
      const out = i === 3 && s === 3 ? p * 24 : 0;
      const x = 300 + dx * (Math.min(1, phase) * 6 + out),
        y = 153 + dy * (Math.max(0, Math.min(1, phase - 1)) * 6 + out);
      c.beginPath();
      c.moveTo(x, y);
      c.arc(x, y, 104, a, a + tau / 4);
      c.closePath();
      c.fillStyle = i === 3 && s === 3 ? red : blue;
      c.fill();
      for (let j = 0; j < 4; j++)
        dot(x + dx * (24 + (j % 2) * 34), y + dy * (25 + Math.floor(j / 2) * 33), 5, mist);
    }
  } else if (kind === "grow") {
    for (let i = 0; i < 20; i++)
      box(200 + (i % 5) * 41, 229 - Math.floor(i / 5) * 45, 35, 38, blue);
    if (s >= 1) {
      if (s === 1) text("$5", 220, 76);
      if (s >= 2) box(200, 49, 35, (s === 2 ? p : 1) * 38, red);
    }
  } else if (kind === "cycle" || kind === "orbit") {
    const a = (phase * tau) / 3 - Math.PI / 2;
    for (let i = 0; i < 54; i++)
      dot(300 + 111 * Math.cos((i * tau) / 54), 156 + 111 * Math.sin((i * tau) / 54), 3, blue);
    dot(300, 156, 62, kind === "orbit" ? blue : ink);
    if (kind === "cycle" && (s === 1 || s === 2)) dot(324, 136, 49, paper);
    else if (kind === "orbit") {
      dot(288, 133, 25, mist);
      dot(320, 179, 18, mist);
    } else text("Aa", 300, 169, paper);
    dot(300 + 111 * Math.cos(a), 156 + 111 * Math.sin(a), 19, red);
  } else if (kind === "zoom") {
    c.save();
    c.translate(300, 154);
    c.scale(1 + phase * 0.28, 1 + phase * 0.28);
    if (!s || phase < 1) {
      path(ink, -46, -80, -46, -111, 46, -111, 46, -80);
      box(-96, -80, 192, 168, blue);
    }
    box(-25, -48, 50, 106, mist);
    box(-17, -62, 34, 14, ink);
    if (s === 3) box(-25, 58, 50, -89 * p, blue);
    path(ink, -25, -48, 25, -48, 25, 58, -25, 58, -25, -48);
    c.restore();
  } else if (kind === "pour") {
    jar((s + p) / 4);
    if (p < 1) path(blue, 174, 42, 262, 42, 284, 64, 284, 264 - 50 * (s + p));
  } else if (kind === "balance") {
    const tilt = 34 * Math.max(0, 1 - Math.abs(1 - phase));
    path(ink, 258, 263, 300, 150, 342, 263, 258, 263);
    path(blue, 169, 150 + tilt, 431, 150 - tilt);
    for (const side of [-1, 1]) {
      const x = 300 + side * 100,
        y = 149 - side * tilt;
      path(ink, x - 42, y, x + 42, y);
      for (let j = 0; j < 1 + Number(s >= (side < 0 ? 1 : 2)) + Number(s === 3); j++)
        dot(x, y - 17 - 33 * j, 16, j === 0 ? blue : red);
    }
  } else if (kind === "sort") {
    [3, 1, 2].forEach((v, i) => {
      const a = Math.min(1, phase),
        b = Math.max(0, Math.min(1, phase - 1));
      const x = 194 + 106 * (i + (i === 0 ? a + b : i === 1 ? -a : -b)),
        y = 152 + (i === 0 ? -56 : 56) * Math.sin(((a + b) * Math.PI) % Math.PI);
      dot(x, y, 43, v === 1 ? red : blue);
      text(String(v), x, y + 13, paper);
    });
    if (s === 3) path(ink, 195, 231, 404, 231, 386, 216, 404, 231, 386, 246);
  } else if (kind === "fill") {
    for (let i = 0; i < 100; i++)
      box(
        181 + (i % 10) * 24,
        256 - Math.floor(i / 10) * 24,
        21,
        21,
        i < Math.round(25 * (s + p)) ? blue : mist
      );
  } else {
    for (const [row, n] of [2, 4].entries()) {
      const y = 75 + row * 98;
      box(150, y, 300, 62, mist);
      if (s > row) {
        box(150, y, 150 * (s === row + 1 ? p : 1), 62, blue);
        for (let i = 1; i < n; i++) box(148 + (i * 300) / n, y, 4, 62, paper);
      }
      c.strokeStyle = ink;
      c.strokeRect(150, y, 300, 62);
    }
    if (s === 3) path(red, 300, 58, 300, 253);
  }
}
export function draw(
  canvas: HTMLCanvasElement,
  scene: import("./scenes").Scene,
  step: number,
  progress: number
) {
  paint(canvas, { kind: scene.move, step, progress });
  const c = canvas.getContext("2d");
  if (!c) return;
  c.fillStyle = ink;
  c.textAlign = "center";
  c.font = "bold 38px Georgia";
  c.fillText(scene.steps[step].label, 300, 341, 550);
}
