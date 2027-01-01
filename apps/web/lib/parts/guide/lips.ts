// How far the mouth is open. From the real sound where it can be read, else from the words.
const STEP = 0.04;

/** Loudness of a PCM sound file, one number from 0 to 1 for every 40 milliseconds. Null when it is another format. */
export function loudness(address: string): number[] | null {
  const at = address.indexOf("base64,");
  if (at < 0) return null;
  try {
    const raw = atob(address.slice(at + 7));
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const word = (o: number) => raw.slice(o, o + 4);
    if (word(0) !== "RIFF" || word(8) !== "WAVE") return null;
    let rate = 0, channels = 1, bits = 0;
    for (let o = 12; o + 8 <= bytes.length;) {
      const length = view.getUint32(o + 4, true);
      if (word(o) === "fmt ") {
        if (view.getUint16(o + 8, true) !== 1) return null;
        channels = view.getUint16(o + 10, true);
        rate = view.getUint32(o + 12, true);
        bits = view.getUint16(o + 22, true);
      } else if (word(o) === "data") {
        if (bits !== 16 || !rate) return null;
        const end = Math.min(o + 8 + length, bytes.length - 1);
        const hop = Math.max(1, Math.round(rate * STEP)) * channels * 2;
        const levels: number[] = [];
        for (let p = o + 8; p < end; p += hop) {
          let sum = 0, n = 0;
          for (let q = p; q < p + hop && q + 1 < end; q += channels * 2) {
            sum += (view.getInt16(q, true) / 32768) ** 2;
            n++;
          }
          levels.push(Math.sqrt(sum / Math.max(1, n)));
        }
        const loud = Math.max(0.02, ...levels);
        return levels.map((v) => Math.min(1, v / loud));
      }
      o += 8 + length + (length % 2);
    }
  } catch {
    // The words move the mouth instead.
  }
  return null;
}
export const levelAt = (levels: readonly number[], seconds: number) => levels[Math.floor(seconds / STEP)] ?? 0;

export type Shape = "aa" | "ih" | "ou" | "ee" | "oh";
const open: [RegExp, Shape, number][] = [
  [/[aאהע]/i, "aa", 0.85], [/[oו]/i, "oh", 0.75], [/[uwו]/i, "ou", 0.6], [/[eé]/i, "ee", 0.6], [/[iyי]/i, "ih", 0.5],
];
/** About fourteen letters a second, the pace of a device voice. A gap between words closes the mouth. */
export function mouthOf(words: string, seconds: number, rate = 1): { level: number; shape: Shape } {
  const letters = words || "na no ni ne nu la mo ";
  const place = Math.floor(seconds * 14 * rate);
  const letter = letters[words ? Math.min(place, letters.length - 1) : place % letters.length];
  if (/[\s,.!?;:–—-]/.test(letter)) return { level: 0, shape: "aa" };
  const hit = open.find(([rule]) => rule.test(letter));
  return hit ? { level: hit[2], shape: hit[1] } : { level: 0.28, shape: "ih" };
}
