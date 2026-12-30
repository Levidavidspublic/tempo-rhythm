import { checked, type Dashboard } from "../../dashboards/definition";
import { groups, shelf } from "./catalog";

export type Step = number | string;
export type Piece = { version: 1; base: number; steps: Step[]; board?: Pick<Dashboard, "layout" | "blocks"> };
export const group = (base: number) => groups[Math.floor(base / 4)];
export const ready = (base: number): Piece => ({
  version: 1, base, steps: [0, 1, 2].map(n => base * 3 + n),
});
export const line = (n: Step) => typeof n === "string" ? n : shelf[Math.floor(n / 3)][1 + n % 3];
export const fileLimit = 8192;

// Allow everyday punctuation without admitting URI schemes, hosts or markup.
// An emoji presentation selector is only meaningful after a pictograph.
export function plain(s: string) {
  return s.length > 0 && s.length <= 120 && s === s.trim()
    && /^[\p{L}\p{M}\p{Nd}\p{Extended_Pictographic}\p{Emoji_Modifier} ,?!'’"“”–—·.:&()/%\-]+$/u.test(s)
    && !/\p{Default_Ignorable_Code_Point}/u.test(s.replace(/\p{Extended_Pictographic}\uFE0F/gu, ""))
    && !/\.(?! |$)|(?:\p{Nd}[ .()/:\-]*){5}|^[-] |\/\/|(?:^| )\/\S|:(?! |$)/u.test(s.replace(/(\d):(?=\d)/g, "$1"))
    && !/\b(?:https?|ftp|file|mailto|tel|data|javascript|vbscript):\s*\S/i.test(s);
}

export function encode({ base, steps, board }: Piece) {
  return JSON.stringify({ version: 1, base, steps, board });
}
export function decode(text: string): Piece | null {
  if (new TextEncoder().encode(text).length > fileLimit) return null;
  try {
    const { version, base, steps, board } = JSON.parse(text);
    if (version !== 1 || !Number.isInteger(base) || !shelf[base] || !Array.isArray(steps)
      || !steps.length || steps.length > 12 || !steps.every(n => typeof n === "string" ? plain(n) :
        Number.isInteger(n) && n >= 0 && n < shelf.length * 3)) return null;
    const piece: Piece = { version, base, steps };
    if (board !== undefined) {
      const valid = checked({ name: "Board", purpose: "Preview", layout: board.layout, blocks: board.blocks });
      if (!valid || group(base) !== "Dashboards") return null;
      piece.board = { layout: valid.layout, blocks: valid.blocks };
    }
    return encode(piece) === text.trim() ? piece : null;
  } catch {
    return null;
  }
}

export function template(piece: Piece, name = shelf[piece.base][0] as string) {
  return {
    name, description: "Tempo piece " + encode(piece), periodType: "none" as const,
    body: piece.steps.map(n => "## " + line(n)).join("\n\n"),
  };
}

export function saved(row: { description?: string | null; body: string }) {
  const piece = decode(row.description?.replace(/^Tempo piece /, "") ?? "");
  return piece && row.description?.startsWith("Tempo piece ") && template(piece).body === row.body ? piece : null;
}

// Never infer headings from prose or include answers below headings.
export function fromPage(body: string, base: number): Piece & { rewrite?: Step[] } {
  const prompts = shelf.flatMap(row => row.slice(1));
  const lines = body.split("\n").flatMap(s => {
    const match = /^(?:#{1,6}|[-*]|\d+\.)\s+(.+)$/.exec(s.trim());
    if (!match) return [];
    const text = match[1].replace(/^\[[ xX]\]\s*/, "");
    return [text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")];
  });
  const draft = lines.slice(0, 12).map(s => {
    const known = prompts.findIndex(p => p === s);
    return known >= 0 ? known : s;
  });
  if (!draft.length) return { ...ready(base), rewrite: [""] };
  // Only the private editor gets refused text. Keep the public representation
  // safe even if a caller serializes the result before the person reviews it.
  const steps = draft.map((s, i) => typeof s === "string" && !plain(s) ? base * 3 + i % 3 : s);
  return steps.some((s, i) => s !== draft[i])
    ? { version: 1, base, steps, rewrite: draft }
    : { version: 1, base, steps };
}
