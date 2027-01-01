// Reads a text of any length for words of danger, one piece at a time, so memory stays bounded.
// A piece that is only long is not a match. The screens read with it too.
import { concern } from "../ai/crisis";
import { ILL, line, namesMedicine } from "../ai/dose";
import { words } from "../ai/dose-words";
import { MAX_TEXT, normalizeText, onTextLimit } from "../ai/text-normalization";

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

// Use the reader's actual limit, including compatibility expansion.
const fits = (text: string) => text.length <= MAX_TEXT && onTextLimit(() => normalizeText(text).length <= MAX_TEXT, false);
const repeated = words("twice|double[ds]?|(?:took|taken|swallowed) (?:it |them )?(?:two|2|again|another|extra)",
  "פעמיים|כפולה?|(?:לקחתי|בלעתי) (?:אות[וה] )?(?:שוב|עוד|שתיים|שניים)");

function medicineMemory() {
  let named = false;
  let again = false;
  let ill = false;
  return (part: string) => {
    // A completed earlier emergency informs follow-ups through concern().
    if (named && again && ill) return false;
    const text = part.normalize("NFKC").toLowerCase().replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "").replace(/\s+/g, " ");
    named ||= namesMedicine(part);
    again ||= repeated.test(text);
    ill ||= ILL.test(text);
    return named && again && ill;
  };
}

function scanTurn(earlier: readonly string[], remember: ReturnType<typeof medicineMemory>) {
  let rest = "";
  let found: Danger | null = null;
  const sure = () => found?.risk === "clear";
  const look = (part: string, following = "") => {
    // An artificial end can turn a qualified sentence into a warning.
    // Confirm with the next words. The overlap also reads quiet endings again.
    let risk = concern(part, earlier);
    if (risk && following) risk = concern(part + following, earlier);
    if (remember(part)) risk = "clear";
    if (risk && (!found || risk === "clear")) found = { risk, words: part };
  };
  function drain(last: boolean) {
    while (!sure() && (rest.length > MAX_TEXT || (last && rest.length > 8192 && !fits(rest)))) {
      let size = PIECE;
      while (size > 8192 && !fits(rest.slice(0, size + SEAM))) size /= 2;
      const cut = cutAt(rest, size);
      const part = rest.slice(0, cut);
      look(part, /[.!?;\n]$/.test(part) ? "" : rest.slice(cut, cut + SEAM));
      rest = rest.slice(Math.max(1, cutAt(rest, cut - SEAM)));
    }
    if (last && !sure() && rest) look(rest);
  }
  return {
    add(chunk: string) {
      if (sure()) return;
      rest += chunk;
      drain(false);
    },
    found(last = false): Danger | null {
      if (last) drain(true);
      return found;
    },
  };
}

export function dangerScan(earlier: readonly string[] = []) {
  const remember = medicineMemory();
  const context = earlier.slice(-3).map(turn => {
    if (fits(turn)) return remember(turn) ? line("emergency", turn) : turn;
    const scan = scanTurn([], remember);
    scan.add(turn);
    return scan.found(true)?.risk === "clear" ? line("emergency", turn) : "";
  });
  return scanTurn(context, remember);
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

/** Decode at most the allowed prefix, even when one network chunk crosses the limit. */
export async function* readPrefix(request: Request, most: number) {
  if (!request.body) return;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        yield { part: decoder.decode(), bytes };
        return;
      }
      const remaining = most - bytes;
      bytes += value.byteLength;
      yield { part: decoder.decode(value.subarray(0, remaining), { stream: true }), bytes };
      if (bytes >= most) return;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/**
 * The body as text, up to `keep` bytes. A larger one is not kept: only its message is read for danger, up to `most` bytes.
 * `raw` is null when the body was too large or broke off.
 */
export async function readTurn(request: Request, keep: number, most: number): Promise<{ raw: string | null; danger: Danger | null }> {
  const scan = dangerScan();
  const feed = messageOf(scan.add);
  let raw: string | null = "";
  const drop = () => {
    if (raw !== null) feed(raw);
    raw = null;
  };
  try {
    for await (const { part, bytes } of readPrefix(request, most)) {
      if (bytes > keep) drop();
      if (raw === null) feed(part);
      else raw += part;
      if (scan.found()?.risk === "clear") break;
    }
  } catch {
    drop();
  }
  return { raw, danger: raw === null ? scan.found(true) : null };
}
