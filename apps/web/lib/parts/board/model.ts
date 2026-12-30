export type Point = [number, number];
type Mark =
  | { kind: "text"; text: string }
  | { kind: "arrow" | "box"; width: number; height: number }
  | { kind: "numberLine"; start: number; end: number }
  | { kind: "fraction"; top: number; bottom: number }
  | { kind: "graph"; a: number; b: number; c: number }
  | { kind: "timeline" | "ideas"; labels: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "line"; points: Point[] };
export type Description = Mark & { x: number; y: number; say?: string };
export type Stroke = { path: string } | { x: number; y: number; text: string };

const number = (v: unknown, min = -2000, max = 2000): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const words = (s: unknown, max = 240): s is string =>
  typeof s === "string" && s.trim().length > 0 && s.length <= max && !/[\r\n]/.test(s);
function invalid(): never {
  throw new Error("Check the drawing description.");
}

// Accept data only. Function plots are polynomials, never executable expressions.
export function draw(input: unknown): Description {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const d = input as Description;
  const keys = (...extra: string[]) =>
    Object.keys(d).every((k) => ["kind", "x", "y", "say", ...extra].includes(k));
  if (!number(d.x, 0) || !number(d.y, 0) || ("say" in d && !words(d.say))) invalid();
  switch (d.kind) {
    case "text":
      if (!keys("text") || !words(d.text)) invalid();
      break;
    case "arrow":
    case "box":
      if (
        !keys("width", "height") ||
        !number(d.width, 12, 800) ||
        !number(d.height, d.kind === "box" ? 12 : 0, 800)
      )
        invalid();
      break;
    case "fraction":
      if (
        !keys("top", "bottom") ||
        !number(d.top) ||
        !number(d.bottom, 1) ||
        !Number.isInteger(d.top) ||
        !Number.isInteger(d.bottom)
      )
        invalid();
      break;
    case "numberLine":
      if (
        !keys("start", "end") ||
        !number(d.start, -99, 99) ||
        !number(d.end, -99, 99) ||
        !Number.isInteger(d.start) ||
        !Number.isInteger(d.end) ||
        d.end <= d.start ||
        d.end - d.start > 6
      )
        invalid();
      break;
    case "graph":
      if (!keys("a", "b", "c") || ![d.a, d.b, d.c].every((v) => number(v, -10, 10))) invalid();
      break;
    case "timeline":
    case "ideas":
      if (
        !keys("labels") ||
        !Array.isArray(d.labels) ||
        !number(d.labels.length, 2, 6) ||
        !d.labels.every((s) => words(s, 18))
      )
        invalid();
      break;
    case "table":
      if (
        !keys("rows") ||
        !Array.isArray(d.rows) ||
        !number(d.rows.length, 1, 8) ||
        !d.rows.every(
          (r) =>
            Array.isArray(r) &&
            number(r.length, 1, 4) &&
            r.length === d.rows[0].length &&
            r.every((s) => words(s, 10))
        )
      )
        invalid();
      break;
    case "line":
      if (
        !keys("points") ||
        !Array.isArray(d.points) ||
        !number(d.points.length, 2, 8192) ||
        !d.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => number(v)))
      )
        invalid();
      break;
    default:
      invalid();
  }
  return structuredClone(d);
}

