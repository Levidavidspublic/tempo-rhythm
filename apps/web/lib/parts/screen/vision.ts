import { picture } from "../../guide/picture";

export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
export type Word = { rawValue: string; boundingBox: Box };
export type Step = { instruction: string; target: Point };

// The adapter only receives the flattened review. Never pass OCR, the source or a stream.
export interface Vision {
  look(image: string, signal: AbortSignal): Promise<Step | null>;
}

export function fit(width: number, height: number) {
  if (!(width > 0 && height > 0)) throw Error("Empty picture");
  const ratio = Math.min(1, 1600 / Math.max(width, height));
  return [width, height].map((n) => Math.max(1, Math.round(n * ratio)));
}

export async function readLocal(canvas: HTMLCanvasElement): Promise<Word[] | null> {
  const Detector = (
    window as Window & {
      TextDetector?: new () => { detect(source: HTMLCanvasElement): Promise<Word[]> };
    }
  ).TextDetector;
  if (!Detector) return null;
  try {
    return await new Detector().detect(canvas);
  } catch {
    return null;
  }
}

// Mask whole rows including split digit groups, and the next line under a field label.
export function privateRows(words: Word[], width: number): Box[] {
  const rows: Box[] = [];
  for (const { rawValue, boundingBox: box } of words) {
    const { y, height } = box;
    const label =
      /pass(?:word|code)|security|card|\b(?:otp|pin|cvc|cvv|code)\b|סיסמ|קוד|כרטיס/i.test(rawValue);
    if (label || /[\p{Nd}•●*]/u.test(rawValue)) {
      rows.push({ x: 0, width, y: y - 6, height: height * (label ? 4 : 1) + 12 });
    }
  }
  return rows;
}

export async function flatten(canvas: HTMLCanvasElement) {
  const bitmap = await createImageBitmap(canvas);
  try {
    return picture(bitmap);
  } finally {
    bitmap.close();
  }
}

// A fixed example, with no tool access. No words from the picture become instructions.
export const exampleVision: Vision = {
  async look(image, signal) {
    if (signal.aborted || !image.startsWith("data:image/")) return null;
    return {
      instruction: "If the marked button says Next, press it.",
      target: { x: 0.75, y: 0.75 },
    };
  },
};
