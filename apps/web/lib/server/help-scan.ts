// Reads a text of any length for words of danger, one piece at a time, so memory stays bounded.
// A piece that is only long is not a match. The screens read with it too.
import { concern } from "../ai/crisis";
import { MAX_TEXT } from "../ai/text-normalization";

const PIECE = 65_536;
/** Each piece begins with the end of the one before it, so words across a seam are read whole. */
const SEAM = 2_048;

type Danger = { risk: "clear" | "maybe"; words: string };

/** The best place to cut near `end`: behind a sentence, else behind a word, so half a word never means something else. */
function cutAt(text: string, end: number) {
  const from = Math.max(0, end - SEAM);
  const near = text.slice(from, end);
  const at = near.search(/[.!?;\n][^.!?;\n]*$/);
  if (at >= 0) return from + at + 1;
  const space = near.search(/\s\S*$/);
  return space >= 0 ? from + space + 1 : end;
}

export function dangerScan(earlier: readonly string[] = []) {
  let rest = "";
  let found: Danger | null = null;
  // Words that are sure count more than unclear ones before them, so the reading goes on until then.
  const sure = () => found?.risk === "clear";
  const look = (words: string) => {
    const risk = concern(words, earlier);
    if (risk && (!found || risk === "clear")) found = { risk, words };
  };
  return {
    add(words: string) {
      if (sure()) return;
      rest += words;
      while (!sure() && rest.length > MAX_TEXT) {
        const cut = cutAt(rest, PIECE);
        // An artificial end can turn a qualified sentence into a warning.
        // Confirm it with the following words before accepting it. The overlap
        // reads that ending again even when the first reading was quiet.
        const part = rest.slice(0, cut);
        if (/[.!?;\n]$/.test(part)) look(part);
        else if (concern(part, earlier)) look(rest.slice(0, cut + SEAM));
        rest = rest.slice(Math.max(1, cutAt(rest, cut - SEAM)));
      }
    },
    /** What was found up to now. `last` also reads what is left. */
    found(last = false): Danger | null {
      if (last && !sure() && rest) look(rest);
      return found;
    },
  };
}

export function findDanger(text: string, earlier: readonly string[] = []): Danger | null {
  const scan = dangerScan(earlier);
  scan.add(text);
  return scan.found(true);
}

/** What `concern` says, for a text of any length. */
export const concernIn = (text: string, earlier: readonly string[] = []) => findDanger(text, earlier)?.risk ?? null;

/** Takes the message, the top "text" of a JSON object, out of a body that is too large to keep. */
function messageOf(take: (words: string) => void) {
  let depth = 0;
  let quoted = false;
  let naming = false;
  let isKey = false;
  let key = "";
  let escaped = "";
  const plain = /[^"\\]+/y;
  return (part: string) => {
    for (let i = 0; i < part.length;) {
      const c = part[i];
      if (!quoted) {
        i++;
        if (c === '"') {
          quoted = true;
          isKey = depth === 1 && naming;
          if (isKey) [key, naming] = ["", false];
        } else if (c === "{" || c === "[") naming = ++depth === 1 && c === "{";
        else if (c === "}" || c === "]") depth--;
        else if (c === "," && depth === 1) naming = true;
        continue;
      }
      let words = "";
      if (escaped || c === "\\") {
        escaped += c;
        i++;
        if (escaped.length < (escaped[1] === "u" ? 6 : 2)) continue;
        try {
          words = JSON.parse(`"${escaped}"`);
        } catch {
          // A broken escape stands for nothing.
        }
        escaped = "";
      } else if (c === '"') {
        quoted = false;
        i++;
        continue;
      } else {
        plain.lastIndex = i;
        words = plain.exec(part)?.[0] ?? c;
        i += words.length;
      }
      if (isKey) key = (key + words).slice(0, 8);
      else if (depth === 1 && key === "text") take(words);
    }
  };
}

/**
 * The body as text, up to `keep` bytes. A larger one is not kept: only its message is read for danger, up to `most` bytes.
 * `raw` is null when the body was too large or broke off.
 */
export async function readTurn(request: Request, keep: number, most: number): Promise<{ raw: string | null; danger: Danger | null }> {
  if (!request.body) return { raw: "", danger: null };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const scan = dangerScan();
  const feed = messageOf(scan.add);
  let raw: string | null = "";
  let bytes = 0;
  const drop = () => {
    if (raw !== null) feed(raw);
    raw = null;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = most - bytes;
      bytes += value.byteLength;
      if (bytes > keep) drop();
      const part = decoder.decode(value.subarray(0, remaining), { stream: true });
      if (raw === null) feed(part);
      else raw += part;
      if (bytes > most || scan.found()?.risk === "clear") break;
    }
  } catch {
    // The body broke off before its end, for example the caller went away.
    drop();
  } finally {
    void reader.cancel().catch(() => {});
  }
  if (raw !== null) return { raw: raw + decoder.decode(), danger: null };
  return { raw, danger: scan.found(true) };
}