export function render(d: Description) {
  const strokes: Stroke[] = [];
  const path = (path: string) => strokes.push({ path });
  const label = (x: number, y: number, text: string) => strokes.push({ x, y, text });
  let name: string = d.kind;
  switch (d.kind) {
    case "text":
      name = d.text;
      d.text.trim().match(/\S.{0,23}(?=\s|$)|\S.{23}/gu)?.forEach((line, i) => {
        label(0, 21 + i * 26, line.trim());
      });
      break;
    case "box":
      path(`M0 0h${d.width}v${d.height}H0Z`);
      break;
    case "arrow": {
      const t = Math.atan2(d.height, d.width);
      path(`M0 0L${d.width} ${d.height}`);
      for (const a of [t - 0.5, t + 0.5])
        path(`M${d.width} ${d.height}l${-12 * Math.cos(a)} ${-12 * Math.sin(a)}`);
      break;
    }
    case "fraction":
      name = `${d.top} over ${d.bottom}`;
      label(4, 20, String(d.top));
      path(`M0 29h${14 * Math.max(String(d.top).length, String(d.bottom).length) + 4}`);
      label(4, 52, String(d.bottom));
      break;
    case "numberLine":
      name = `Number line from ${d.start} to ${d.end}`;
      path("M16 8h252");
      for (let i = d.start; i <= d.end; i++) {
        const x = 16 + ((i - d.start) * 252) / (d.end - d.start);
        path(`M${x} 0v16`);
        label(x - 6 * String(i).length, 40, String(i));
      }
      break;
    case "graph": {
      const term = (n: number) => (n < 0 ? `minus ${-n}` : `plus ${n}`);
      name = `y equals ${d.a} x squared ${term(d.b)} x ${term(d.c)}`;
      const values = Array.from({ length: 101 }, (_, i) => {
        const x = (i - 50) / 10;
        return d.a * x * x + d.b * x + d.c;
      });
      const scale = 76 / Math.max(1, ...values.map(Math.abs));
      path("M0 84h260M130 0v168");
      label(0, 108, "−5");
      label(246, 108, "5");
      path(values.map((v, i) => `${i ? "L" : "M"}${i * 2.6} ${84 - v * scale}`).join(""));
      label(0, 194, `y = ${d.a}x² ${d.b < 0 ? "" : "+"}${d.b}x ${d.c < 0 ? "" : "+"}${d.c}`);
      break;
    }
    case "timeline":
    case "ideas":
      name = d.kind + " — " + d.labels.join(", ");
      d.labels.forEach((s, i) => {
        if (i) path(d.kind === "timeline" ? `M6 ${i * 42 - 28}v42` : `M6 14L36 ${i * 42 + 14}`);
        label(i && d.kind === "ideas" ? 46 : 18, i * 42 + 21, s);
      });
      break;
    case "table": {
      name = d.rows.map((r) => r.join(", ")).join(". ");
      const w = 16 + 14 * Math.max(...d.rows.flat().map((s) => s.length));
      d.rows.forEach((r, i) => {
        r.forEach((s, j) => {
          path(`M${w * j} ${38 * i}h${w}v38h-${w}Z`);
          label(w * j + 6, 38 * i + 26, s);
        });
      });
      break;
    }
    case "line":
      path("M" + d.points.join(" L"));
      break;
  }
  return { name, strokes };
}

export interface Tutor {
  explain(question: string, spot: Description[]): string;
}
export const example: Tutor = {
  explain(_, spot) {
    const part = spot.find((d) => d.kind === "fraction");
    if (part)
      return `The bottom number means ${part.bottom} equal parts. The top number counts ${part.top} of them.`;
    return spot.length
      ? "You marked " +
          spot.map((d) => render(d).name).join(", ") +
          ". Try tracing it one step at a time."
      : "Circle a drawing to look at it together.";
  },
};
export const lesson: Description[] = [
  { kind: "text", x: 26, y: 24, text: "One half", say: "Let’s draw one half." },
  { kind: "box", x: 28, y: 86, width: 212, height: 90, say: "Start with one whole." },
  {
    kind: "line",
    x: 134,
    y: 86,
    points: [
      [0, 0],
      [1, 46],
      [0, 90],
    ],
    say: "Split it into two equal parts.",
  },
  {
    kind: "line",
    x: 36,
    y: 94,
    points: [
      [0, 10],
      [14, 0],
      [0, 38],
      [42, 0],
      [0, 68],
      [70, 0],
      [24, 74],
      [92, 2],
      [50, 74],
      [92, 32],
      [80, 74],
    ],
    say: "Shade one part.",
  },
  { kind: "fraction", x: 68, y: 208, top: 1, bottom: 2, say: "One out of two is one half." },
];
