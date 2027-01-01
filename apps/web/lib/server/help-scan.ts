// Reads a request for words of danger without keeping one that is too large.
import { type Danger, dangerScan } from "../ai/help-scan";

/**
 * Takes the message, the top "text" of a JSON object, out of a body that is too large to keep.
 * True when its closing quote was read: then the message is complete, whatever is missing behind it.
 */
function messageOf(take: (words: string) => void) {
  let complete = false;
  let depth = 0;
  let quoted = false;
  let naming = false;
  let isKey = false;
  let key = "";
  let escaped = "";
  const plain = /[^"\\]+/y;
  return (part: string) => {
    for (let i = 0; i < part.length && !complete;) {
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
        complete = !isKey && depth === 1 && key === "text";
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
    return complete;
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
  let broken = false;
  let complete = false;
  const drop = () => {
    if (raw !== null) complete = feed(raw);
    raw = null;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > keep) drop();
      // The last bytes before the end of what may be read count too.
      broken = bytes > most;
      const part = decoder.decode(broken ? value.subarray(0, value.length - (bytes - most)) : value, { stream: true });
      if (raw === null) complete = feed(part);
      else raw += part;
      if (broken || complete || scan.found()?.risk === "clear") break;
    }
  } catch {
    // The body broke off before its end, for example the caller went away.
    broken = true;
    drop();
  } finally {
    void reader.cancel().catch(() => {});
  }
  if (raw !== null) return { raw: raw + decoder.decode(), danger: null };
  return { raw, danger: scan.found(true, broken && !complete) };
}
